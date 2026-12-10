package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"codedispatch-preview/internal/model"
)

var ErrNotFound = errors.New("not found")
var ErrConflict = errors.New("conflict")

type Postgres struct{ db *sql.DB }

func NewPostgres(db *sql.DB) *Postgres { return &Postgres{db: db} }

func (p *Postgres) ListRepositories(ctx context.Context) ([]model.Repository, error) {
	rows, err := p.db.QueryContext(ctx, `SELECT id, kind, project_path, name, web_url, clone_url, default_branch, description, tech_stack, agent_image, gitlab_project_id, created_at FROM repositories ORDER BY kind, name`)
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
	techStack, err := json.Marshal(repo.TechStack)
	if err != nil {
		return model.Repository{}, err
	}
	_, err = p.db.ExecContext(ctx, `INSERT INTO repositories(id, kind, project_path, gitlab_project_id, name, web_url, clone_url, default_branch, description, tech_stack, agent_image) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, repo.ID, repo.Kind, repo.ProjectPath, repo.GitLabProjectID, repo.Name, repo.WebURL, repo.CloneURL, repo.DefaultBranch, repo.Description, techStack, repo.AgentImage)
	if err != nil {
		if isUniqueViolation(err) {
			return model.Repository{}, ErrConflict
		}
		return model.Repository{}, err
	}
	return p.repositoryByID(ctx, repo.ID)
}

func (p *Postgres) repositoryByID(ctx context.Context, id string) (model.Repository, error) {
	return scanRepository(p.db.QueryRowContext(ctx, `SELECT id, kind, project_path, name, web_url, clone_url, default_branch, description, tech_stack, agent_image, gitlab_project_id, created_at FROM repositories WHERE id = $1`, id))
}

type rowScanner interface{ Scan(...any) error }

func scanRepository(row rowScanner) (model.Repository, error) {
	var repo model.Repository
	var techStack []byte
	err := row.Scan(&repo.ID, &repo.Kind, &repo.ProjectPath, &repo.Name, &repo.WebURL, &repo.CloneURL, &repo.DefaultBranch, &repo.Description, &techStack, &repo.AgentImage, &repo.GitLabProjectID, &repo.CreatedAt)
	if err != nil {
		return model.Repository{}, err
	}
	if err := json.Unmarshal(techStack, &repo.TechStack); err != nil {
		return model.Repository{}, fmt.Errorf("decode repository tech_stack: %w", err)
	}
	if repo.TechStack == nil {
		repo.TechStack = []string{}
	}
	return repo, nil
}

func (p *Postgres) ListIssuePlans(ctx context.Context, status string, limit, offset int) ([]model.IssuePlan, error) {
	rows, err := p.db.QueryContext(ctx, `SELECT id, project_path, issue_iid, title, description, gitlab_state, web_url, status, created_at, updated_at FROM issue_plans WHERE ($1 = '' OR status = $1) ORDER BY updated_at DESC, created_at DESC LIMIT $2 OFFSET $3`, status, limit, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := make([]model.IssuePlan, 0)
	for rows.Next() {
		var item model.IssuePlan
		if err := rows.Scan(&item.ID, &item.ProjectPath, &item.IssueIID, &item.Title, &item.Description, &item.GitLabState, &item.WebURL, &item.Status, &item.CreatedAt, &item.UpdatedAt); err != nil {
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

func (p *Postgres) GetIssuePlan(ctx context.Context, id string) (model.IssuePlan, error) {
	var item model.IssuePlan
	err := p.db.QueryRowContext(ctx, `SELECT id, project_path, issue_iid, title, description, gitlab_state, web_url, status, created_at, updated_at FROM issue_plans WHERE id = $1 OR (project_path || '#' || issue_iid::text) = $1 OR issue_iid::text = $1 ORDER BY CASE WHEN id = $1 THEN 0 WHEN (project_path || '#' || issue_iid::text) = $1 THEN 1 ELSE 2 END, updated_at DESC LIMIT 1`, id).
		Scan(&item.ID, &item.ProjectPath, &item.IssueIID, &item.Title, &item.Description, &item.GitLabState, &item.WebURL, &item.Status, &item.CreatedAt, &item.UpdatedAt)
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
	rows, err := p.db.QueryContext(ctx, `SELECT s.id, s.issue_plan_id, s.title, s.prompt, COALESCE(s.repository_id, ''), COALESCE(r.name, ''), s.status, s.mr_url, s.pipeline_url, s.created_at, s.updated_at FROM subtasks s LEFT JOIN repositories r ON r.id = s.repository_id WHERE s.issue_plan_id = $1 ORDER BY s.created_at, s.id`, issuePlanID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := make([]model.Subtask, 0)
	for rows.Next() {
		var task model.Subtask
		if err := rows.Scan(&task.ID, &task.IssuePlanID, &task.Title, &task.Prompt, &task.RepositoryID, &task.RepositoryName, &task.Status, &task.MRURL, &task.PipelineURL, &task.CreatedAt, &task.UpdatedAt); err != nil {
			return nil, err
		}
		result = append(result, task)
	}
	return result, rows.Err()
}

func (p *Postgres) ImportIssue(ctx context.Context, item model.IssuePlan) (model.IssuePlan, bool, error) {
	_, err := p.db.ExecContext(ctx, `INSERT INTO issue_plans(id, project_path, issue_iid, title, description, gitlab_state, web_url) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(project_path, issue_iid) DO NOTHING`, item.ID, item.ProjectPath, item.IssueIID, item.Title, item.Description, item.GitLabState, item.WebURL)
	if err != nil {
		return model.IssuePlan{}, false, err
	}
	created, err := p.GetIssuePlan(ctx, item.ID)
	if err == nil {
		return created, true, nil
	}
	if !errors.Is(err, ErrNotFound) {
		return model.IssuePlan{}, false, err
	}
	created, err = p.GetIssuePlan(ctx, item.ProjectPath+"#"+fmt.Sprint(item.IssueIID))
	return created, false, err
}

func (p *Postgres) InboxSummary(ctx context.Context) (model.InboxSummary, error) {
	var summary model.InboxSummary
	err := p.db.QueryRowContext(ctx, `SELECT (SELECT COUNT(*) FROM issue_plans WHERE status = 'PENDING_APPROVAL'), (SELECT COUNT(*) FROM subtasks WHERE status = 'READY_FOR_REVIEW')`).Scan(&summary.PendingPlanApproval, &summary.ReadyForReview)
	return summary, err
}

func (p *Postgres) RunsSummary(ctx context.Context, concurrencyCap int) (model.RunsSummary, error) {
	var summary model.RunsSummary
	summary.ConcurrencyCap = concurrencyCap
	err := p.db.QueryRowContext(ctx, `SELECT COUNT(*) FILTER (WHERE status IN ('RUNNING','MERGING')), COUNT(*) FILTER (WHERE status IN ('QUEUED','MERGE_QUEUED')) FROM subtasks`).Scan(&summary.Running, &summary.Queued)
	if err != nil {
		return model.RunsSummary{}, err
	}
	rows, err := p.db.QueryContext(ctx, `SELECT s.id, s.issue_plan_id, i.title, COALESCE(r.name, ''), s.status, s.updated_at FROM subtasks s JOIN issue_plans i ON i.id=s.issue_plan_id LEFT JOIN repositories r ON r.id=s.repository_id WHERE s.status IN ('RUNNING','QUEUED','MERGING','MERGE_QUEUED') ORDER BY s.updated_at DESC LIMIT 100`)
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
	return strings.Contains(err.Error(), "SQLSTATE 23505") || strings.Contains(err.Error(), "duplicate key")
}
