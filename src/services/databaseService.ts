import { supabase } from '@/db/supabase';
import type { ColumnSchema, Dataset, RowData, CleaningLog } from '@/types';

/**
 * Supabase Database Persistence Service
 * Persists datasets, version snapshots (original vs cleaned), and cleaning execution logs.
 */

export interface DbDataset {
  id: string;
  name: string;
  original_filename: string;
  file_format: string;
  row_count: number;
  column_count: number;
  schema_info: ColumnSchema[];
  status: string;
  raw_data?: RowData[];
  is_cleaned: boolean;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface DbSnapshot {
  id: string;
  dataset_id: string;
  version_label: string;
  description: string;
  row_count: number;
  schema_info: ColumnSchema[];
  snapshot_rows: RowData[];
  created_at: string;
}

export const databaseService = {
  /**
   * Upsert dataset metadata and rows into Supabase
   */
  async saveDataset(dataset: Dataset, rows: RowData[], columns: ColumnSchema[], isCleaned = false, version = 1): Promise<boolean> {
    try {
      // Store sample or sliced rows for safe transport if dataset is very large
      const safeRows = rows.length > 5000 ? rows.slice(0, 5000) : rows;

      const payload = {
        id: dataset.id,
        name: dataset.name,
        original_filename: dataset.original_filename,
        file_format: dataset.file_format,
        row_count: rows.length,
        column_count: columns.length,
        schema_info: columns,
        status: dataset.status ?? 'ready',
        raw_data: safeRows,
        is_cleaned: isCleaned,
        version: version,
        updated_at: new Date().toISOString(),
      };

      const { error } = await supabase.from('datasets').upsert(payload, { onConflict: 'id' });
      if (error) {
        console.warn('[DatabaseService] Failed to upsert dataset to Supabase:', error.message);
        return false;
      }
      return true;
    } catch (err) {
      console.warn('[DatabaseService] saveDataset error:', err);
      return false;
    }
  },

  /**
   * Save a snapshot (e.g. Original Baseline or Cleaned Version) to preserve original data
   */
  async saveSnapshot(
    datasetId: string,
    versionLabel: string,
    description: string,
    rows: RowData[],
    columns: ColumnSchema[]
  ): Promise<boolean> {
    try {
      const safeRows = rows.length > 2500 ? rows.slice(0, 2500) : rows;
      const { error } = await supabase.from('dataset_snapshots').insert({
        dataset_id: datasetId,
        version_label: versionLabel,
        description,
        row_count: rows.length,
        schema_info: columns,
        snapshot_rows: safeRows,
      });

      if (error) {
        console.warn('[DatabaseService] Failed to save snapshot:', error.message);
        return false;
      }
      return true;
    } catch (err) {
      console.warn('[DatabaseService] saveSnapshot error:', err);
      return false;
    }
  },

  /**
   * Save a cleaning log record in Supabase
   */
  async saveCleaningLog(
    datasetId: string,
    actionType: string,
    description: string,
    affectedRows: number,
    operations: string[] = []
  ): Promise<boolean> {
    try {
      const { error } = await supabase.from('cleaning_logs').insert({
        dataset_id: datasetId,
        action_type: actionType,
        description,
        affected_rows: affectedRows,
        operations,
        status: 'success',
      });

      if (error) {
        console.warn('[DatabaseService] Failed to save cleaning log:', error.message);
        return false;
      }
      return true;
    } catch (err) {
      console.warn('[DatabaseService] saveCleaningLog error:', err);
      return false;
    }
  },

  /**
   * Fetch all persisted datasets from Supabase
   */
  async getDatasets(): Promise<DbDataset[]> {
    try {
      const { data, error } = await supabase
        .from('datasets')
        .select('*')
        .order('updated_at', { ascending: false })
        .limit(10);

      if (error) {
        console.warn('[DatabaseService] Failed to fetch datasets:', error.message);
        return [];
      }
      return Array.isArray(data) ? (data as DbDataset[]) : [];
    } catch {
      return [];
    }
  },

  /**
   * Fetch snapshots for a dataset
   */
  async getSnapshots(datasetId: string): Promise<DbSnapshot[]> {
    try {
      const { data, error } = await supabase
        .from('dataset_snapshots')
        .select('*')
        .eq('dataset_id', datasetId)
        .order('created_at', { ascending: false })
        .limit(20);

      if (error) {
        console.warn('[DatabaseService] Failed to fetch snapshots:', error.message);
        return [];
      }
      return Array.isArray(data) ? (data as DbSnapshot[]) : [];
    } catch {
      return [];
    }
  },

  /**
   * Fetch cleaning logs for a dataset
   */
  async getCleaningLogs(datasetId: string): Promise<CleaningLog[]> {
    try {
      const { data, error } = await supabase
        .from('cleaning_logs')
        .select('*')
        .eq('dataset_id', datasetId)
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) return [];
      return (data ?? []).map((item) => ({
        id: item.id,
        dataset_id: item.dataset_id,
        operation_type: item.action_type,
        operation_mode: 'smart',
        description: item.description,
        affected_rows: item.affected_rows,
        affected_columns: item.operations ?? [],
        before_snapshot: null,
        created_at: item.created_at,
      }));
    } catch {
      return [];
    }
  },
};
