-- Rebuild resource identity constraints per owner, including databases that
-- already recorded 002_multi_platform before the owner-scoped index fix.
ALTER TABLE repositories DROP CONSTRAINT IF EXISTS repositories_project_path_key;
ALTER TABLE repositories DROP CONSTRAINT IF EXISTS repositories_gitlab_project_id_key;
ALTER TABLE repositories DROP CONSTRAINT IF EXISTS repositories_gitlab_project_id_key1;
ALTER TABLE repositories DROP CONSTRAINT IF EXISTS repositories_gitlab_project_id_key2;
ALTER TABLE repositories DROP CONSTRAINT IF EXISTS repositories_provider_project_id_key;
DROP INDEX IF EXISTS repositories_gitlab_project_id_key;
DROP INDEX IF EXISTS idx_repositories_provider_path;
DROP INDEX IF EXISTS idx_repositories_provider_id;
CREATE UNIQUE INDEX idx_repositories_provider_path
    ON repositories(COALESCE(owner_id, ''), provider, project_path);
CREATE UNIQUE INDEX idx_repositories_provider_id
    ON repositories(COALESCE(owner_id, ''), provider, provider_project_id);

UPDATE issue_plans SET provider_project_id = r.provider_project_id
FROM repositories r
WHERE issue_plans.project_path = r.project_path AND issue_plans.provider = r.provider
  AND issue_plans.provider_project_id = '';
UPDATE issue_plans SET provider_project_id = project_path WHERE provider_project_id = '';
ALTER TABLE issue_plans DROP CONSTRAINT IF EXISTS issue_plans_project_path_issue_iid_key;
DROP INDEX IF EXISTS idx_issue_plans_source_identity;
CREATE UNIQUE INDEX idx_issue_plans_source_identity
    ON issue_plans(COALESCE(owner_id, ''), provider, provider_project_id, issue_iid);
