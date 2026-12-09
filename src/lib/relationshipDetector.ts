import type { ColumnSchema, ColumnType, Dataset, RowData } from '@/types';
import type {
  AnalysisResult,
  Cardinality,
  ColumnStats,
  KeyRole,
  ModelColumn,
  ModelRelationship,
  ModelTable,
  RelationshipSuggestion,
  TableRole,
} from '@/types/modeling';

/**
 * Relationship detection engine.
 *
 * Detection is value-driven: column names only contribute a weighted signal, the
 * dominant factor is the measured containment of one column's value domain inside
 * another. All heavy loops are chunked and yield to the event loop so the UI stays
 * responsive on 100k+ row datasets.
 */

const SAMPLE_LIMIT = 6000;
const MAX_DISTINCT = 12000;
const CHUNK_ROWS = 2500;
const MAX_SUGGESTIONS_PER_PAIR = 3;
const MIN_SCORE = 0.5;
const MIN_CONTAINMENT = 0.4;

export interface TableProfileInput {
  dataset: Dataset;
  rows: RowData[];
  columns: ColumnSchema[];
}

const yieldToMain = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// ─── Value / name normalisation ──────────────────────────────────────

export function normalizeValue(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : null;
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  const s = String(v).trim();
  if (!s) return null;
  const lower = s.toLowerCase();
  if (lower === 'null' || lower === 'undefined' || lower === 'na' || lower === 'n/a' || lower === '-') {
    return null;
  }
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    if (Number.isFinite(n)) return String(n);
  }
  return lower;
}

function baseName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function stemName(name: string): string {
  let n = baseName(name);
  n = n.replace(/^(dim|fact|tbl|table|vw|v)/, '');
  n = n.replace(/(id|key|code|no|num|fk|pk)$/, '');
  n = n.replace(/s$/, '');
  return n;
}

function tokenize(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 0 && t !== 'id' && t !== 'key');
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = new Array<number>(b.length + 1);
  let curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const swap = prev;
    prev = curr;
    curr = swap;
  }
  return prev[b.length];
}

export function nameSimilarity(a: string, b: string): number {
  const ba = baseName(a);
  const bb = baseName(b);
  if (!ba || !bb) return 0;
  if (ba === bb) return 1;

  const sa = stemName(a);
  const sb = stemName(b);
  if (sa && sb && sa === sb) return 0.95;

  const ta = tokenize(a);
  const tb = tokenize(b);
  if (ta.length && tb.length) {
    const setB = new Set(tb);
    let shared = 0;
    for (const t of ta) if (setB.has(t)) shared++;
    const union = new Set([...ta, ...tb]).size;
    const jaccard = union > 0 ? shared / union : 0;
    if (jaccard > 0) return Math.min(0.9, 0.45 + jaccard * 0.45);
  }

  if (sa && sb && (sa.includes(sb) || sb.includes(sa))) {
    const shorter = Math.min(sa.length, sb.length);
    if (shorter >= 3) return 0.75;
  }

  const maxLen = Math.max(ba.length, bb.length);
  if (maxLen === 0) return 0;
  const dist = levenshtein(ba, bb);
  const sim = 1 - dist / maxLen;
  return sim > 0.72 ? sim * 0.85 : 0;
}

export function typeCompatibility(a: ColumnType, b: ColumnType): number {
  if (a === 'empty' || b === 'empty') return 0;
  if (a === b) return 1;
  if (a === 'mixed' || b === 'mixed') return 0.5;
  const pair = new Set([a, b]);
  if (pair.has('string') && pair.has('number')) return 0.65;
  if (pair.has('string') && pair.has('date')) return 0.6;
  if (pair.has('string') && pair.has('boolean')) return 0.4;
  if (pair.has('number') && pair.has('boolean')) return 0.3;
  if (pair.has('number') && pair.has('date')) return 0.15;
  if (pair.has('date') && pair.has('boolean')) return 0.1;
  return 0.2;
}

export function isIdLike(name: string): boolean {
  const n = name.toLowerCase();
  return (
    n === 'id' ||
    n === 'key' ||
    n === 'code' ||
    /(^|_)(id|key|code|no|num|uuid|guid)$/.test(n) ||
    /(id|key|code)$/.test(n.replace(/[^a-z0-9]/g, ''))
  );
}

// ─── Profiling ───────────────────────────────────────────────────────

function statsKey(tableId: string, column: string): string {
  return `${tableId}::${column}`;
}

export function getStats(
  stats: Map<string, ColumnStats>,
  tableId: string,
  column: string
): ColumnStats | undefined {
  return stats.get(statsKey(tableId, column));
}

function detectKeyRole(column: ModelColumn): KeyRole {
  if (column.isUnique && column.nullCount === 0) {
    return isIdLike(column.name) ? 'primary' : 'unique';
  }
  if (isIdLike(column.name) && !column.isUnique) return 'foreign';
  return 'none';
}

async function profileTable(
  input: TableProfileInput,
  index: number,
  stats: Map<string, ColumnStats>
): Promise<ModelTable> {
  const { dataset, rows, columns } = input;
  const usableColumns = columns.filter((c) => c.name !== '_row_index');
  const sampleRows = rows.length > SAMPLE_LIMIT ? rows.slice(0, SAMPLE_LIMIT) : rows;

  const valueSets = new Map<string, Set<string>>();
  const nullCounts = new Map<string, number>();
  const nonNullCounts = new Map<string, number>();
  const samples = new Map<string, string[]>();

  for (const col of usableColumns) {
    valueSets.set(col.name, new Set<string>());
    nullCounts.set(col.name, 0);
    nonNullCounts.set(col.name, 0);
    samples.set(col.name, []);
  }

  for (let start = 0; start < sampleRows.length; start += CHUNK_ROWS) {
    const end = Math.min(start + CHUNK_ROWS, sampleRows.length);
    for (let r = start; r < end; r++) {
      const row = sampleRows[r];
      for (const col of usableColumns) {
        const raw = row[col.name];
        const normalized = normalizeValue(raw);
        if (normalized === null) {
          nullCounts.set(col.name, (nullCounts.get(col.name) ?? 0) + 1);
          continue;
        }
        nonNullCounts.set(col.name, (nonNullCounts.get(col.name) ?? 0) + 1);
        const set = valueSets.get(col.name)!;
        if (set.size < MAX_DISTINCT) set.add(normalized);
        const sampleList = samples.get(col.name)!;
        if (sampleList.length < 5 && !sampleList.includes(String(raw))) {
          sampleList.push(String(raw));
        }
      }
    }
    if (end < sampleRows.length) await yieldToMain();
  }

  // Extrapolate null counts to the full dataset when sampling was applied.
  const scale = sampleRows.length > 0 ? rows.length / sampleRows.length : 1;

  const modelColumns: ModelColumn[] = usableColumns.map((col) => {
    const set = valueSets.get(col.name)!;
    const nonNull = nonNullCounts.get(col.name) ?? 0;
    const nulls = Math.round((nullCounts.get(col.name) ?? 0) * scale);
    const truncated = set.size >= MAX_DISTINCT;
    const isUnique = !truncated && nonNull > 0 && set.size === nonNull;
    const column: ModelColumn = {
      name: col.name,
      type: col.type,
      keyRole: 'none',
      nullable: nulls > 0,
      isUnique,
      distinctCount: set.size,
      nullCount: nulls,
      rowCount: rows.length,
      sampleValues: samples.get(col.name) ?? [],
    };
    column.keyRole = detectKeyRole(column);
    stats.set(statsKey(dataset.id, col.name), {
      tableId: dataset.id,
      column: col.name,
      values: set,
      distinctCount: set.size,
      nonNullCount: nonNull,
      nullCount: nulls,
      isUnique,
      truncated,
    });
    return column;
  });

  return {
    id: dataset.id,
    datasetId: dataset.id,
    name: dataset.name,
    x: 0,
    y: 0,
    columns: modelColumns,
    rowCount: rows.length,
    role: 'unknown',
    colorIndex: index % 8,
    collapsed: false,
  };
}

// ─── Relationship scoring ────────────────────────────────────────────

function containment(a: ColumnStats, b: ColumnStats): number {
  const small = a.values.size <= b.values.size ? a.values : b.values;
  const large = a.values.size <= b.values.size ? b.values : a.values;
  if (small.size === 0 || large.size === 0) return 0;
  let hits = 0;
  for (const v of small) if (large.has(v)) hits++;
  return hits / small.size;
}

function jaccard(a: ColumnStats, b: ColumnStats): number {
  const small = a.values.size <= b.values.size ? a.values : b.values;
  const large = a.values.size <= b.values.size ? b.values : a.values;
  if (small.size === 0) return 0;
  let hits = 0;
  for (const v of small) if (large.has(v)) hits++;
  const union = a.values.size + b.values.size - hits;
  return union > 0 ? hits / union : 0;
}

function inferCardinality(aUnique: boolean, bUnique: boolean): { fromIsA: boolean; cardinality: Cardinality } {
  if (aUnique && bUnique) return { fromIsA: true, cardinality: '1:1' };
  if (aUnique) return { fromIsA: true, cardinality: '1:N' };
  if (bUnique) return { fromIsA: false, cardinality: '1:N' };
  return { fromIsA: true, cardinality: 'N:M' };
}

function buildExplanation(
  fromName: string,
  fromCol: string,
  toName: string,
  toCol: string,
  matchPct: number,
  nameSim: number,
  fromUnique: boolean,
  toUnique: boolean
): string {
  const parts: string[] = [];
  parts.push(`${matchPct.toFixed(1)}% of "${toName}.${toCol}" values exist in "${fromName}.${fromCol}"`);
  if (nameSim >= 0.9) parts.push('column names match');
  else if (nameSim >= 0.5) parts.push('column names are semantically similar');
  else parts.push('names differ but value domains overlap');
  if (fromUnique && !toUnique) parts.push(`"${fromName}.${fromCol}" is unique, so it behaves as the primary key`);
  else if (!fromUnique && toUnique) parts.push(`"${toName}.${toCol}" is unique, so it behaves as the primary key`);
  else if (fromUnique && toUnique) parts.push('both columns are unique');
  else parts.push('neither column is unique — many-to-many candidate');
  return parts.join('; ') + '.';
}

export function detectRelationships(
  tables: ModelTable[],
  stats: Map<string, ColumnStats>,
  existing: ModelRelationship[],
  minConfidence = MIN_SCORE * 100
): RelationshipSuggestion[] {
  const existingKeys = new Set(
    existing.map((r) => `${r.fromTableId}::${r.fromColumn}->${r.toTableId}::${r.toColumn}`)
  );
  const suggestions: RelationshipSuggestion[] = [];
  const perPair = new Map<string, number>();

  for (let i = 0; i < tables.length; i++) {
    for (let j = i + 1; j < tables.length; j++) {
      const tableA = tables[i];
      const tableB = tables[j];
      const pairKey = `${tableA.id}|${tableB.id}`;

      for (const colA of tableA.columns) {
        if (colA.type === 'empty' || colA.type === 'boolean') continue;
        const statsA = getStats(stats, tableA.id, colA.name);
        if (!statsA || statsA.distinctCount < 2) continue;

        for (const colB of tableB.columns) {
          if (colB.type === 'empty' || colB.type === 'boolean') continue;
          const statsB = getStats(stats, tableB.id, colB.name);
          if (!statsB || statsB.distinctCount < 2) continue;

          const typeCompat = typeCompatibility(colA.type, colB.type);
          if (typeCompat < 0.3) continue;

          const nameSim = nameSimilarity(colA.name, colB.name);
          const idLike = isIdLike(colA.name) || isIdLike(colB.name);
          const keyish = statsA.isUnique || statsB.isUnique;

          // Guard against measure-to-measure false positives.
          if (!keyish && !idLike && nameSim < 0.6) continue;
          if (colA.type === 'date' && colB.type === 'date' && nameSim < 0.5) continue;

          const contain = containment(statsA, statsB);
          if (contain < MIN_CONTAINMENT) continue;

          const jac = jaccard(statsA, statsB);
          const keyBonus = (statsA.isUnique ? 0.5 : 0) + (statsB.isUnique ? 0.5 : 0);
          const score =
            0.28 * nameSim + 0.17 * typeCompat + 0.45 * contain + 0.10 * keyBonus + 0.05 * jac;

          const confidence = Math.round(Math.min(1, score) * 100);
          if (confidence < minConfidence) continue;

          const { fromIsA, cardinality } = inferCardinality(statsA.isUnique, statsB.isUnique);
          const fromTable = fromIsA ? tableA : tableB;
          const fromCol = fromIsA ? colA : colB;
          const toTable = fromIsA ? tableB : tableA;
          const toCol = fromIsA ? colB : colA;

          const key = `${fromTable.id}::${fromCol.name}->${toTable.id}::${toCol.name}`;
          const reverseKey = `${toTable.id}::${toCol.name}->${fromTable.id}::${fromCol.name}`;
          if (existingKeys.has(key) || existingKeys.has(reverseKey)) continue;

          const count = perPair.get(pairKey) ?? 0;
          if (count >= MAX_SUGGESTIONS_PER_PAIR) continue;

          const matchPct = contain * 100;
          suggestions.push({
            id: `sug-${fromTable.id}-${fromCol.name}-${toTable.id}-${toCol.name}`,
            fromTableId: fromTable.id,
            fromTableName: fromTable.name,
            fromColumn: fromCol.name,
            fromType: fromCol.type,
            toTableId: toTable.id,
            toTableName: toTable.name,
            toColumn: toCol.name,
            toType: toCol.type,
            cardinality,
            confidence,
            matchPct,
            nameSimilarity: Math.round(nameSim * 100),
            typeCompatibility: Math.round(typeCompat * 100),
            explanation: buildExplanation(
              fromTable.name,
              fromCol.name,
              toTable.name,
              toCol.name,
              matchPct,
              nameSim,
              statsA.isUnique === fromIsA,
              statsB.isUnique === !fromIsA
            ),
            status: 'pending',
          });
          perPair.set(pairKey, count + 1);
        }
      }
    }
  }

  return suggestions.sort((a, b) => b.confidence - a.confidence);
}

/** Promote the "many" side of every relationship to a foreign key. */
export function applyKeyRoles(tables: ModelTable[], relationships: ModelRelationship[]): ModelTable[] {
  const fkTargets = new Set<string>();
  const pkSources = new Set<string>();
  for (const rel of relationships) {
    fkTargets.add(`${rel.toTableId}::${rel.toColumn}`);
    pkSources.add(`${rel.fromTableId}::${rel.fromColumn}`);
  }
  return tables.map((table) => ({
    ...table,
    columns: table.columns.map((col) => {
      if (col.manuallySet) return col;
      const key = `${table.id}::${col.name}`;
      if (pkSources.has(key) && col.isUnique) return { ...col, keyRole: 'primary' as KeyRole };
      if (fkTargets.has(key) && col.keyRole !== 'primary') return { ...col, keyRole: 'foreign' as KeyRole };
      return col;
    }),
  }));
}

/** Heuristic fact / dimension / bridge classification. */
export function classifyTables(tables: ModelTable[], relationships: ModelRelationship[]): ModelTable[] {
  const fkCount = new Map<string, number>();
  const pkCount = new Map<string, number>();
  for (const rel of relationships) {
    fkCount.set(rel.toTableId, (fkCount.get(rel.toTableId) ?? 0) + 1);
    pkCount.set(rel.fromTableId, (pkCount.get(rel.fromTableId) ?? 0) + 1);
  }
  const maxRows = Math.max(1, ...tables.map((t) => t.rowCount));

  return tables.map((table) => {
    const numericCols = table.columns.filter((c) => c.type === 'number').length;
    const fks = fkCount.get(table.id) ?? 0;
    const pks = pkCount.get(table.id) ?? 0;
    const rowWeight = table.rowCount / maxRows;

    const factScore = fks * 2.2 + numericCols * 0.6 + rowWeight * 2;
    const dimScore = pks * 2 + (table.columns.some((c) => c.keyRole === 'primary') ? 1.5 : 0) + (1 - rowWeight) * 1.5;

    let role: TableRole = 'unknown';
    if (fks >= 2 && factScore >= dimScore) role = 'fact';
    else if (fks >= 2 && pks >= 2) role = 'bridge';
    else if (pks >= 1) role = 'dimension';
    else if (factScore > dimScore) role = 'fact';
    else role = 'dimension';

    return { ...table, role };
  });
}

// ─── Orchestrator ────────────────────────────────────────────────────

export async function analyzeDatasets(
  inputs: TableProfileInput[],
  existingRelationships: ModelRelationship[] = [],
  onProgress?: (pct: number, label: string) => void
): Promise<AnalysisResult> {
  const started = performance.now();
  const stats = new Map<string, ColumnStats>();
  const tables: ModelTable[] = [];

  for (let i = 0; i < inputs.length; i++) {
    onProgress?.(Math.round((i / Math.max(1, inputs.length)) * 55), `Profiling ${inputs[i].dataset.name}`);
    const table = await profileTable(inputs[i], i, stats);
    tables.push(table);
    await yieldToMain();
  }

  onProgress?.(60, 'Comparing column value domains');
  await yieldToMain();

  const suggestions = detectRelationships(tables, stats, existingRelationships);

  onProgress?.(90, 'Classifying tables');
  const provisional: ModelRelationship[] = suggestions.map((s) => ({
    id: s.id,
    fromTableId: s.fromTableId,
    fromColumn: s.fromColumn,
    toTableId: s.toTableId,
    toColumn: s.toColumn,
    cardinality: s.cardinality,
    crossFilterDirection: 'single',
    isActive: true,
    confidence: s.confidence,
    matchPct: s.matchPct,
    method: 'auto',
    explanation: s.explanation,
    createdAt: new Date().toISOString(),
  }));

  const withRoles = applyKeyRoles(tables, [...existingRelationships, ...provisional]);
  const classified = classifyTables(withRoles, [...existingRelationships, ...provisional]);

  onProgress?.(100, 'Analysis complete');

  return {
    tables: classified,
    stats,
    suggestions,
    durationMs: Math.round(performance.now() - started),
  };
}

/** Recompute key roles + table roles after the model changes. */
export function refreshModelSemantics(
  tables: ModelTable[],
  relationships: ModelRelationship[]
): ModelTable[] {
  return classifyTables(applyKeyRoles(tables, relationships), relationships);
}
