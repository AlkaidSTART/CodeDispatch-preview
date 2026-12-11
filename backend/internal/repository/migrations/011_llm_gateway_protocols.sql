CREATE TABLE IF NOT EXISTS llm_gateway_connections (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    protocol TEXT NOT NULL CHECK (protocol IN ('openai', 'anthropic', 'gemini')),
    base_url TEXT NOT NULL DEFAULT '',
    api_key_encrypted BYTEA,
    api_key_hint TEXT NOT NULL DEFAULT '',
    available_models JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_llm_gateway_connections_user ON llm_gateway_connections(user_id, created_at);

CREATE TABLE IF NOT EXISTS llm_gateway_client_keys (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    key_hash TEXT NOT NULL UNIQUE,
    key_prefix TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_at TIMESTAMPTZ,
    last_used_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_llm_gateway_client_keys_user ON llm_gateway_client_keys(user_id, created_at DESC);

INSERT INTO llm_gateway_connections (
    id, user_id, name, protocol, base_url, api_key_encrypted, api_key_hint, available_models
)
SELECT
    'legacy-' || user_id,
    user_id,
    '默认 OpenAI 网关',
    'openai',
    base_url,
    api_key_encrypted,
    api_key_hint,
    available_models
FROM llm_gateway_configs
WHERE base_url <> ''
ON CONFLICT (id) DO NOTHING;
