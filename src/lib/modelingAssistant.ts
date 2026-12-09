import type {
  AssistantInsight,
  ColumnStats,
  ModelRelationship,
  ModelTable,
  RelationshipSuggestion,
  ValidationIssue,
} from '@/types/modeling';
import { nameSimilarity } from './relationshipDetector';

export type AssistantRequest =
  | 'analyze'
  | 'connect'
  | 'explain'
  | 'missing'
  | 'fact-dim'
  | 'star'
  | 'bridge'
  | 'problems'
  | 'optimize';

export interface AssistantContext {
  tables: ModelTable[];
  relationships: ModelRelationship[];
  suggestions: RelationshipSuggestion[];
  issues: ValidationIssue[];
  stats: Map<string, ColumnStats>;
}

let seq = 0;
function insight(partial: Omit<AssistantInsight, 'id'>): AssistantInsight {
  seq += 1;
  return { id: `insight-${seq}`, ...partial };
}

function tableName(tables: ModelTable[], id: string): string {
  return tables.find((t) => t.id === id)?.name ?? id;
}

/**
 * Schema-aware modeling assistant. It reasons over the profiled statistics and the
 * current model graph to produce concrete, actionable guidance. Relationship
 * validation itself stays deterministic (see modelValidator).
 */
export function runAssistant(request: AssistantRequest, ctx: AssistantContext): AssistantInsight[] {
  seq = 0;
  const { tables, relationships, suggestions, issues, stats } = ctx;
  const out: AssistantInsight[] = [];

  if (tables.length === 0) {
    return [
      insight({
        category: 'analysis',
        title: 'No tables in the model yet',
        detail: 'Add datasets from the left sidebar to start modeling. The assistant analyses column profiles and value overlap once tables are present.',
        severity: 'info',
      }),
    ];
  }

  const totalRows = tables.reduce((s, t) => s + t.rowCount, 0);
  const totalColumns = tables.reduce((s, t) => s + t.columns.length, 0);
  const connected = new Set<string>();
  for (const r of relationships) {
    connected.add(r.fromTableId);
    connected.add(r.toTableId);
  }

  switch (request) {
    case 'analyze': {
      out.push(
        insight({
          category: 'analysis',
          title: `Model contains ${tables.length} table(s), ${totalColumns} column(s), ${totalRows.toLocaleString()} rows`,
          detail: tables
            .map(
              (t) =>
                `• ${t.name} — ${t.rowCount.toLocaleString()} rows, ${t.columns.length} columns, ${t.columns.filter((c) => c.keyRole === 'primary').length} PK, ${t.columns.filter((c) => c.keyRole === 'foreign').length} FK`
            )
            .join('\n'),
          severity: 'info',
        })
      );

      const keyless = tables.filter((t) => !t.columns.some((c) => c.keyRole === 'primary'));
      if (keyless.length > 0) {
        out.push(
          insight({
            category: 'problem',
            title: `${keyless.length} table(s) have no primary key`,
            detail: keyless.map((t) => `• ${t.name}`).join('\n') + '\nWithout a unique key these tables cannot be reliably related.',
            severity: 'warning',
          })
        );
      }

      const unconnected = tables.filter((t) => !connected.has(t.id));
      if (unconnected.length > 0) {
        out.push(
          insight({
            category: 'problem',
            title: `${unconnected.length} table(s) are isolated`,
            detail: unconnected.map((t) => `• ${t.name}`).join('\n') + '\nIsolated tables cannot participate in cross-filtering.',
            severity: 'warning',
          })
        );
      }

      if (suggestions.length > 0) {
        out.push(
          insight({
            category: 'relationship',
            title: `${suggestions.length} relationship candidate(s) detected`,
            detail: suggestions
              .slice(0, 6)
              .map(
                (s) =>
                  `• ${s.fromTableName}.${s.fromColumn} → ${s.toTableName}.${s.toColumn} — ${s.confidence}% confidence, ${s.matchPct.toFixed(1)}% value match`
              )
              .join('\n'),
            severity: 'info',
            actionLabel: 'Accept all high-confidence',
            actionType: 'accept-all',
          })
        );
      }
      break;
    }

    case 'connect': {
      const high = suggestions.filter((s) => s.confidence >= 80);
      const medium = suggestions.filter((s) => s.confidence >= 60 && s.confidence < 80);
      out.push(
        insight({
          category: 'relationship',
          title: `${high.length} high-confidence relationship(s) ready to create`,
          detail:
            high.length > 0
              ? high
                  .map(
                    (s) =>
                      `• ${s.fromTableName}.${s.fromColumn} → ${s.toTableName}.${s.toColumn} (${s.confidence}%)`
                  )
                  .join('\n')
              : 'No relationship reached the 80% confidence bar. Review the medium-confidence candidates manually.',
          severity: high.length > 0 ? 'info' : 'warning',
          actionLabel: high.length > 0 ? 'Create these relationships' : undefined,
          actionType: high.length > 0 ? 'accept-all' : 'none',
        })
      );
      if (medium.length > 0) {
        out.push(
          insight({
            category: 'relationship',
            title: `${medium.length} medium-confidence candidate(s) need review`,
            detail: medium
              .map(
                (s) =>
                  `• ${s.fromTableName}.${s.fromColumn} → ${s.toTableName}.${s.toColumn} (${s.confidence}%, ${s.matchPct.toFixed(1)}% match)`
              )
              .join('\n'),
            severity: 'warning',
          })
        );
      }
      break;
    }

    case 'explain': {
      if (relationships.length === 0) {
        out.push(
          insight({
            category: 'relationship',
            title: 'No relationships to explain',
            detail: 'Run Auto Detect Relationships to discover candidate links between your tables.',
            severity: 'info',
            actionLabel: 'Detect relationships',
            actionType: 'detect',
          })
        );
        break;
      }
      for (const rel of relationships) {
        const from = tableName(tables, rel.fromTableId);
        const to = tableName(tables, rel.toTableId);
        out.push(
          insight({
            category: 'relationship',
            title: `${from}.${rel.fromColumn} → ${to}.${rel.toColumn} (${rel.cardinality})`,
            detail: `${rel.explanation}\nConfidence ${rel.confidence}% · value match ${rel.matchPct.toFixed(1)}% · cross-filter ${rel.crossFilterDirection === 'both' ? 'both directions' : 'single direction'} · ${rel.isActive ? 'active' : 'inactive'}.`,
            severity: rel.isActive ? 'info' : 'warning',
          })
        );
      }
      break;
    }

    case 'missing': {
      const existing = new Set(
        relationships.map((r) => `${r.fromTableId}::${r.fromColumn}->${r.toTableId}::${r.toColumn}`)
      );
      const missing = suggestions.filter(
        (s) => !existing.has(`${s.fromTableId}::${s.fromColumn}->${s.toTableId}::${s.toColumn}`)
      );
      if (missing.length === 0) {
        out.push(
          insight({
            category: 'relationship',
            title: 'No missing relationships detected',
            detail: 'Every column pair with a strong value overlap is already connected in the model.',
            severity: 'info',
          })
        );
      } else {
        out.push(
          insight({
            category: 'relationship',
            title: `${missing.length} relationship(s) are missing from the model`,
            detail: missing
              .slice(0, 8)
              .map(
                (s) =>
                  `• ${s.fromTableName}.${s.fromColumn} → ${s.toTableName}.${s.toColumn} — ${s.matchPct.toFixed(1)}% of values match`
              )
              .join('\n'),
            severity: 'warning',
            actionLabel: 'Add missing relationships',
            actionType: 'accept-all',
          })
        );
      }
      break;
    }

    case 'fact-dim': {
      const facts = tables.filter((t) => t.role === 'fact');
      const dims = tables.filter((t) => t.role === 'dimension');
      const bridges = tables.filter((t) => t.role === 'bridge');
      out.push(
        insight({
          category: 'schema',
          title: `Detected ${facts.length} fact, ${dims.length} dimension, ${bridges.length} bridge table(s)`,
          detail: [
            facts.length ? `Fact: ${facts.map((t) => t.name).join(', ')}` : 'Fact: none detected',
            dims.length ? `Dimension: ${dims.map((t) => t.name).join(', ')}` : 'Dimension: none detected',
            bridges.length ? `Bridge: ${bridges.map((t) => t.name).join(', ')}` : 'Bridge: none detected',
          ].join('\n'),
          severity: 'info',
        })
      );
      for (const f of facts) {
        const measures = f.columns.filter((c) => c.type === 'number' && c.keyRole === 'none');
        out.push(
          insight({
            category: 'schema',
            title: `"${f.name}" behaves as a fact table`,
            detail: `${f.rowCount.toLocaleString()} rows, ${f.columns.filter((c) => c.keyRole === 'foreign').length} foreign key(s), ${measures.length} numeric measure(s)${measures.length ? `: ${measures.slice(0, 5).map((c) => c.name).join(', ')}` : ''}.`,
            severity: 'info',
          })
        );
      }
      break;
    }

    case 'star': {
      const fact = tables.find((t) => t.role === 'fact') ?? tables[0];
      const dims = tables.filter((t) => t.id !== fact.id);
      out.push(
        insight({
          category: 'schema',
          title: `Recommended star schema: "${fact.name}" at the centre`,
          detail: `Fact table: ${fact.name}\nDimensions: ${dims.map((t) => t.name).join(', ') || 'none'}\nEach dimension should join to the fact table on a single unique key column.`,
          severity: 'info',
          actionLabel: 'Generate star schema',
          actionType: 'generate-star',
        })
      );
      break;
    }

    case 'bridge': {
      const manyToMany = relationships.filter((r) => r.cardinality === 'N:M');
      if (manyToMany.length === 0) {
        out.push(
          insight({
            category: 'schema',
            title: 'No bridge tables required',
            detail: 'Every relationship in the model resolves to a one-to-many or one-to-one cardinality.',
            severity: 'info',
          })
        );
      } else {
        for (const rel of manyToMany) {
          const from = tableName(tables, rel.fromTableId);
          const to = tableName(tables, rel.toTableId);
          out.push(
            insight({
              category: 'schema',
              title: `Bridge table needed between "${from}" and "${to}"`,
              detail: `The relationship ${from}.${rel.fromColumn} → ${to}.${rel.toColumn} is many-to-many. Create a bridge table with one row per key pair (${rel.fromColumn}, ${rel.toColumn}) and relate both tables to it.`,
              severity: 'warning',
            })
          );
        }
      }
      break;
    }

    case 'problems': {
      if (issues.length === 0) {
        out.push(
          insight({
            category: 'problem',
            title: 'No modeling problems found',
            detail: 'Keys are unique, relationships are consistent and there are no ambiguous or circular paths.',
            severity: 'info',
          })
        );
      } else {
        for (const i of issues.slice(0, 12)) {
          out.push(
            insight({
              category: 'problem',
              title: i.title,
              detail: `${i.description}\nFix: ${i.recommendation}`,
              severity: i.severity,
            })
          );
        }
      }
      break;
    }

    case 'optimize': {
      const fact = tables.find((t) => t.role === 'fact');
      const recommendations: string[] = [];
      if (fact) {
        recommendations.push(`Keep "${fact.name}" as the single fact table and move descriptive attributes into dimensions.`);
      }
      const wideDims = tables.filter((t) => t.role === 'dimension' && t.columns.length > 12);
      for (const d of wideDims) {
        recommendations.push(`"${d.name}" has ${d.columns.length} columns — split rarely used attributes into a secondary dimension.`);
      }
      const inactive = relationships.filter((r) => !r.isActive);
      if (inactive.length > 0) {
        recommendations.push(`${inactive.length} inactive relationship(s) exist — remove them if they are no longer needed.`);
      }
      const nm = relationships.filter((r) => r.cardinality === 'N:M');
      if (nm.length > 0) {
        recommendations.push(`Resolve ${nm.length} many-to-many relationship(s) with bridge tables to avoid double counting.`);
      }
      const noPk = tables.filter((t) => !t.columns.some((c) => c.keyRole === 'primary'));
      if (noPk.length > 0) {
        recommendations.push(`Add surrogate keys to: ${noPk.map((t) => t.name).join(', ')}.`);
      }
      if (recommendations.length === 0) {
        recommendations.push('The model already follows star-schema best practice. No structural changes recommended.');
      }
      out.push(
        insight({
          category: 'recommendation',
          title: 'Optimised model recommendations',
          detail: recommendations.map((r) => `• ${r}`).join('\n'),
          severity: 'info',
        })
      );
      break;
    }
  }

  return out;
}

/** Suggest a column pair for a table that has no detected relationship yet. */
export function suggestColumnPair(
  source: ModelTable,
  target: ModelTable
): { sourceColumn: string; targetColumn: string } | null {
  let best: { sourceColumn: string; targetColumn: string; score: number } | null = null;
  for (const sc of source.columns) {
    for (const tc of target.columns) {
      const sim = nameSimilarity(sc.name, tc.name);
      const keyBonus = (sc.isUnique ? 0.3 : 0) + (tc.isUnique ? 0.3 : 0);
      const score = sim + keyBonus;
      if (!best || score > best.score) {
        best = { sourceColumn: sc.name, targetColumn: tc.name, score };
      }
    }
  }
  if (!best) return null;
  return { sourceColumn: best.sourceColumn, targetColumn: best.targetColumn };
}
