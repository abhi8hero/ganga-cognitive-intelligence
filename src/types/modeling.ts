import type { ColumnType } from '@/types';

/** Relationship cardinality expressed as source -> target. */
export type Cardinality = '1:1' | '1:N' | 'N:1' | 'N:M';
export type CrossFilterDirection = 'single' | 'both';
export type KeyRole = 'primary' | 'foreign' | 'unique' | 'none';
export type SuggestionStatus = 'pending' | 'accepted' | 'rejected';
export type IssueSeverity = 'error' | 'warning' | 'info';
export type DetectionMethod = 'auto' | 'manual' | 'ai' | 'star-schema';
export type TableRole = 'fact' | 'dimension' | 'bridge' | 'unknown';

export interface ModelColumn {
  name: string;
  type: ColumnType;
  keyRole: KeyRole;
  nullable: boolean;
  isUnique: boolean;
  distinctCount: number;
  nullCount: number;
  rowCount: number;
  sampleValues: string[];
  /** True when the user overrode the automatically detected key role. */
  manuallySet?: boolean;
}

export interface ModelTable {
  id: string;
  datasetId: string;
  name: string;
  x: number;
  y: number;
  columns: ModelColumn[];
  rowCount: number;
  role: TableRole;
  colorIndex: number;
  collapsed: boolean;
}

export interface ModelRelationship {
  id: string;
  /** "one" side of the relationship. */
  fromTableId: string;
  fromColumn: string;
  /** "many" side of the relationship. */
  toTableId: string;
  toColumn: string;
  cardinality: Cardinality;
  crossFilterDirection: CrossFilterDirection;
  isActive: boolean;
  confidence: number;
  matchPct: number;
  method: DetectionMethod;
  explanation: string;
  createdAt: string;
}

export interface RelationshipSuggestion {
  id: string;
  fromTableId: string;
  fromTableName: string;
  fromColumn: string;
  fromType: ColumnType;
  toTableId: string;
  toTableName: string;
  toColumn: string;
  toType: ColumnType;
  cardinality: Cardinality;
  confidence: number;
  matchPct: number;
  nameSimilarity: number;
  typeCompatibility: number;
  explanation: string;
  status: SuggestionStatus;
}

export interface ValidationIssue {
  id: string;
  code: string;
  severity: IssueSeverity;
  title: string;
  description: string;
  recommendation: string;
  tableId?: string;
  column?: string;
  relationshipId?: string;
}

export interface ModelSettings {
  autoCreateEnabled: boolean;
  autoCreateThreshold: number;
  detectOnAdd: boolean;
}

export interface DataModel {
  id: string;
  name: string;
  description: string;
  tables: ModelTable[];
  relationships: ModelRelationship[];
  settings: ModelSettings;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface ModelVersion {
  id: string;
  modelId: string;
  version: number;
  label: string;
  snapshot: DataModel;
  createdAt: string;
}

export interface AssistantInsight {
  id: string;
  category: 'analysis' | 'relationship' | 'schema' | 'problem' | 'recommendation';
  title: string;
  detail: string;
  severity: IssueSeverity;
  actionLabel?: string;
  actionType?: 'accept-all' | 'generate-star' | 'detect' | 'none';
}

export interface ColumnStats {
  tableId: string;
  column: string;
  values: Set<string>;
  distinctCount: number;
  nonNullCount: number;
  nullCount: number;
  isUnique: boolean;
  truncated: boolean;
}

export interface AnalysisResult {
  tables: ModelTable[];
  stats: Map<string, ColumnStats>;
  suggestions: RelationshipSuggestion[];
  durationMs: number;
}

export const DEFAULT_MODEL_SETTINGS: ModelSettings = {
  autoCreateEnabled: false,
  autoCreateThreshold: 85,
  detectOnAdd: true,
};

export const CARDINALITY_LABEL: Record<Cardinality, string> = {
  '1:1': 'One to One',
  '1:N': 'One to Many',
  'N:1': 'Many to One',
  'N:M': 'Many to Many',
};

export const KEY_ROLE_LABEL: Record<KeyRole, string> = {
  primary: 'Primary Key',
  foreign: 'Foreign Key',
  unique: 'Unique',
  none: 'Attribute',
};
