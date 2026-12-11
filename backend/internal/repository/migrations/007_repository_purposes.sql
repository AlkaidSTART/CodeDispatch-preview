ALTER TABLE repositories
    ADD COLUMN IF NOT EXISTS purposes JSONB NOT NULL DEFAULT '["business"]'::jsonb;

UPDATE repositories
SET purposes = jsonb_build_array(kind)
WHERE kind = 'issue'
  AND purposes = '["business"]'::jsonb;

ALTER TABLE repositories DROP CONSTRAINT IF EXISTS repositories_purposes_check;
ALTER TABLE repositories ADD CONSTRAINT repositories_purposes_check CHECK (
    jsonb_typeof(purposes) = 'array'
    AND jsonb_array_length(purposes) > 0
    AND purposes <@ '["issue", "business"]'::jsonb
);
