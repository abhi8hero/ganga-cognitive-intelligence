import type { ColumnStats, ModelRelationship, ModelTable } from '@/types/modeling';
import { detectRelationships, nameSimilarity } from './relationshipDetector';
import { starLayout } from './modelLayout';

export interface StarSchemaPlan {
  factTableId: string | null;
  factTableName: string;
  dimensionTableIds: string[];
  bridgeTableIds: string[];
  relationships: ModelRelationship[];
  tables: ModelTable[];
  notes: string[];
  confidence: number;
}

function scoreFactCandidate(table: ModelTable, relationships: ModelRelationship[]): number {
  const fkCount = relationships.filter((r) => r.toTableId === table.id).length;
  const pkCount = relationships.filter((r) => r.fromTableId === table.id).length;
  const numericCols = table.columns.filter((c) => c.type === 'number').length;
  const measureLike = table.columns.filter(
    (c) => c.type === 'number' && !c.isUnique && c.keyRole === 'none'
  ).length;
  return fkCount * 2.5 + numericCols * 0.8 + measureLike * 0.6 + pkCount * 0.4;
}

/**
 * Build a star schema recommendation from the profiled tables.
 * Fact selection is driven by foreign-key density and measure columns; every
 * dimension is attached through the highest-confidence detected column pair.
 */
export function generateStarSchema(
  tables: ModelTable[],
  relationships: ModelRelationship[],
  stats: Map<string, ColumnStats>
): StarSchemaPlan {
  const notes: string[] = [];
  if (tables.length === 0) {
    return {
      factTableId: null,
      factTableName: '',
      dimensionTableIds: [],
      bridgeTableIds: [],
      relationships: [],
      tables: [],
      notes: ['Add at least one dataset to the model before generating a star schema.'],
      confidence: 0,
    };
  }

  const scored = tables
    .map((t) => ({ table: t, score: scoreFactCandidate(t, relationships) }))
    .sort((a, b) => b.score - a.score);

  const fact = scored[0].table;
  const others = tables.filter((t) => t.id !== fact.id);

  notes.push(
    `"${fact.name}" was selected as the fact table: ${relationships.filter((r) => r.toTableId === fact.id).length} foreign key column(s), ${fact.columns.filter((c) => c.type === 'number').length} numeric measure column(s), ${fact.rowCount.toLocaleString()} rows.`
  );

  const candidates = detectRelationships([fact, ...others], stats, [], 25);
  const generated: ModelRelationship[] = [];
  const dimensionIds: string[] = [];
  const bridgeIds: string[] = [];

  for (const other of others) {
    const best = candidates
      .filter(
        (s) =>
          (s.fromTableId === fact.id && s.toTableId === other.id) ||
          (s.toTableId === fact.id && s.fromTableId === other.id)
      )
      .sort((a, b) => b.confidence - a.confidence)[0];

    if (best) {
      const factIsFrom = best.fromTableId === fact.id;
      const factColumn = factIsFrom ? best.fromColumn : best.toColumn;
      const otherColumn = factIsFrom ? best.toColumn : best.fromColumn;
      const otherIsUnique = other.columns.find((c) => c.name === otherColumn)?.isUnique ?? false;

      generated.push({
        id: `star-${fact.id}-${factColumn}-${other.id}-${otherColumn}`,
        fromTableId: otherIsUnique ? other.id : fact.id,
        fromColumn: otherIsUnique ? otherColumn : factColumn,
        toTableId: otherIsUnique ? fact.id : other.id,
        toColumn: otherIsUnique ? factColumn : otherColumn,
        cardinality: best.cardinality === 'N:M' ? 'N:M' : '1:N',
        crossFilterDirection: 'single',
        isActive: true,
        confidence: best.confidence,
        matchPct: best.matchPct,
        method: 'star-schema',
        explanation: `Star schema link: ${other.name}.${otherColumn} → ${fact.name}.${factColumn} (${best.matchPct.toFixed(1)}% value match).`,
        createdAt: new Date().toISOString(),
      });

      if (best.cardinality === 'N:M') {
        bridgeIds.push(other.id);
        notes.push(
          `"${other.name}" relates to the fact table many-to-many — consider a bridge table to resolve the ambiguity.`
        );
      } else {
        dimensionIds.push(other.id);
      }
    } else {
      // Fall back to a name-based match against the fact table's key columns.
      const factKey = fact.columns.find((c) => c.keyRole === 'primary') ?? fact.columns[0];
      const otherKey =
        other.columns.find((c) => c.keyRole === 'primary') ??
        other.columns
          .map((c) => ({ c, sim: nameSimilarity(c.name, factKey?.name ?? '') }))
          .sort((a, b) => b.sim - a.sim)[0]?.c;

      if (factKey && otherKey) {
        generated.push({
          id: `star-${other.id}-${otherKey.name}-${fact.id}-${factKey.name}`,
          fromTableId: other.id,
          fromColumn: otherKey.name,
          toTableId: fact.id,
          toColumn: factKey.name,
          cardinality: '1:N',
          crossFilterDirection: 'single',
          isActive: true,
          confidence: 40,
          matchPct: 0,
          method: 'star-schema',
          explanation: `Name-based link: ${other.name}.${otherKey.name} → ${fact.name}.${factKey.name}. Validate the value match before relying on it.`,
          createdAt: new Date().toISOString(),
        });
        dimensionIds.push(other.id);
        notes.push(
          `"${other.name}" was linked by column name only — no strong value overlap was measured, so review this relationship.`
        );
      } else {
        notes.push(`"${other.name}" could not be linked to the fact table and was left unconnected.`);
      }
    }
  }

  const positioned = starLayout(tables, fact.id);
  const withRoles = positioned.map((t) => ({
    ...t,
    role: t.id === fact.id ? ('fact' as const) : bridgeIds.includes(t.id) ? ('bridge' as const) : ('dimension' as const),
  }));

  const avgConfidence =
    generated.length > 0
      ? Math.round(generated.reduce((sum, r) => sum + r.confidence, 0) / generated.length)
      : 0;

  notes.push(
    `Generated ${generated.length} relationship(s): ${dimensionIds.length} dimension table(s), ${bridgeIds.length} bridge candidate(s).`
  );

  return {
    factTableId: fact.id,
    factTableName: fact.name,
    dimensionTableIds: dimensionIds,
    bridgeTableIds: bridgeIds,
    relationships: generated,
    tables: withRoles,
    notes,
    confidence: avgConfidence,
  };
}
