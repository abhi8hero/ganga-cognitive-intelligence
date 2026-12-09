import type { ModelTable } from '@/types/modeling';

export const TABLE_WIDTH = 268;
export const TABLE_HEADER_HEIGHT = 38;
export const TABLE_ROW_HEIGHT = 22;
export const TABLE_FOOTER_HEIGHT = 30;
export const TABLE_COLLAPSED_HEIGHT = TABLE_HEADER_HEIGHT + TABLE_FOOTER_HEIGHT;

export function tableHeight(table: ModelTable): number {
  if (table.collapsed) return TABLE_COLLAPSED_HEIGHT;
  return TABLE_HEADER_HEIGHT + table.columns.length * TABLE_ROW_HEIGHT + TABLE_FOOTER_HEIGHT;
}

export function tableBounds(table: ModelTable): { x: number; y: number; w: number; h: number } {
  return { x: table.x, y: table.y, w: TABLE_WIDTH, h: tableHeight(table) };
}

/** Vertical offset of a column row inside a table card, used to anchor connectors. */
export function columnOffset(table: ModelTable, columnName: string): number {
  if (table.collapsed) return TABLE_HEADER_HEIGHT / 2;
  const idx = table.columns.findIndex((c) => c.name === columnName);
  if (idx === -1) return TABLE_HEADER_HEIGHT + TABLE_ROW_HEIGHT / 2;
  return TABLE_HEADER_HEIGHT + idx * TABLE_ROW_HEIGHT + TABLE_ROW_HEIGHT / 2;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function modelBounds(tables: ModelTable[]): Bounds {
  if (tables.length === 0) return { minX: 0, minY: 0, maxX: 800, maxY: 600 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const t of tables) {
    const b = tableBounds(t);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }
  return { minX, minY, maxX, maxY };
}

/** Grid layout used when no fact table can be identified. */
export function gridLayout(tables: ModelTable[]): ModelTable[] {
  const columns = Math.max(1, Math.min(4, Math.ceil(Math.sqrt(tables.length))));
  const gapX = 96;
  const gapY = 72;
  const sorted = [...tables].sort((a, b) => b.rowCount - a.rowCount);

  const colHeights = new Array<number>(columns).fill(0);
  const positions = new Map<string, { x: number; y: number }>();

  for (const table of sorted) {
    let target = 0;
    for (let i = 1; i < columns; i++) if (colHeights[i] < colHeights[target]) target = i;
    const x = target * (TABLE_WIDTH + gapX);
    const y = colHeights[target];
    positions.set(table.id, { x, y });
    colHeights[target] = y + tableHeight(table) + gapY;
  }

  return tables.map((t) => ({ ...t, ...(positions.get(t.id) ?? { x: 0, y: 0 }) }));
}

/** Star layout: fact table in the centre, dimensions on a ring around it. */
export function starLayout(tables: ModelTable[], factTableId: string | null): ModelTable[] {
  if (!factTableId) return gridLayout(tables);
  const fact = tables.find((t) => t.id === factTableId);
  if (!fact) return gridLayout(tables);

  const others = tables.filter((t) => t.id !== factTableId);
  const radius = Math.max(420, others.length * 62);
  const centerX = 0;
  const centerY = 0;

  const positioned = new Map<string, { x: number; y: number }>();
  positioned.set(fact.id, {
    x: centerX - TABLE_WIDTH / 2,
    y: centerY - tableHeight(fact) / 2,
  });

  others.forEach((table, i) => {
    const angle = (i / Math.max(1, others.length)) * Math.PI * 2 - Math.PI / 2;
    const x = centerX + Math.cos(angle) * radius - TABLE_WIDTH / 2;
    const y = centerY + Math.sin(angle) * radius - tableHeight(table) / 2;
    positioned.set(table.id, { x, y });
  });

  return tables.map((t) => ({ ...t, ...(positioned.get(t.id) ?? { x: 0, y: 0 }) }));
}

export function autoArrange(tables: ModelTable[]): ModelTable[] {
  const fact = tables.find((t) => t.role === 'fact');
  if (fact && tables.length > 2) return starLayout(tables, fact.id);
  return gridLayout(tables);
}
