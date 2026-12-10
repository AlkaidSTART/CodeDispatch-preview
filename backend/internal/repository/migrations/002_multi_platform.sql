CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    gitlab_user_id TEXT NOT NULL UNIQUE,
    username TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS user_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expiry ON user_sessions(expires_at);
CREATE TABLE IF NOT EXISTS oauth_states (
    state_hash TEXT PRIMARY KEY,
    provider TEXT NOT NULL CHECK (provider IN ('gitlab', 'github', 'gitee')),
    purpose TEXT NOT NULL CHECK (purpose IN ('login', 'link')),
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK ((purpose = 'login' AND user_id IS NULL) OR (purpose = 'link' AND user_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_oauth_states_expiry ON oauth_states(expires_at);
CREATE TABLE IF NOT EXISTS provider_credentials (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK (provider IN ('gitlab', 'github', 'gitee')),
    provider_user_id TEXT NOT NULL,
    account_name TEXT NOT NULL,
    access_token BYTEA NOT NULL,
    refresh_token BYTEA,
    expires_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, provider)
);
ALTER TABLE repositories ADD COLUMN IF NOT EXISTS provider TEXT NOT NULL DEFAULT 'gitlab';
ALTER TABLE repositories ADD COLUMN IF NOT EXISTS provider_project_id TEXT NOT NULL DEFAULT '';
ALTER TABLE repositories ADD COLUMN IF NOT EXISTS owner_id TEXT;
UPDATE repositories SET provider_project_id = gitlab_project_id::text WHERE provider_project_id = '' AND gitlab_project_id IS NOT NULL;
ALTER TABLE repositories ALTER COLUMN gitlab_project_id DROP NOT NULL;
ALTER TABLE repositories DROP CONSTRAINT IF EXISTS repositories_project_path_key;
ALTER TABLE repositories DROP CONSTRAINT IF EXISTS repositories_gitlab_project_id_key;
ALTER TABLE repositories DROP CONSTRAINT IF EXISTS repositories_gitlab_project_id_key1;
ALTER TABLE repositories DROP CONSTRAINT IF EXISTS repositories_gitlab_project_id_key2;
DROP INDEX IF EXISTS repositories_gitlab_project_id_key;
ALTER TABLE repositories DROP CONSTRAINT IF EXISTS repositories_provider_project_id_key;
DROP INDEX IF EXISTS idx_repositories_provider_path;
DROP INDEX IF EXISTS idx_repositories_provider_id;
CREATE UNIQUE INDEX IF NOT EXISTS idx_repositories_provider_path ON repositories(COALESCE(owner_id, ''), provider, project_path);
CREATE UNIQUE INDEX IF NOT EXISTS idx_repositories_provider_id ON repositories(COALESCE(owner_id, ''), provider, provider_project_id);
ALTER TABLE issue_plans ADD COLUMN IF NOT EXISTS provider TEXT NOT NULL DEFAULT 'gitlab';
ALTER TABLE issue_plans ADD COLUMN IF NOT EXISTS provider_project_id TEXT NOT NULL DEFAULT '';
ALTER TABLE issue_plans ADD COLUMN IF NOT EXISTS owner_id TEXT;
UPDATE issue_plans SET provider_project_id = r.provider_project_id FROM repositories r WHERE issue_plans.project_path = r.project_path AND issue_plans.provider_project_id = '';
UPDATE issue_plans SET provider_project_id = project_path WHERE provider_project_id = '';
ALTER TABLE issue_plans DROP CONSTRAINT IF EXISTS issue_plans_project_path_issue_iid_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_issue_plans_source_identity ON issue_plans(COALESCE(owner_id, ''), provider, provider_project_id, issue_iid);
ALTER TABLE repositories DROP CONSTRAINT IF EXISTS repositories_owner_id_fkey;
ALTER TABLE repositories ADD CONSTRAINT repositories_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE issue_plans DROP CONSTRAINT IF EXISTS issue_plans_owner_id_fkey;
ALTER TABLE issue_plans ADD CONSTRAINT issue_plans_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE;
