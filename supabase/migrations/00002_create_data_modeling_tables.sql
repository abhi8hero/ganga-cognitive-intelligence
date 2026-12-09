CREATE TABLE IF NOT EXISTS data_models (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    model_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS data_model_versions (
    id TEXT PRIMARY KEY,
    model_id TEXT NOT NULL REFERENCES data_models(id) ON DELETE CASCADE,
    version INTEGER NOT NULL DEFAULT 1,
    label TEXT NOT NULL DEFAULT 'Snapshot',
    snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_data_models_updated_at ON data_models (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_data_model_versions_model_id ON data_model_versions (model_id, created_at DESC);

ALTER TABLE data_models ENABLE ROW LEVEL SECURITY;
ALTER TABLE data_model_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow anon read data_models" ON data_models;
DROP POLICY IF EXISTS "Allow anon insert data_models" ON data_models;
DROP POLICY IF EXISTS "Allow anon update data_models" ON data_models;
DROP POLICY IF EXISTS "Allow anon delete data_models" ON data_models;
DROP POLICY IF EXISTS "Allow authenticated read data_models" ON data_models;
DROP POLICY IF EXISTS "Allow authenticated insert data_models" ON data_models;
DROP POLICY IF EXISTS "Allow authenticated update data_models" ON data_models;
DROP POLICY IF EXISTS "Allow authenticated delete data_models" ON data_models;

CREATE POLICY "Allow anon read data_models" ON data_models FOR SELECT TO anon USING (true);
CREATE POLICY "Allow anon insert data_models" ON data_models FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Allow anon update data_models" ON data_models FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon delete data_models" ON data_models FOR DELETE TO anon USING (true);

CREATE POLICY "Allow authenticated read data_models" ON data_models FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated insert data_models" ON data_models FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Allow authenticated update data_models" ON data_models FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated delete data_models" ON data_models FOR DELETE TO authenticated USING (true);

DROP POLICY IF EXISTS "Allow anon read data_model_versions" ON data_model_versions;
DROP POLICY IF EXISTS "Allow anon insert data_model_versions" ON data_model_versions;
DROP POLICY IF EXISTS "Allow anon update data_model_versions" ON data_model_versions;
DROP POLICY IF EXISTS "Allow anon delete data_model_versions" ON data_model_versions;
DROP POLICY IF EXISTS "Allow authenticated read data_model_versions" ON data_model_versions;
DROP POLICY IF EXISTS "Allow authenticated insert data_model_versions" ON data_model_versions;
DROP POLICY IF EXISTS "Allow authenticated update data_model_versions" ON data_model_versions;
DROP POLICY IF EXISTS "Allow authenticated delete data_model_versions" ON data_model_versions;

CREATE POLICY "Allow anon read data_model_versions" ON data_model_versions FOR SELECT TO anon USING (true);
CREATE POLICY "Allow anon insert data_model_versions" ON data_model_versions FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Allow anon update data_model_versions" ON data_model_versions FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon delete data_model_versions" ON data_model_versions FOR DELETE TO anon USING (true);

CREATE POLICY "Allow authenticated read data_model_versions" ON data_model_versions FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated insert data_model_versions" ON data_model_versions FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Allow authenticated update data_model_versions" ON data_model_versions FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated delete data_model_versions" ON data_model_versions FOR DELETE TO authenticated USING (true);