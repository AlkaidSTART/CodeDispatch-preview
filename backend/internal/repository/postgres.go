package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"codedispatch-preview/internal/auth"
	"codedispatch-preview/internal/model"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
)

var ErrNotFound = errors.New("not found")
var ErrConflict = errors.New("conflict")
var ErrInvalid = errors.New("invalid repository data")
var ErrLegacyOwnership = errors.New("legacy GitLab rows require an explicit owner")

type Postgres struct {
	db                      *sql.DB
	legacyOwnerGitLabUserID string
}

func NewPostgres(db *sql.DB, legacyOwnerGitLabUserID ...string) *Postgres {
	owner := ""
	if len(legacyOwnerGitLabUserID) > 0 {
		owner = strings.TrimSpace(legacyOwnerGitLabUserID[0])
	}
	return &Postgres{db: db, legacyOwnerGitLabUserID: owner}
}

func legacyOwnershipError(ownerID, configuredOwnerID string, unclaimed int) error {
	if ownerID == "" || unclaimed == 0 {
		return nil
	}
	if configuredOwnerID == "" || ownerID != configuredOwnerID {
		return ErrLegacyOwnership
	}
	return nil
}

func legacyOwnerMayClaim(ownerID, configuredOwnerGitLabID, configuredOwnerID string) error {
	if ownerID == "" || configuredOwnerGitLabID == "" || configuredOwnerID == "" || ownerID != configuredOwnerID {
		return ErrLegacyOwnership
	}
	return nil
}

func (p *Postgres) claimLegacyRows(ctx context.Context, ownerID string) error {
	configuredGitLabID := strings.TrimSpace(p.legacyOwnerGitLabUserID)
	if ownerID == "" {
		return nil
	}
	tx, err := p.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	var lockAcquired any
	if err := tx.QueryRowContext(ctx, `SELECT pg_advisory_xact_lock(721934821)`).Scan(&lockAcquired); err != nil {
		return err
	}
	var unclaimed int
	if err := tx.QueryRowContext(ctx, `SELECT (SELECT COUNT(*) FROM repositories WHERE owner_id IS NULL AND provider='gitlab')+(SELECT COUNT(*) FROM issue_plans WHERE owner_id IS NULL AND provider='gitlab')`).Scan(&unclaimed); err != nil {
		return err
	}
	if unclaimed == 0 {
		return tx.Commit()
	}
	if err := legacyOwnershipError(ownerID, "", unclaimed); configuredGitLabID == "" {
		return err
	}
	var configuredOwnerID string
	err = tx.QueryRowContext(ctx, `SELECT id FROM users WHERE gitlab_user_id=$1`, configuredGitLabID).Scan(&configuredOwnerID)
	if errors.Is(err, sql.ErrNoRows) {
		return legacyOwnerMayClaim(ownerID, configuredGitLabID, "")
	}
	if err != nil {
		return err
	}
	if err := legacyOwnerMayClaim(ownerID, configuredGitLabID, configuredOwnerID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE repositories SET owner_id=$1 WHERE owner_id IS NULL AND provider='gitlab'`, configuredOwnerID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE issue_plans SET owner_id=$1 WHERE owner_id IS NULL AND provider='gitlab'`, configuredOwnerID); err != nil {
		return err
	}
	return tx.Commit()
}

func (p *Postgres) ListRepositories(ctx context.Context, ownerID string) ([]model.Repository, error) {
	if err := p.claimLegacyRows(ctx, ownerID); err != nil {
		return nil, err
	}
	rows, err := p.db.QueryContext(ctx, `SELECT id, COALESCE(owner_id, ''), kind, purposes, provider, project_path, provider_project_id, name, web_url, clone_url, default_branch, description, tech_stack, agent_image, created_at FROM repositories WHERE owner_id=$1 ORDER BY name`, ownerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := make([]model.Repository, 0)
	for rows.Next() {
		repo, err := scanRepository(rows)
		if err != nil {
			return nil, err
		}
		result = append(result, repo)
	}
	return result, rows.Err()
}

func (p *Postgres) CreateRepository(ctx context.Context, repo model.Repository) (model.Repository, error) {
	if err := p.claimLegacyRows(ctx, repo.OwnerID); err != nil {
		return model.Repository{}, err
	}
	techStack, err := json.Marshal(repo.TechStack)
	if err != nil {
		return model.Repository{}, err
	}
	purposes, kind := persistedRepositoryPurposes(repo)
	purposesJSON, err := json.Marshal(purposes)
	if err != nil {
		return model.Repository{}, err
	}
	var ownerID any
	if repo.OwnerID != "" {
		ownerID = repo.OwnerID
	}
	gitLabProjectID, err := gitLabProjectID(repo)
	if err != nil {
		return model.Repository{}, err
	}
	_, err = p.db.ExecContext(ctx, `INSERT INTO repositories(id, owner_id, kind, purposes, provider, project_path, provider_project_id, gitlab_project_id, name, web_url, clone_url, default_branch, description, tech_stack, agent_image) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`, repo.ID, ownerID, kind, purposesJSON, repo.Provider, repo.ProjectPath, repo.ProviderProjectID, gitLabProjectID, repo.Name, repo.WebURL, repo.CloneURL, repo.DefaultBranch, repo.Description, techStack, repo.AgentImage)
	if err != nil {
		if isUniqueViolation(err) {
			return model.Repository{}, ErrConflict
		}
		return model.Repository{}, err
	}
	return p.repositoryByID(ctx, repo.ID)
}

func (p *Postgres) UpsertRepositories(ctx context.Context, ownerID string, repos []model.Repository) ([]model.RepositoryUpsertResult, error) {
	if len(repos) == 0 {
		return []model.RepositoryUpsertResult{}, nil
	}
	if err := p.claimLegacyRows(ctx, ownerID); err != nil {
		return nil, err
	}
	tx, err := p.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()
	results := make([]model.RepositoryUpsertResult, 0, len(repos))
	for _, repo := range repos {
		repo.OwnerID = ownerID
		techStack, err := json.Marshal(repo.TechStack)
		if err != nil {
			return nil, err
		}
		purposes, kind := persistedRepositoryPurposes(repo)
		purposesJSON, err := json.Marshal(purposes)
		if err != nil {
			return nil, err
		}
		gitLabProjectID, err := gitLabProjectID(repo)
		if err != nil {
			return nil, err
		}
		var existingID string
		err = tx.QueryRowContext(ctx, `SELECT id FROM repositories WHERE owner_id=$1 AND provider=$2 AND (project_path=$3 OR ($4 <> '' AND provider_project_id=$4)) ORDER BY created_at LIMIT 1`, ownerID, repo.Provider, repo.ProjectPath, repo.ProviderProjectID).Scan(&existingID)
		created := false
		var saved model.Repository
		switch {
		case errors.Is(err, sql.ErrNoRows):
			created = true
			saved, err = scanRepository(tx.QueryRowContext(ctx, `INSERT INTO repositories(id, owner_id, kind, purposes, provider, project_path, provider_project_id, gitlab_project_id, name, web_url, clone_url, default_branch, description, tech_stack, agent_image) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id, COALESCE(owner_id, ''), kind, purposes, provider, project_path, provider_project_id, name, web_url, clone_url, default_branch, description, tech_stack, agent_image, created_at`, repo.ID, ownerID, kind, purposesJSON, repo.Provider, repo.ProjectPath, repo.ProviderProjectID, gitLabProjectID, repo.Name, repo.WebURL, repo.CloneURL, repo.DefaultBranch, repo.Description, techStack, repo.AgentImage))
		case err != nil:
			return nil, err
		default:
			saved, err = scanRepository(tx.QueryRowContext(ctx, `UPDATE repositories SET kind=$2, purposes=$3, provider_project_id=$4, gitlab_project_id=$5, name=$6, web_url=$7, clone_url=$8, default_branch=$9, description=$10, tech_stack=$11, agent_image=$12 WHERE id=$1 RETURNING id, COALESCE(owner_id, ''), kind, purposes, provider, project_path, provider_project_id, name, web_url, clone_url, default_branch, description, tech_stack, agent_image, created_at`, existingID, kind, purposesJSON, repo.ProviderProjectID, gitLabProjectID, repo.Name, repo.WebURL, repo.CloneURL, repo.DefaultBranch, repo.Description, techStack, repo.AgentImage))
		}
		if err != nil {
			if isUniqueViolation(err) {
				return nil, ErrConflict
			}
			return nil, err
		}
		results = append(results, model.RepositoryUpsertResult{Repository: saved, Created: created})
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return results, nil
}

func persistedRepositoryPurposes(repo model.Repository) ([]string, string) {
	purposes := make([]string, 0, 2)
	for _, purpose := range repo.Purposes {
		if (purpose == "issue" || purpose == "business") && !containsString(purposes, purpose) {
			purposes = append(purposes, purpose)
		}
	}
	kind := repo.Kind
	if kind != "issue" && kind != "business" {
		kind = "business"
	}
	if len(purposes) == 0 {
		purposes = append(purposes, kind)
	}
	if containsString(purposes, "business") {
		kind = "business"
	} else {
		kind = "issue"
	}
	return purposes, kind
}

func gitLabProjectID(repo model.Repository) (any, error) {
	if repo.Provider != "gitlab" || repo.ProviderProjectID == "" {
		return nil, nil
	}
	parsedID, err := strconv.ParseInt(repo.ProviderProjectID, 10, 64)
	if err != nil {
		return nil, fmt.Errorf("invalid GitLab project id: %w", err)
	}
	return parsedID, nil
}

func containsString(items []string, target string) bool {
	for _, item := range items {
		if item == target {
			return true
		}
	}
	return false
}

func nonNilStringSlice(values []string) []string {
	if values == nil {
		return []string{}
	}
	return values
}

func (p *Postgres) repositoryByID(ctx context.Context, id string) (model.Repository, error) {
	return scanRepository(p.db.QueryRowContext(ctx, `SELECT id, COALESCE(owner_id, ''), kind, purposes, provider, project_path, provider_project_id, name, web_url, clone_url, default_branch, description, tech_stack, agent_image, created_at FROM repositories WHERE id = $1`, id))
}

type rowScanner interface{ Scan(...any) error }

const issuePlanSelectColumns = `id, COALESCE(owner_id, ''), provider, project_path, provider_project_id, issue_iid, title, description, gitlab_state, labels, source_state_reason, source_updated_at, source_synced_at, web_url, status, workflow_revision, created_at, updated_at`

func scanIssuePlan(row rowScanner) (model.IssuePlan, error) {
	var item model.IssuePlan
	var sourceReason string
	var sourceUpdated, sourceSynced sql.NullTime
	var labelsJSON []byte
	err := row.Scan(&item.ID, &item.OwnerID, &item.Provider, &item.ProjectPath, &item.ProviderProjectID, &item.IssueIID, &item.Title, &item.Description, &item.GitLabState, &labelsJSON, &sourceReason, &sourceUpdated, &sourceSynced, &item.WebURL, &item.Status, &item.WorkflowRevision, &item.CreatedAt, &item.UpdatedAt)
	if err != nil {
		return model.IssuePlan{}, err
	}
	item.StateReason = sourceReason
	if err := json.Unmarshal(labelsJSON, &item.Labels); err != nil {
		return model.IssuePlan{}, fmt.Errorf("decode issue labels: %w", err)
	}
	if item.Labels == nil {
		item.Labels = []string{}
	}
	if sourceUpdated.Valid {
		value := sourceUpdated.Time
		item.SourceUpdatedAt = &value
	}
	if sourceSynced.Valid {
		value := sourceSynced.Time
		item.SourceSyncedAt = &value
	}
	return item, nil
}

func scanRepository(row rowScanner) (model.Repository, error) {
	var repo model.Repository
	var techStack []byte
	var purposesJSON []byte
	err := row.Scan(&repo.ID, &repo.OwnerID, &repo.Kind, &purposesJSON, &repo.Provider, &repo.ProjectPath, &repo.ProviderProjectID, &repo.Name, &repo.WebURL, &repo.CloneURL, &repo.DefaultBranch, &repo.Description, &techStack, &repo.AgentImage, &repo.CreatedAt)
	if err != nil {
		return model.Repository{}, err
	}
	if err := json.Unmarshal(techStack, &repo.TechStack); err != nil {
		return model.Repository{}, fmt.Errorf("decode repository tech_stack: %w", err)
	}
	if repo.TechStack == nil {
		repo.TechStack = []string{}
	}
	if err := json.Unmarshal(purposesJSON, &repo.Purposes); err != nil {
		return model.Repository{}, fmt.Errorf("decode repository purposes: %w", err)
	}
	if len(repo.Purposes) == 0 {
		repo.Purposes = []string{repo.Kind}
	}
	return repo, nil
}

func (p *Postgres) ListIssuePlans(ctx context.Context, ownerID, status string, limit, offset int) ([]model.IssuePlan, error) {
	return p.listIssuePlans(ctx, ownerID, "", status, limit, offset)
}

func (p *Postgres) ListIssuePlansByProvider(ctx context.Context, ownerID, providerName, status string, limit, offset int) ([]model.IssuePlan, error) {
	return p.listIssuePlans(ctx, ownerID, providerName, status, limit, offset)
}

func (p *Postgres) ImportedIssueNumbers(ctx context.Context, ownerID, providerName, projectPath string) ([]int, error) {
	if err := p.claimLegacyRows(ctx, ownerID); err != nil {
		return nil, err
	}
	rows, err := p.db.QueryContext(ctx, `SELECT issue_iid FROM issue_plans WHERE owner_id=$1 AND provider=$2 AND project_path=$3`, ownerID, providerName, projectPath)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	numbers := make([]int, 0)
	for rows.Next() {
		var number int
		if err := rows.Scan(&number); err != nil {
			return nil, err
		}
		numbers = append(numbers, number)
	}
	return numbers, rows.Err()
}

func (p *Postgres) listIssuePlans(ctx context.Context, ownerID, providerName, status string, limit, offset int) ([]model.IssuePlan, error) {
	if err := p.claimLegacyRows(ctx, ownerID); err != nil {
		return nil, err
	}
	rows, err := p.db.QueryContext(ctx, `SELECT `+issuePlanSelectColumns+` FROM issue_plans WHERE owner_id=$1 AND ($2 = '' OR provider = $2) AND ($3 = '' OR status = $3) ORDER BY updated_at DESC, created_at DESC LIMIT $4 OFFSET $5`, ownerID, providerName, status, limit, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := make([]model.IssuePlan, 0)
	for rows.Next() {
		item, err := scanIssuePlan(rows)
		if err != nil {
			return nil, err
		}
		item.Subtasks = []model.Subtask{}
		result = append(result, item)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	for i := range result {
		subtasks, err := p.listSubtasks(ctx, result[i].ID)
		if err != nil {
			return nil, err
		}
		result[i].Subtasks = subtasks
	}
	return result, nil
}

func (p *Postgres) GetIssuePlan(ctx context.Context, ownerID, id string) (model.IssuePlan, error) {
	if err := p.claimLegacyRows(ctx, ownerID); err != nil {
		return model.IssuePlan{}, err
	}
	item, err := scanIssuePlan(p.db.QueryRowContext(ctx, `SELECT `+issuePlanSelectColumns+` FROM issue_plans WHERE owner_id=$2 AND id = $1`, id, ownerID))
	if errors.Is(err, sql.ErrNoRows) {
		return model.IssuePlan{}, ErrNotFound
	}
	if err != nil {
		return model.IssuePlan{}, err
	}
	item.Subtasks, err = p.listSubtasks(ctx, item.ID)
	return item, err
}

func (p *Postgres) listSubtasks(ctx context.Context, issuePlanID string) ([]model.Subtask, error) {
	rows, err := p.db.QueryContext(ctx, `SELECT s.id, s.issue_plan_id, s.title, s.prompt, COALESCE(s.repository_id, ''), COALESCE(r.name, ''), s.execution_wave, s.sort_order, s.status, s.mr_url, s.pipeline_url, s.created_at, s.updated_at FROM subtasks s LEFT JOIN repositories r ON r.id = s.repository_id WHERE s.issue_plan_id = $1 ORDER BY s.execution_wave, s.sort_order, s.created_at, s.id`, issuePlanID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := make([]model.Subtask, 0)
	for rows.Next() {
		var task model.Subtask
		if err := rows.Scan(&task.ID, &task.IssuePlanID, &task.Title, &task.Prompt, &task.RepositoryID, &task.RepositoryName, &task.ExecutionWave, &task.SortOrder, &task.Status, &task.MRURL, &task.PipelineURL, &task.CreatedAt, &task.UpdatedAt); err != nil {
			return nil, err
		}
		result = append(result, task)
	}
	return result, rows.Err()
}

func (p *Postgres) SaveWorkflowLayout(ctx context.Context, ownerID, id string, expectedRevision int, tasks []model.Subtask) (model.IssuePlan, error) {
	if err := p.claimLegacyRows(ctx, ownerID); err != nil {
		return model.IssuePlan{}, err
	}
	tx, err := p.db.BeginTx(ctx, nil)
	if err != nil {
		return model.IssuePlan{}, err
	}
	defer tx.Rollback()

	var planID, status string
	var revision int
	err = tx.QueryRowContext(ctx, `SELECT id, status, workflow_revision FROM issue_plans WHERE owner_id=$2 AND id = $1 FOR UPDATE`, id, ownerID).Scan(&planID, &status, &revision)
	if errors.Is(err, sql.ErrNoRows) {
		return model.IssuePlan{}, ErrNotFound
	}
	if err != nil {
		return model.IssuePlan{}, err
	}
	if status != "DRAFT" && status != "PENDING_APPROVAL" {
		return model.IssuePlan{}, ErrConflict
	}
	if revision != expectedRevision {
		return model.IssuePlan{}, ErrConflict
	}

	existingIDs := make(map[string]struct{})
	rows, err := tx.QueryContext(ctx, `SELECT id FROM subtasks WHERE issue_plan_id = $1`, planID)
	if err != nil {
		return model.IssuePlan{}, err
	}
	for rows.Next() {
		var taskID string
		if err := rows.Scan(&taskID); err != nil {
			rows.Close()
			return model.IssuePlan{}, err
		}
		existingIDs[taskID] = struct{}{}
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return model.IssuePlan{}, err
	}
	rows.Close()

	keptIDs := make(map[string]struct{}, len(tasks))
	for _, task := range tasks {
		if task.RepositoryID != "" {
			var valid bool
			if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM repositories WHERE id = $1 AND kind = 'business' AND owner_id=$2)`, task.RepositoryID, ownerID).Scan(&valid); err != nil {
				return model.IssuePlan{}, err
			}
			if !valid {
				return model.IssuePlan{}, ErrInvalid
			}
		}
		if task.ID == "" {
			continue
		}
		if _, belongs := existingIDs[task.ID]; !belongs {
			return model.IssuePlan{}, ErrInvalid
		}
		keptIDs[task.ID] = struct{}{}
	}
	for taskID := range existingIDs {
		if _, keep := keptIDs[taskID]; !keep {
			if _, err := tx.ExecContext(ctx, `DELETE FROM subtasks WHERE id = $1 AND issue_plan_id = $2`, taskID, planID); err != nil {
				return model.IssuePlan{}, err
			}
		}
	}
	for _, task := range tasks {
		var repositoryID any
		if task.RepositoryID != "" {
			repositoryID = task.RepositoryID
		}
		if task.ID == "" {
			taskID := uuid.NewString()
			_, err = tx.ExecContext(ctx, `INSERT INTO subtasks(id, issue_plan_id, title, prompt, repository_id, execution_wave, sort_order) VALUES($1,$2,$3,$4,$5,$6,$7)`, taskID, planID, task.Title, task.Prompt, repositoryID, task.ExecutionWave, task.SortOrder)
		} else {
			_, err = tx.ExecContext(ctx, `UPDATE subtasks SET title = $1, prompt = $2, repository_id = $3, execution_wave = $4, sort_order = $5, updated_at = NOW() WHERE id = $6 AND issue_plan_id = $7`, task.Title, task.Prompt, repositoryID, task.ExecutionWave, task.SortOrder, task.ID, planID)
		}
		if err != nil {
			return model.IssuePlan{}, err
		}
	}
	if _, err := tx.ExecContext(ctx, `UPDATE issue_plans SET workflow_revision = workflow_revision + 1, updated_at = NOW() WHERE id = $1`, planID); err != nil {
		return model.IssuePlan{}, err
	}
	if err := tx.Commit(); err != nil {
		return model.IssuePlan{}, err
	}
	return p.GetIssuePlan(ctx, ownerID, planID)
}

func (p *Postgres) ImportIssue(ctx context.Context, item model.IssuePlan) (model.IssuePlan, bool, error) {
	if item.OwnerID == "" {
		item.OwnerID = auth.UserID(ctx)
	}
	if item.ProviderProjectID == "" {
		item.ProviderProjectID = item.ProjectPath
	}
	if item.OwnerID == "" {
		return model.IssuePlan{}, false, ErrInvalid
	}
	var ownerID any
	if item.OwnerID != "" {
		ownerID = item.OwnerID
	}
	if item.SourceSyncedAt == nil {
		now := time.Now().UTC()
		item.SourceSyncedAt = &now
	}
	var id string
	labelsJSON, err := json.Marshal(nonNilStringSlice(item.Labels))
	if err != nil {
		return model.IssuePlan{}, false, err
	}
	err = p.db.QueryRowContext(ctx, `INSERT INTO issue_plans(id, owner_id, provider, project_path, provider_project_id, issue_iid, title, description, gitlab_state, labels, source_state_reason, source_updated_at, source_synced_at, web_url, status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) ON CONFLICT DO NOTHING RETURNING id`, item.ID, ownerID, item.Provider, item.ProjectPath, item.ProviderProjectID, item.IssueIID, item.Title, item.Description, item.GitLabState, labelsJSON, item.StateReason, item.SourceUpdatedAt, item.SourceSyncedAt, item.WebURL, item.Status).Scan(&id)
	created := err == nil
	if errors.Is(err, sql.ErrNoRows) {
		err = p.db.QueryRowContext(ctx, `SELECT id FROM issue_plans WHERE owner_id=$1 AND provider=$2 AND provider_project_id=$3 AND issue_iid=$4 ORDER BY updated_at DESC LIMIT 1`, item.OwnerID, item.Provider, item.ProviderProjectID, item.IssueIID).Scan(&id)
	}
	if err != nil {
		return model.IssuePlan{}, false, err
	}
	result, err := p.getIssuePlanByID(ctx, item.OwnerID, id)
	return result, created, err
}

func (p *Postgres) getIssuePlanByID(ctx context.Context, ownerID, id string) (model.IssuePlan, error) {
	item, err := scanIssuePlan(p.db.QueryRowContext(ctx, `SELECT `+issuePlanSelectColumns+` FROM issue_plans WHERE owner_id=$1 AND id=$2`, ownerID, id))
	if errors.Is(err, sql.ErrNoRows) {
		return model.IssuePlan{}, ErrNotFound
	}
	if err != nil {
		return model.IssuePlan{}, err
	}
	item.Subtasks, err = p.listSubtasks(ctx, item.ID)
	return item, err
}

func (p *Postgres) UpdateIssueSource(ctx context.Context, ownerID, id, state, stateReason string, labels []string, sourceUpdatedAt, syncedAt time.Time) (model.IssuePlan, error) {
	if ownerID == "" || id == "" {
		return model.IssuePlan{}, ErrInvalid
	}
	var sourceUpdated any
	if !sourceUpdatedAt.IsZero() {
		sourceUpdated = sourceUpdatedAt
	}
	labelsJSON, err := json.Marshal(nonNilStringSlice(labels))
	if err != nil {
		return model.IssuePlan{}, err
	}
	result, err := p.db.ExecContext(ctx, `UPDATE issue_plans SET gitlab_state=$3, labels=$4, source_state_reason=$5, source_updated_at=$6, source_synced_at=$7 WHERE owner_id=$1 AND id=$2`, ownerID, id, state, labelsJSON, stateReason, sourceUpdated, syncedAt)
	if err != nil {
		return model.IssuePlan{}, err
	}
	count, err := result.RowsAffected()
	if err != nil {
		return model.IssuePlan{}, err
	}
	if count == 0 {
		return model.IssuePlan{}, ErrNotFound
	}
	return p.getIssuePlanByID(ctx, ownerID, id)
}

func (p *Postgres) ListIssuePlansForSourceSync(ctx context.Context, ownerID string, staleBefore time.Time, limit int) ([]model.IssuePlan, error) {
	if limit < 1 || limit > 500 {
		return nil, ErrInvalid
	}
	if ownerID != "" {
		if err := p.claimLegacyRows(ctx, ownerID); err != nil {
			return nil, err
		}
	}
	rows, err := p.db.QueryContext(ctx, `SELECT `+issuePlanSelectColumns+` FROM issue_plans WHERE ($1 = '' OR owner_id=$1) AND status NOT IN ('COMPLETED', 'CANCELLED') AND (source_synced_at IS NULL OR source_synced_at < $2) ORDER BY source_synced_at NULLS FIRST, updated_at ASC LIMIT $3`, ownerID, staleBefore, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]model.IssuePlan, 0)
	for rows.Next() {
		item, err := scanIssuePlan(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (p *Postgres) InboxSummary(ctx context.Context, ownerID string) (model.InboxSummary, error) {
	if err := p.claimLegacyRows(ctx, ownerID); err != nil {
		return model.InboxSummary{}, err
	}
	var summary model.InboxSummary
	err := p.db.QueryRowContext(ctx, `SELECT (SELECT COUNT(*) FROM issue_plans WHERE owner_id=$1 AND status = 'PENDING_APPROVAL'), (SELECT COUNT(*) FROM subtasks s JOIN issue_plans i ON i.id=s.issue_plan_id WHERE i.owner_id=$1 AND s.status = 'READY_FOR_REVIEW')`, ownerID).Scan(&summary.PendingPlanApproval, &summary.ReadyForReview)
	return summary, err
}

func (p *Postgres) RunsSummary(ctx context.Context, ownerID string, concurrencyCap int) (model.RunsSummary, error) {
	if err := p.claimLegacyRows(ctx, ownerID); err != nil {
		return model.RunsSummary{}, err
	}
	var summary model.RunsSummary
	summary.ConcurrencyCap = concurrencyCap
	err := p.db.QueryRowContext(ctx, `SELECT COUNT(*) FILTER (WHERE s.status IN ('RUNNING','MERGING')), COUNT(*) FILTER (WHERE s.status IN ('QUEUED','MERGE_QUEUED')) FROM subtasks s JOIN issue_plans i ON i.id=s.issue_plan_id WHERE i.owner_id=$1`, ownerID).Scan(&summary.Running, &summary.Queued)
	if err != nil {
		return model.RunsSummary{}, err
	}
	rows, err := p.db.QueryContext(ctx, `SELECT s.id, s.issue_plan_id, i.title, COALESCE(r.name, ''), s.status, s.updated_at FROM subtasks s JOIN issue_plans i ON i.id=s.issue_plan_id LEFT JOIN repositories r ON r.id=s.repository_id AND r.owner_id=i.owner_id WHERE i.owner_id=$1 AND s.status IN ('RUNNING','QUEUED','MERGING','MERGE_QUEUED') ORDER BY s.updated_at DESC LIMIT 100`, ownerID)
	if err != nil {
		return model.RunsSummary{}, err
	}
	defer rows.Close()
	summary.ActiveRuns = make([]model.ActiveRun, 0)
	for rows.Next() {
		var run model.ActiveRun
		if err := rows.Scan(&run.ID, &run.IssuePlanID, &run.Title, &run.Repository, &run.Status, &run.UpdatedAt); err != nil {
			return model.RunsSummary{}, err
		}
		summary.ActiveRuns = append(summary.ActiveRuns, run)
	}
	return summary, rows.Err()
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		return pgErr.Code == "23505"
	}
	return strings.Contains(err.Error(), "SQLSTATE 23505") || strings.Contains(err.Error(), "duplicate key")
}
