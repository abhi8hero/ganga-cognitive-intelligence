import type { ColumnType } from '@/types';
import type { DataModel, ModelTable } from '@/types/modeling';
import {
  TABLE_WIDTH,
  TABLE_HEADER_HEIGHT,
  TABLE_ROW_HEIGHT,
  TABLE_FOOTER_HEIGHT,
  columnOffset,
  modelBounds,
  tableHeight,
} from './modelLayout';

export const TABLE_COLORS = [
  { header: '#3b82f6', accent: '#60a5fa' },
  { header: '#8b5cf6', accent: '#a78bfa' },
  { header: '#06b6d4', accent: '#22d3ee' },
  { header: '#f59e0b', accent: '#fbbf24' },
  { header: '#10b981', accent: '#34d399' },
  { header: '#ec4899', accent: '#f472b6' },
  { header: '#6366f1', accent: '#818cf8' },
  { header: '#ef4444', accent: '#f87171' },
];

export function tableColor(index: number) {
  return TABLE_COLORS[index % TABLE_COLORS.length];
}

export function downloadText(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'model';
}

// ─── JSON ────────────────────────────────────────────────────────────

export function buildModelJson(model: DataModel): string {
  return JSON.stringify(
    {
      format: 'adcp-data-model',
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      model: {
        id: model.id,
        name: model.name,
        description: model.description,
        version: model.version,
        createdAt: model.createdAt,
        updatedAt: model.updatedAt,
        settings: model.settings,
      },
      tables: model.tables.map((t) => ({
        id: t.id,
        name: t.name,
        role: t.role,
        rowCount: t.rowCount,
        position: { x: Math.round(t.x), y: Math.round(t.y) },
        columns: t.columns.map((c) => ({
          name: c.name,
          type: c.type,
          keyRole: c.keyRole,
          nullable: c.nullable,
          isUnique: c.isUnique,
          distinctCount: c.distinctCount,
          nullCount: c.nullCount,
        })),
      })),
      relationships: model.relationships.map((r) => ({
        id: r.id,
        from: { tableId: r.fromTableId, column: r.fromColumn },
        to: { tableId: r.toTableId, column: r.toColumn },
        cardinality: r.cardinality,
        crossFilterDirection: r.crossFilterDirection,
        isActive: r.isActive,
        confidence: r.confidence,
        matchPct: Number(r.matchPct.toFixed(2)),
        method: r.method,
        explanation: r.explanation,
      })),
    },
    null,
    2
  );
}

// ─── SQL ─────────────────────────────────────────────────────────────

function sqlType(type: ColumnType): string {
  switch (type) {
    case 'number':
      return 'DOUBLE PRECISION';
    case 'date':
      return 'TIMESTAMP';
    case 'boolean':
      return 'BOOLEAN';
    case 'string':
      return 'VARCHAR(255)';
    default:
      return 'TEXT';
  }
}

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

export function buildModelSql(model: DataModel): string {
  const lines: string[] = [];
  lines.push('-- ADCP Data Model — generated SQL schema');
  lines.push(`-- Model: ${model.name}`);
  lines.push(`-- Generated: ${new Date().toISOString()}`);
  lines.push('');

  for (const table of model.tables) {
    lines.push(`-- ${table.name} (${table.rowCount.toLocaleString()} rows, ${table.role})`);
    lines.push(`CREATE TABLE IF NOT EXISTS ${quoteIdent(table.name)} (`);
    const defs: string[] = [];
    for (const col of table.columns) {
      const parts = [`  ${quoteIdent(col.name)} ${sqlType(col.type)}`];
      if (!col.nullable) parts.push('NOT NULL');
      defs.push(parts.join(' '));
    }
    const pk = table.columns.filter((c) => c.keyRole === 'primary');
    if (pk.length > 0) {
      defs.push(`  PRIMARY KEY (${pk.map((c) => quoteIdent(c.name)).join(', ')})`);
    }
    lines.push(defs.join(',\n'));
    lines.push(');');
    lines.push('');
  }

  if (model.relationships.length > 0) {
    lines.push('-- Relationships');
    for (const rel of model.relationships) {
      const fromTable = model.tables.find((t) => t.id === rel.fromTableId);
      const toTable = model.tables.find((t) => t.id === rel.toTableId);
      if (!fromTable || !toTable) continue;
      const constraint = `fk_${safeName(toTable.name)}_${safeName(rel.toColumn)}_${safeName(fromTable.name)}`;
      lines.push(
        `ALTER TABLE ${quoteIdent(toTable.name)} ADD CONSTRAINT ${quoteIdent(constraint)} FOREIGN KEY (${quoteIdent(rel.toColumn)}) REFERENCES ${quoteIdent(fromTable.name)} (${quoteIdent(rel.fromColumn)})${rel.isActive ? '' : ' DEFERRABLE INITIALLY DEFERRED'};`
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}

// ─── CSV ─────────────────────────────────────────────────────────────

function csvCell(value: string | number | boolean): string {
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildRelationshipCsv(model: DataModel): string {
  const header = [
    'Source Table',
    'Source Column',
    'Target Table',
    'Target Column',
    'Cardinality',
    'Cross Filter Direction',
    'Active',
    'Confidence %',
    'Value Match %',
    'Detection Method',
    'Explanation',
  ];
  const rows = model.relationships.map((rel) => {
    const from = model.tables.find((t) => t.id === rel.fromTableId)?.name ?? rel.fromTableId;
    const to = model.tables.find((t) => t.id === rel.toTableId)?.name ?? rel.toTableId;
    return [
      from,
      rel.fromColumn,
      to,
      rel.toColumn,
      rel.cardinality,
      rel.crossFilterDirection,
      rel.isActive ? 'yes' : 'no',
      rel.confidence,
      rel.matchPct.toFixed(2),
      rel.method,
      rel.explanation,
    ].map(csvCell);
  });
  return [header.map(csvCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
}

// ─── SVG ─────────────────────────────────────────────────────────────

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function keyGlyph(table: ModelTable, columnName: string): string {
  const col = table.columns.find((c) => c.name === columnName);
  if (!col) return '';
  if (col.keyRole === 'primary') return 'PK';
  if (col.keyRole === 'foreign') return 'FK';
  if (col.isUnique) return 'UQ';
  return '';
}

export function buildModelSvg(model: DataModel, dark = true): string {
  const bounds = modelBounds(model.tables);
  const pad = 80;
  const width = Math.max(640, bounds.maxX - bounds.minX + pad * 2);
  const height = Math.max(480, bounds.maxY - bounds.minY + pad * 2);
  const offsetX = -bounds.minX + pad;
  const offsetY = -bounds.minY + pad;

  const bg = dark ? '#0b1220' : '#f8fafc';
  const cardBg = dark ? '#111c2e' : '#ffffff';
  const cardBorder = dark ? '#24344d' : '#d8e0ea';
  const textPrimary = dark ? '#e6edf7' : '#0f172a';
  const textMuted = dark ? '#8ba0bd' : '#64748b';
  const lineColor = dark ? '#4b6b96' : '#94a3b8';

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Inter, Segoe UI, sans-serif">`
  );
  parts.push(`<rect width="${width}" height="${height}" fill="${bg}"/>`);

  // Grid
  parts.push('<g stroke="' + (dark ? '#16233a' : '#e8eef6') + '" stroke-width="1">');
  for (let x = 0; x < width; x += 40) parts.push(`<line x1="${x}" y1="0" x2="${x}" y2="${height}"/>`);
  for (let y = 0; y < height; y += 40) parts.push(`<line x1="0" y1="${y}" x2="${width}" y2="${y}"/>`);
  parts.push('</g>');

  // Relationships
  for (const rel of model.relationships) {
    const fromTable = model.tables.find((t) => t.id === rel.fromTableId);
    const toTable = model.tables.find((t) => t.id === rel.toTableId);
    if (!fromTable || !toTable) continue;
    const x1 = fromTable.x + offsetX + TABLE_WIDTH;
    const y1 = fromTable.y + offsetY + columnOffset(fromTable, rel.fromColumn);
    const x2 = toTable.x + offsetX;
    const y2 = toTable.y + offsetY + columnOffset(toTable, rel.toColumn);
    const midX = (x1 + x2) / 2;
    const color = rel.isActive ? lineColor : dark ? '#3d4d63' : '#cbd5e1';
    parts.push(
      `<path d="M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}" fill="none" stroke="${color}" stroke-width="2" ${rel.isActive ? '' : 'stroke-dasharray="6 4"'}/>`
    );
    parts.push(
      `<text x="${midX}" y="${(y1 + y2) / 2 - 6}" fill="${textMuted}" font-size="10" text-anchor="middle">${escapeXml(rel.cardinality)}</text>`
    );
  }

  // Tables
  for (const table of model.tables) {
    const x = table.x + offsetX;
    const y = table.y + offsetY;
    const h = tableHeight(table);
    const color = tableColor(table.colorIndex);
    parts.push(`<g>`);
    parts.push(
      `<rect x="${x}" y="${y}" width="${TABLE_WIDTH}" height="${h}" rx="8" fill="${cardBg}" stroke="${cardBorder}" stroke-width="1.5"/>`
    );
    parts.push(
      `<path d="M ${x} ${y + 8} a 8 8 0 0 1 8 -8 h ${TABLE_WIDTH - 16} a 8 8 0 0 1 8 8 v ${TABLE_HEADER_HEIGHT - 8} h -${TABLE_WIDTH} z" fill="${color.header}"/>`
    );
    parts.push(
      `<text x="${x + 12}" y="${y + 24}" fill="#ffffff" font-size="12" font-weight="600">${escapeXml(table.name)}</text>`
    );
    parts.push(
      `<text x="${x + TABLE_WIDTH - 12}" y="${y + 24}" fill="#ffffff" font-size="9" text-anchor="end" opacity="0.85">${table.rowCount.toLocaleString()} rows</text>`
    );

    if (!table.collapsed) {
      table.columns.forEach((col, i) => {
        const rowY = y + TABLE_HEADER_HEIGHT + i * TABLE_ROW_HEIGHT;
        const glyph = keyGlyph(table, col.name);
        parts.push(
          `<text x="${x + 12}" y="${rowY + 15}" fill="${textPrimary}" font-size="10">${escapeXml(col.name)}</text>`
        );
        parts.push(
          `<text x="${x + TABLE_WIDTH - 12}" y="${rowY + 15}" fill="${textMuted}" font-size="9" text-anchor="end">${escapeXml(col.type)}${glyph ? ` · ${glyph}` : ''}</text>`
        );
        if (i < table.columns.length - 1) {
          parts.push(
            `<line x1="${x + 8}" y1="${rowY + TABLE_ROW_HEIGHT}" x2="${x + TABLE_WIDTH - 8}" y2="${rowY + TABLE_ROW_HEIGHT}" stroke="${cardBorder}" stroke-width="0.5"/>`
          );
        }
      });
    }

    parts.push(
      `<text x="${x + 12}" y="${y + h - 10}" fill="${textMuted}" font-size="9">${escapeXml(table.role.toUpperCase())} · ${table.columns.length} columns</text>`
    );
    parts.push('</g>');
  }

  parts.push('</svg>');
  return parts.join('\n');
}

export async function exportModelPng(model: DataModel, dark = true): Promise<void> {
  const svg = buildModelSvg(model, dark);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Unable to rasterise the model diagram'));
      img.src = url;
    });
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, img.width * scale);
    canvas.height = Math.max(1, img.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is not available in this browser');
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);
    const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!pngBlob) throw new Error('Unable to encode the PNG');
    const pngUrl = URL.createObjectURL(pngBlob);
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = `${safeName(model.name)}-model.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(pngUrl), 1000);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function exportModelFile(model: DataModel, format: 'json' | 'sql' | 'csv' | 'svg'): void {
  const base = safeName(model.name);
  if (format === 'json') {
    downloadText(buildModelJson(model), `${base}-model.json`, 'application/json');
  } else if (format === 'sql') {
    downloadText(buildModelSql(model), `${base}-schema.sql`, 'application/sql');
  } else if (format === 'csv') {
    downloadText(buildRelationshipCsv(model), `${base}-relationships.csv`, 'text/csv');
  } else {
    downloadText(buildModelSvg(model), `${base}-model.svg`, 'image/svg+xml');
  }
}
