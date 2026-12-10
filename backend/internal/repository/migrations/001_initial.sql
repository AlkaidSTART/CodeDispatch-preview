CREATE TABLE IF NOT EXISTS repositories (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('issue', 'business')),
    project_path TEXT NOT NULL UNIQUE,
    gitlab_project_id BIGINT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    web_url TEXT NOT NULL,
    clone_url TEXT NOT NULL DEFAULT '',
    default_branch TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    tech_stack JSONB NOT NULL DEFAULT '[]'::jsonb,
    agent_image TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS issue_plans (
    id TEXT PRIMARY KEY,
    project_path TEXT NOT NULL,
    issue_iid INTEGER NOT NULL CHECK (issue_iid > 0),
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    gitlab_state TEXT NOT NULL DEFAULT '',
    web_url TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PENDING_APPROVAL', 'RUNNING', 'PARTIAL_MERGED', 'COMPLETED', 'CANCELLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (project_path, issue_iid)
);

CREATE TABLE IF NOT EXISTS subtasks (
    id TEXT PRIMARY KEY,
    issue_plan_id TEXT NOT NULL REFERENCES issue_plans(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    prompt TEXT NOT NULL DEFAULT '',
    repository_id TEXT REFERENCES repositories(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'QUEUED',
    mr_url TEXT NOT NULL DEFAULT '',
    pipeline_url TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_issue_plans_status_updated ON issue_plans(status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_subtasks_status_updated ON subtasks(status, updated_at DESC);
