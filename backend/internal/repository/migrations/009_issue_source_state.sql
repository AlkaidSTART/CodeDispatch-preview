ALTER TABLE issue_plans ADD COLUMN IF NOT EXISTS source_state_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE issue_plans ADD COLUMN IF NOT EXISTS source_updated_at TIMESTAMPTZ;
ALTER TABLE issue_plans ADD COLUMN IF NOT EXISTS source_synced_at TIMESTAMPTZ;
UPDATE issue_plans SET source_synced_at = updated_at WHERE source_synced_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_issue_plans_source_sync
    ON issue_plans(source_synced_at)
    WHERE status NOT IN ('COMPLETED', 'CANCELLED');
