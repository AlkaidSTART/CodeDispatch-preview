CREATE TABLE IF NOT EXISTS llm_gateway_configs (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    base_url TEXT NOT NULL DEFAULT '',
    api_key_encrypted BYTEA,
    api_key_hint TEXT NOT NULL DEFAULT '',
    available_models JSONB NOT NULL DEFAULT '[]'::jsonb,
    default_model TEXT NOT NULL DEFAULT '',
    split_model TEXT NOT NULL DEFAULT '',
    coding_model TEXT NOT NULL DEFAULT '',
    review_model TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
