import type { ColumnSchema, FileFormat, RowData } from '@/types';

/**
 * In-memory dataset bridge between the landing page, external uploaders,
 * and the workspace. Supports single and multiple datasets (up to 4 files).
 */
export interface PendingDatasetPayload {
  id?: string;
  name: string;
  format: FileFormat;
  rowCount: number;
  columnCount: number;
  columns: ColumnSchema[];
  rows: RowData[];
}

let pendingDatasets: PendingDatasetPayload[] = [];

export function setPendingDataset(payload: PendingDatasetPayload): void {
  pendingDatasets = [payload];
}

export function setPendingDatasets(payloads: PendingDatasetPayload[]): void {
  pendingDatasets = payloads.slice(0, 4);
}

export function consumePendingDataset(): PendingDatasetPayload | null {
  if (pendingDatasets.length === 0) return null;
  const payload = pendingDatasets[0];
  pendingDatasets = [];
  return payload;
}

export function consumePendingDatasets(): PendingDatasetPayload[] {
  const payloads = [...pendingDatasets];
  pendingDatasets = [];
  return payloads;
}
