-- Local username/password becomes the platform identity. Existing OAuth-created
-- users remain readable for explicit future migration, but cannot log in until
-- an operator supplies a password through a future migration flow.
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT;
UPDATE users SET password_hash = '' WHERE password_hash IS NULL;
ALTER TABLE users ALTER COLUMN password_hash SET NOT NULL;
ALTER TABLE users ALTER COLUMN gitlab_user_id DROP NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users (LOWER(username));
