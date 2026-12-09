-- Enable UUID generation
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Table 1: datasets
CREATE TABLE datasets (
    id TEXT PRIMARY KEY DEFAULT uuid_generate_v4()::text,
    name TEXT NOT NULL,
    original_filename TEXT NOT NULL,
    file_format TEXT NOT NULL DEFAULT 'csv',
    row_count INTEGER NOT NULL DEFAULT 0,
    column_count INTEGER NOT NULL DEFAULT 0,
    schema_info JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'ready',
    raw_data JSONB DEFAULT '[]'::jsonb,
    cleaned_data JSONB DEFAULT '[]'::jsonb,
    is_cleaned BOOLEAN NOT NULL DEFAULT false,
    version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 2: dataset_snapshots (preserves original baseline & cleaned versions)
CREATE TABLE dataset_snapshots (
    id TEXT PRIMARY KEY DEFAULT uuid_generate_v4()::text,
    dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
    version_label TEXT NOT NULL,
    description TEXT,
    row_count INTEGER NOT NULL DEFAULT 0,
    schema_info JSONB NOT NULL DEFAULT '[]'::jsonb,
    snapshot_rows JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 3: cleaning_logs
CREATE TABLE cleaning_logs (
    id TEXT PRIMARY KEY DEFAULT uuid_generate_v4()::text,
    dataset_id TEXT REFERENCES datasets(id) ON DELETE CASCADE,
    action_type TEXT NOT NULL,
    description TEXT NOT NULL,
    affected_rows INTEGER NOT NULL DEFAULT 0,
    operations JSONB DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'success',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS on all tables
ALTER TABLE datasets ENABLE ROW LEVEL SECURITY;
ALTER TABLE dataset_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE cleaning_logs ENABLE ROW LEVEL SECURITY;

-- RLS Policies for datasets
CREATE POLICY "Allow anon read datasets" ON datasets FOR SELECT TO anon USING (true);
CREATE POLICY "Allow anon insert datasets" ON datasets FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Allow anon update datasets" ON datasets FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon delete datasets" ON datasets FOR DELETE TO anon USING (true);

CREATE POLICY "Allow authenticated read datasets" ON datasets FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated insert datasets" ON datasets FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Allow authenticated update datasets" ON datasets FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated delete datasets" ON datasets FOR DELETE TO authenticated USING (true);

-- RLS Policies for dataset_snapshots
CREATE POLICY "Allow anon read dataset_snapshots" ON dataset_snapshots FOR SELECT TO anon USING (true);
CREATE POLICY "Allow anon insert dataset_snapshots" ON dataset_snapshots FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Allow anon update dataset_snapshots" ON dataset_snapshots FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon delete dataset_snapshots" ON dataset_snapshots FOR DELETE TO anon USING (true);

CREATE POLICY "Allow authenticated read dataset_snapshots" ON dataset_snapshots FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated insert dataset_snapshots" ON dataset_snapshots FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Allow authenticated update dataset_snapshots" ON dataset_snapshots FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated delete dataset_snapshots" ON dataset_snapshots FOR DELETE TO authenticated USING (true);

-- RLS Policies for cleaning_logs
CREATE POLICY "Allow anon read cleaning_logs" ON cleaning_logs FOR SELECT TO anon USING (true);
CREATE POLICY "Allow anon insert cleaning_logs" ON cleaning_logs FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Allow anon update cleaning_logs" ON cleaning_logs FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Allow anon delete cleaning_logs" ON cleaning_logs FOR DELETE TO anon USING (true);

CREATE POLICY "Allow authenticated read cleaning_logs" ON cleaning_logs FOR SELECT TO authenticated USING (true);
CREATE POLICY "Allow authenticated insert cleaning_logs" ON cleaning_logs FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Allow authenticated update cleaning_logs" ON cleaning_logs FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated delete cleaning_logs" ON cleaning_logs FOR DELETE TO authenticated USING (true);
