ALTER TABLE subtasks ADD COLUMN IF NOT EXISTS execution_wave INTEGER NOT NULL DEFAULT 1;
ALTER TABLE subtasks ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;
WITH ordered_subtasks AS (SELECT id, ROW_NUMBER() OVER (PARTITION BY issue_plan_id ORDER BY created_at, id) - 1 AS position FROM subtasks)
UPDATE subtasks SET sort_order = ordered_subtasks.position FROM ordered_subtasks WHERE subtasks.id = ordered_subtasks.id;
DO $$ BEGIN ALTER TABLE subtasks ADD CONSTRAINT subtasks_execution_wave_positive CHECK (execution_wave > 0); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE subtasks ADD CONSTRAINT subtasks_sort_order_non_negative CHECK (sort_order >= 0); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_subtasks_plan_layout ON subtasks(issue_plan_id, execution_wave, sort_order);
