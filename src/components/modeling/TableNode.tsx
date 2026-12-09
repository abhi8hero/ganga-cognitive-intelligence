import React from 'react';
import { ChevronDown, ChevronRight, KeyRound, Link2, Fingerprint, X, Table2, Layers } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ModelTable } from '@/types/modeling';
import { TABLE_WIDTH, TABLE_HEADER_HEIGHT, TABLE_ROW_HEIGHT, tableHeight } from '@/lib/modelLayout';
import { tableColor } from '@/lib/modelExport';

interface TableNodeProps {
  table: ModelTable;
  selected: boolean;
  selectedColumn: string | null;
  connectedColumns: Set<string>;
  onHeaderPointerDown: (e: React.PointerEvent, tableId: string) => void;
  onSelectTable: (tableId: string) => void;
  onSelectColumn: (tableId: string, column: string) => void;
  onStartConnect: (e: React.PointerEvent, tableId: string, column: string) => void;
  onToggleCollapse: (tableId: string) => void;
  onContextMenu: (e: React.MouseEvent, tableId: string, column?: string) => void;
  onRemoveTable: (tableId: string) => void;
}

function KeyGlyph({ role, isUnique }: { role: string; isUnique: boolean }) {
  if (role === 'primary') return <KeyRound className="w-3 h-3 text-warning shrink-0" aria-label="Primary key" />;
  if (role === 'foreign') return <Link2 className="w-3 h-3 text-primary shrink-0" aria-label="Foreign key" />;
  if (isUnique) return <Fingerprint className="w-3 h-3 text-success shrink-0" aria-label="Unique column" />;
  return <span className="w-3 h-3 shrink-0 flex items-center justify-center">
    <span className="w-1 h-1 rounded-full bg-muted-foreground/40" />
  </span>;
}

const ROLE_STYLE: Record<string, string> = {
  fact: 'bg-primary/15 text-primary border-primary/30',
  dimension: 'bg-success/15 text-success border-success/30',
  bridge: 'bg-warning/15 text-warning border-warning/30',
  unknown: 'bg-muted text-muted-foreground border-border',
};

export default function TableNode({
  table,
  selected,
  selectedColumn,
  connectedColumns,
  onHeaderPointerDown,
  onSelectTable,
  onSelectColumn,
  onStartConnect,
  onToggleCollapse,
  onContextMenu,
  onRemoveTable,
}: TableNodeProps) {
  const color = tableColor(table.colorIndex);
  const height = tableHeight(table);

  return (
    <div
      className={cn(
        'absolute rounded-lg border bg-card shadow-lg transition-shadow select-none',
        selected ? 'border-primary ring-2 ring-primary/40 shadow-xl z-20' : 'border-border z-10'
      )}
      style={{ left: table.x, top: table.y, width: TABLE_WIDTH, height }}
      onPointerDown={(e) => {
        e.stopPropagation();
        onSelectTable(table.id);
      }}
      onContextMenu={(e) => onContextMenu(e, table.id)}
    >
      {/* Header */}
      <div
        className="flex items-center gap-1.5 px-2 rounded-t-lg cursor-grab active:cursor-grabbing"
        style={{
          height: TABLE_HEADER_HEIGHT,
          background: `linear-gradient(135deg, ${color.header}, ${color.accent})`,
        }}
        onPointerDown={(e) => onHeaderPointerDown(e, table.id)}
      >
        <button
          type="button"
          className="text-white/80 hover:text-white shrink-0"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onToggleCollapse(table.id);
          }}
          title={table.collapsed ? 'Expand table' : 'Collapse table'}
        >
          {table.collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
        <Table2 className="w-3.5 h-3.5 text-white/90 shrink-0" />
        <span className="text-xs font-semibold text-white truncate flex-1 min-w-0" title={table.name}>
          {table.name}
        </span>
        <span className="text-[9px] text-white/80 font-data shrink-0">
          {table.rowCount.toLocaleString()}
        </span>
        <button
          type="button"
          className="text-white/70 hover:text-white shrink-0"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onRemoveTable(table.id);
          }}
          title="Remove table from model"
        >
          <X className="w-3 h-3" />
        </button>
      </div>

      {/* Columns */}
      {!table.collapsed && (
        <div className="overflow-hidden" style={{ height: height - TABLE_HEADER_HEIGHT - 26 }}>
          {table.columns.map((col) => {
            const isSelected = selectedColumn === col.name;
            const isConnected = connectedColumns.has(col.name);
            return (
              <div
                key={col.name}
                data-table-id={table.id}
                data-column={col.name}
                className={cn(
                  'group/col flex items-center gap-1.5 px-2 cursor-pointer border-l-2 transition-colors',
                  isSelected
                    ? 'bg-primary/15 border-l-primary'
                    : isConnected
                      ? 'border-l-transparent hover:bg-muted/60'
                      : 'border-l-transparent hover:bg-muted/40'
                )}
                style={{ height: TABLE_ROW_HEIGHT }}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectColumn(table.id, col.name);
                }}
                onContextMenu={(e) => {
                  e.stopPropagation();
                  onContextMenu(e, table.id, col.name);
                }}
                title={`${col.name} · ${col.type}${col.nullable ? ' · nullable' : ''} · ${col.distinctCount.toLocaleString()} distinct`}
              >
                <KeyGlyph role={col.keyRole} isUnique={col.isUnique} />
                <span
                  className={cn(
                    'text-[11px] truncate flex-1 min-w-0 font-data',
                    col.keyRole === 'primary' ? 'font-semibold text-foreground' : 'text-foreground/90'
                  )}
                >
                  {col.name}
                </span>
                <span className="text-[9px] text-muted-foreground shrink-0 font-data uppercase">
                  {col.type.slice(0, 3)}
                </span>
                {/* Connect handle */}
                <button
                  type="button"
                  className="w-3 h-3 rounded-full border border-primary/60 bg-card opacity-0 group-hover/col:opacity-100 hover:bg-primary transition-all shrink-0 cursor-crosshair"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onStartConnect(e, table.id, col.name);
                  }}
                  title="Drag to another column to create a relationship"
                  aria-label={`Connect ${table.name}.${col.name}`}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Footer */}
      <div
        className="flex items-center justify-between px-2 border-t border-border/60 text-[9px] text-muted-foreground"
        style={{ height: 26 }}
      >
        <span className={cn('px-1.5 py-0.5 rounded border text-[8px] font-semibold uppercase tracking-wide', ROLE_STYLE[table.role])}>
          {table.role}
        </span>
        <span className="flex items-center gap-1">
          <Layers className="w-2.5 h-2.5" />
          {table.columns.length} cols
        </span>
      </div>
    </div>
  );
}
