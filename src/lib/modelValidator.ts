import type { ColumnStats, ModelRelationship, ModelTable, ValidationIssue } from '@/types/modeling';
import { getStats, typeCompatibility } from './relationshipDetector';

/**
 * Deterministic model validation. Every rule is derived from measured column
 * statistics, never from heuristics that could silently invent problems.
 */

let issueSeq = 0;
function issue(partial: Omit<ValidationIssue, 'id'>): ValidationIssue {
  issueSeq += 1;
  return { id: `issue-${issueSeq}`, ...partial };
}

function findTable(tables: ModelTable[], id: string): ModelTable | undefined {
  return tables.find((t) => t.id === id);
}

function findColumn(table: ModelTable | undefined, name: string) {
  return table?.columns.find((c) => c.name === name);
}

/** Detect directed cycles in the relationship graph. */
function findCycles(tables: ModelTable[], relationships: ModelRelationship[]): string[][] {
  const adjacency = new Map<string, string[]>();
  for (const t of tables) adjacency.set(t.id, []);
  for (const rel of relationships) {
    if (rel.fromTableId === rel.toTableId) continue;
    adjacency.get(rel.fromTableId)?.push(rel.toTableId);
  }

  const state = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  const cycles: string[][] = [];
  const seen = new Set<string>();

  const visit = (node: string) => {
    state.set(node, 1);
    stack.push(node);
    for (const next of adjacency.get(node) ?? []) {
      const s = state.get(next) ?? 0;
      if (s === 0) visit(next);
      else if (s === 1) {
        const idx = stack.indexOf(next);
        if (idx !== -1) {
          const cycle = stack.slice(idx);
          const signature = [...cycle].sort().join('|');
          if (!seen.has(signature)) {
            seen.add(signature);
            cycles.push(cycle);
          }
        }
      }
    }
    stack.pop();
    state.set(node, 2);
  };

  for (const t of tables) if ((state.get(t.id) ?? 0) === 0) visit(t.id);
  return cycles;
}

export function validateModel(
  tables: ModelTable[],
  relationships: ModelRelationship[],
  stats?: Map<string, ColumnStats>
): ValidationIssue[] {
  issueSeq = 0;
  const issues: ValidationIssue[] = [];

  // ── Key integrity ──────────────────────────────────────────────────
  for (const table of tables) {
    const pkColumns = table.columns.filter((c) => c.keyRole === 'primary');
    if (pkColumns.length === 0) {
      issues.push(
        issue({
          code: 'NO_PRIMARY_KEY',
          severity: 'warning',
          title: `No primary key in "${table.name}"`,
          description: `"${table.name}" has no column classified as a primary key, so relationships pointing at it cannot be validated for uniqueness.`,
          recommendation: 'Mark a unique, non-null column as the primary key, or create a surrogate key column.',
          tableId: table.id,
        })
      );
    }

    for (const col of table.columns) {
      if (col.keyRole === 'primary') {
        if (col.nullCount > 0) {
          issues.push(
            issue({
              code: 'NULL_PRIMARY_KEY',
              severity: 'error',
              title: `Null values in primary key "${table.name}.${col.name}"`,
              description: `${col.nullCount.toLocaleString()} row(s) have no value in the primary key column.`,
              recommendation: 'Fill or remove the null key rows before using this table in a model.',
              tableId: table.id,
              column: col.name,
            })
          );
        }
        if (!col.isUnique && col.distinctCount > 0) {
          issues.push(
            issue({
              code: 'DUPLICATE_PRIMARY_KEY',
              severity: 'error',
              title: `Duplicate values in primary key "${table.name}.${col.name}"`,
              description: `Only ${col.distinctCount.toLocaleString()} distinct values exist for ${(col.rowCount - col.nullCount).toLocaleString()} non-null rows.`,
              recommendation: 'Deduplicate the key column or choose a column with a unique value per row.',
              tableId: table.id,
              column: col.name,
            })
          );
        }
      }
    }
  }

  // ── Relationship integrity ─────────────────────────────────────────
  const seenPairs = new Map<string, ModelRelationship>();
  const tablePairCount = new Map<string, number>();

  for (const rel of relationships) {
    const fromTable = findTable(tables, rel.fromTableId);
    const toTable = findTable(tables, rel.toTableId);
    const fromCol = findColumn(fromTable, rel.fromColumn);
    const toCol = findColumn(toTable, rel.toColumn);

    if (!fromTable || !toTable || !fromCol || !toCol) {
      issues.push(
        issue({
          code: 'BROKEN_RELATIONSHIP',
          severity: 'error',
          title: 'Relationship references a missing table or column',
          description: `Relationship ${rel.fromColumn} → ${rel.toColumn} points at a table or column that no longer exists in the model.`,
          recommendation: 'Delete the relationship and recreate it against existing columns.',
          relationshipId: rel.id,
        })
      );
      continue;
    }

    const pairKey = `${rel.fromTableId}::${rel.fromColumn}->${rel.toTableId}::${rel.toColumn}`;
    const reverseKey = `${rel.toTableId}::${rel.toColumn}->${rel.fromTableId}::${rel.fromColumn}`;
    if (seenPairs.has(pairKey) || seenPairs.has(reverseKey)) {
      issues.push(
        issue({
          code: 'DUPLICATE_RELATIONSHIP',
          severity: 'error',
          title: `Duplicate relationship ${fromTable.name}.${rel.fromColumn} → ${toTable.name}.${rel.toColumn}`,
          description: 'The same column pair is connected more than once, which double-counts filters.',
          recommendation: 'Delete the redundant relationship.',
          relationshipId: rel.id,
        })
      );
    } else {
      seenPairs.set(pairKey, rel);
    }

    const tablePairKey = [rel.fromTableId, rel.toTableId].sort().join('|');
    tablePairCount.set(tablePairKey, (tablePairCount.get(tablePairKey) ?? 0) + 1);

    const compat = typeCompatibility(fromCol.type, toCol.type);
    if (compat < 0.5) {
      issues.push(
        issue({
          code: 'INCOMPATIBLE_TYPES',
          severity: 'warning',
          title: `Incompatible types: ${fromTable.name}.${rel.fromColumn} (${fromCol.type}) → ${toTable.name}.${rel.toColumn} (${toCol.type})`,
          description: 'The two columns hold different kinds of values, so matching rows may be missed.',
          recommendation: 'Convert both columns to the same data type before relating them.',
          relationshipId: rel.id,
        })
      );
    }

    // Cardinality consistency against measured uniqueness.
    const declared = rel.cardinality;
    const fromUnique = fromCol.isUnique;
    const toUnique = toCol.isUnique;
    const expected = fromUnique && toUnique ? '1:1' : fromUnique ? '1:N' : toUnique ? 'N:1' : 'N:M';
    if (declared !== expected) {
      issues.push(
        issue({
          code: 'CARDINALITY_MISMATCH',
          severity: 'warning',
          title: `Cardinality mismatch on ${fromTable.name}.${rel.fromColumn} → ${toTable.name}.${rel.toColumn}`,
          description: `Declared ${declared} but the data shows ${expected} (source unique: ${fromUnique ? 'yes' : 'no'}, target unique: ${toUnique ? 'yes' : 'no'}).`,
          recommendation: `Change the cardinality to ${expected} or fix the duplicate values in the key column.`,
          relationshipId: rel.id,
        })
      );
    }

    // Orphan / missing reference detection using measured value domains.
    if (stats) {
      const fromStats = getStats(stats, rel.fromTableId, rel.fromColumn);
      const toStats = getStats(stats, rel.toTableId, rel.toColumn);
      if (fromStats && toStats && toStats.values.size > 0) {
        let missing = 0;
        for (const v of toStats.values) if (!fromStats.values.has(v)) missing++;
        const missingPct = (missing / toStats.values.size) * 100;
        if (missingPct > 0.5) {
          issues.push(
            issue({
              code: 'ORPHAN_RECORDS',
              severity: missingPct > 10 ? 'error' : 'warning',
              title: `Orphan records in "${toTable.name}.${rel.toColumn}"`,
              description: `${missingPct.toFixed(1)}% of values in "${toTable.name}.${rel.toColumn}" have no matching row in "${fromTable.name}.${rel.fromColumn}".`,
              recommendation: 'Clean the unmatched key values, or add the missing dimension rows.',
              relationshipId: rel.id,
            })
          );
        }
      }
    }

    if (rel.fromTableId === rel.toTableId) {
      issues.push(
        issue({
          code: 'SELF_REFERENCE',
          severity: 'info',
          title: `Self-referencing relationship in "${fromTable.name}"`,
          description: `${rel.fromColumn} → ${rel.toColumn} links the table to itself (hierarchy).`,
          recommendation: 'Keep it if the table models a hierarchy; otherwise remove it.',
          relationshipId: rel.id,
        })
      );
    }

    if (!rel.isActive) {
      issues.push(
        issue({
          code: 'INACTIVE_RELATIONSHIP',
          severity: 'info',
          title: `Inactive relationship ${fromTable.name}.${rel.fromColumn} → ${toTable.name}.${rel.toColumn}`,
          description: 'Inactive relationships do not propagate filters in the model.',
          recommendation: 'Activate it if it should participate in filtering.',
          relationshipId: rel.id,
        })
      );
    }

    if (rel.cardinality === 'N:M') {
      const hasBridge = tables.some(
        (t) =>
          t.role === 'bridge' &&
          relationships.some((r) => r.fromTableId === t.id || r.toTableId === t.id)
      );
      if (!hasBridge) {
        issues.push(
          issue({
            code: 'MANY_TO_MANY',
            severity: 'warning',
            title: `Many-to-many relationship ${fromTable.name}.${rel.fromColumn} → ${toTable.name}.${rel.toColumn}`,
            description: 'Many-to-many relationships produce ambiguous filter propagation and duplicated aggregates.',
            recommendation: 'Insert a bridge table that holds one row per key pair, then relate both tables to it.',
            relationshipId: rel.id,
          })
        );
      }
    }
  }

  // ── Ambiguous paths ────────────────────────────────────────────────
  for (const [pairKey, count] of tablePairCount) {
    if (count > 1) {
      const [a, b] = pairKey.split('|');
      const nameA = findTable(tables, a)?.name ?? a;
      const nameB = findTable(tables, b)?.name ?? b;
      issues.push(
        issue({
          code: 'AMBIGUOUS_PATH',
          severity: 'warning',
          title: `Multiple relationships between "${nameA}" and "${nameB}"`,
          description: `${count} relationships connect the same two tables, creating ambiguous filter paths.`,
          recommendation: 'Keep one relationship active and deactivate the others, or use role-playing dimensions.',
        })
      );
    }
  }

  // ── Circular relationships ─────────────────────────────────────────
  const cycles = findCycles(tables, relationships);
  for (const cycle of cycles) {
    const names = cycle.map((id) => findTable(tables, id)?.name ?? id);
    issues.push(
      issue({
        code: 'CIRCULAR_RELATIONSHIP',
        severity: 'warning',
        title: `Circular relationship path: ${names.join(' → ')} → ${names[0]}`,
        description: 'A closed loop of relationships can make filter propagation ambiguous and produce inconsistent totals.',
        recommendation: 'Deactivate one relationship in the loop or restructure the model into a star schema.',
      })
    );
  }

  // ── Isolated tables ────────────────────────────────────────────────
  const connected = new Set<string>();
  for (const rel of relationships) {
    connected.add(rel.fromTableId);
    connected.add(rel.toTableId);
  }
  for (const table of tables) {
    if (!connected.has(table.id)) {
      issues.push(
        issue({
          code: 'ISOLATED_TABLE',
          severity: 'info',
          title: `"${table.name}" is not connected`,
          description: 'The table has no relationships, so it cannot be filtered by other tables in the model.',
          recommendation: 'Relate it to a related table, or remove it from the model if it is not needed.',
          tableId: table.id,
        })
      );
    }
  }

  const order: Record<ValidationIssue['severity'], number> = { error: 0, warning: 1, info: 2 };
  return issues.sort((a, b) => order[a.severity] - order[b.severity]);
}

export function summarizeIssues(issues: ValidationIssue[]): {
  errors: number;
  warnings: number;
  infos: number;
} {
  return {
    errors: issues.filter((i) => i.severity === 'error').length,
    warnings: issues.filter((i) => i.severity === 'warning').length,
    infos: issues.filter((i) => i.severity === 'info').length,
  };
}
