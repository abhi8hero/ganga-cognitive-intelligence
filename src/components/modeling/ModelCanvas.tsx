import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Maximize2, Minus, Plus, MousePointer2, Move } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ModelRelationship, ModelTable } from '@/types/modeling';
import {
  TABLE_WIDTH,
  columnOffset,
  modelBounds,
  tableHeight,
} from '@/lib/modelLayout';
import TableNode from './TableNode';

export interface ModelCanvasHandle {
  fitToScreen: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetView: () => void;
  centerOnTable: (tableId: string) => void;
}

interface ModelCanvasProps {
  tables: ModelTable[];
  relationships: ModelRelationship[];
  selectedTableId: string | null;
  selectedColumn: string | null;
  selectedRelationshipId: string | null;
  onSelectTable: (tableId: string | null) => void;
  onSelectColumn: (tableId: string, column: string) => void;
  onSelectRelationship: (relationshipId: string) => void;
  onMoveTable: (tableId: string, x: number, y: number) => void;
  onCreateRelationship: (fromTableId: string, fromColumn: string, toTableId: string, toColumn: string) => void;
  onToggleCollapse: (tableId: string) => void;
  onRemoveTable: (tableId: string) => void;
  onContextMenu: (e: React.MouseEvent, tableId: string, column?: string) => void;
  onDropDataset: (datasetId: string, x: number, y: number) => void;
  onViewportChange?: (zoom: number) => void;
}

type DragState =
  | { kind: 'pan'; startX: number; startY: number; panX: number; panY: number }
  | { kind: 'table'; tableId: string; startX: number; startY: number; tableX: number; tableY: number }
  | { kind: 'connect'; fromTableId: string; fromColumn: string; x1: number; y1: number; x2: number; y2: number }
  | null;

const MIN_ZOOM = 0.15;
const MAX_ZOOM = 2.2;

const ModelCanvas = forwardRef<ModelCanvasHandle, ModelCanvasProps>(function ModelCanvas(
  {
    tables,
    relationships,
    selectedTableId,
    selectedColumn,
    selectedRelationshipId,
    onSelectTable,
    onSelectColumn,
    onSelectRelationship,
    onMoveTable,
    onCreateRelationship,
    onToggleCollapse,
    onRemoveTable,
    onContextMenu,
    onDropDataset,
    onViewportChange,
  },
  ref
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0.85);
  const [pan, setPan] = useState({ x: 80, y: 60 });
  const [drag, setDrag] = useState<DragState>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const dragRef = useRef<DragState>(null);
  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);

  zoomRef.current = zoom;
  panRef.current = pan;

  useEffect(() => {
    onViewportChange?.(zoom);
  }, [zoom, onViewportChange]);

  const setViewport = useCallback((nextZoom: number, nextPan: { x: number; y: number }) => {
    setZoom(nextZoom);
    setPan(nextPan);
  }, []);

  const fitToScreen = useCallback(() => {
    const el = containerRef.current;
    if (!el || tables.length === 0) return;
    const bounds = modelBounds(tables);
    const padding = 70;
    const w = el.clientWidth;
    const h = el.clientHeight;
    const contentW = Math.max(1, bounds.maxX - bounds.minX);
    const contentH = Math.max(1, bounds.maxY - bounds.minY);
    const nextZoom = Math.min(
      1.15,
      Math.max(MIN_ZOOM, Math.min((w - padding * 2) / contentW, (h - padding * 2) / contentH))
    );
    setViewport(nextZoom, {
      x: (w - contentW * nextZoom) / 2 - bounds.minX * nextZoom,
      y: (h - contentH * nextZoom) / 2 - bounds.minY * nextZoom,
    });
  }, [tables, setViewport]);

  const zoomAt = useCallback(
    (factor: number, anchorX?: number, anchorY?: number) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = anchorX ?? rect.width / 2;
      const cy = anchorY ?? rect.height / 2;
      const current = zoomRef.current;
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current * factor));
      const ratio = next / current;
      const p = panRef.current;
      setViewport(next, {
        x: cx - (cx - p.x) * ratio,
        y: cy - (cy - p.y) * ratio,
      });
    },
    [setViewport]
  );

  useImperativeHandle(
    ref,
    () => ({
      fitToScreen,
      zoomIn: () => zoomAt(1.2),
      zoomOut: () => zoomAt(1 / 1.2),
      resetView: () => setViewport(0.85, { x: 80, y: 60 }),
      centerOnTable: (tableId: string) => {
        const el = containerRef.current;
        const table = tables.find((t) => t.id === tableId);
        if (!el || !table) return;
        const z = Math.max(0.6, zoomRef.current);
        setViewport(z, {
          x: el.clientWidth / 2 - (table.x + TABLE_WIDTH / 2) * z,
          y: el.clientHeight / 2 - (table.y + tableHeight(table) / 2) * z,
        });
      },
    }),
    [fitToScreen, zoomAt, setViewport, tables]
  );

  // Auto-fit the first time tables appear.
  const didFitRef = useRef(false);
  useEffect(() => {
    if (!didFitRef.current && tables.length > 0) {
      didFitRef.current = true;
      const timer = setTimeout(fitToScreen, 60);
      return () => clearTimeout(timer);
    }
  }, [tables.length, fitToScreen]);

  const toModel = useCallback((clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    return {
      x: (clientX - rect.left - panRef.current.x) / zoomRef.current,
      y: (clientY - rect.top - panRef.current.y) / zoomRef.current,
    };
  }, []);

  const handleWheel = useCallback(
    (e: WheelEvent) => {
      e.preventDefault();
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - rect.left, e.clientY - rect.top);
      } else {
        setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
      }
    },
    [zoomAt]
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [handleWheel]);

  const handleBackgroundPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0 && e.button !== 1) return;
      onSelectTable(null);
      const next: DragState = {
        kind: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        panX: panRef.current.x,
        panY: panRef.current.y,
      };
      dragRef.current = next;
      setDrag(next);
    },
    [onSelectTable]
  );

  const handleHeaderPointerDown = useCallback(
    (e: React.PointerEvent, tableId: string) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      const table = tables.find((t) => t.id === tableId);
      if (!table) return;
      onSelectTable(tableId);
      const next: DragState = {
        kind: 'table',
        tableId,
        startX: e.clientX,
        startY: e.clientY,
        tableX: table.x,
        tableY: table.y,
      };
      dragRef.current = next;
      setDrag(next);
    },
    [tables, onSelectTable]
  );

  const handleStartConnect = useCallback(
    (e: React.PointerEvent, tableId: string, column: string) => {
      e.stopPropagation();
      e.preventDefault();
      const table = tables.find((t) => t.id === tableId);
      if (!table) return;
      const x1 = table.x + TABLE_WIDTH;
      const y1 = table.y + columnOffset(table, column);
      const next: DragState = {
        kind: 'connect',
        fromTableId: tableId,
        fromColumn: column,
        x1,
        y1,
        x2: x1,
        y2: y1,
      };
      dragRef.current = next;
      setDrag(next);
    },
    [tables]
  );

  useEffect(() => {
    if (!drag) return;

    const handleMove = (e: PointerEvent) => {
      const current = dragRef.current;
      if (!current) return;
      if (current.kind === 'pan') {
        setPan({
          x: current.panX + (e.clientX - current.startX),
          y: current.panY + (e.clientY - current.startY),
        });
      } else if (current.kind === 'table') {
        const dx = (e.clientX - current.startX) / zoomRef.current;
        const dy = (e.clientY - current.startY) / zoomRef.current;
        onMoveTable(current.tableId, Math.round(current.tableX + dx), Math.round(current.tableY + dy));
      } else if (current.kind === 'connect') {
        const point = toModel(e.clientX, e.clientY);
        const next = { ...current, x2: point.x, y2: point.y };
        dragRef.current = next;
        setDrag(next);
      }
    };

    const handleUp = (e: PointerEvent) => {
      const current = dragRef.current;
      if (current?.kind === 'connect') {
        const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-table-id]');
        const targetTableId = target?.getAttribute('data-table-id');
        const targetColumn = target?.getAttribute('data-column');
        if (targetTableId && targetColumn && !(targetTableId === current.fromTableId && targetColumn === current.fromColumn)) {
          onCreateRelationship(current.fromTableId, current.fromColumn, targetTableId, targetColumn);
        }
      }
      dragRef.current = null;
      setDrag(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [drag, onMoveTable, onCreateRelationship, toModel]);

  const connectedColumnsByTable = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const rel of relationships) {
      if (!map.has(rel.fromTableId)) map.set(rel.fromTableId, new Set());
      if (!map.has(rel.toTableId)) map.set(rel.toTableId, new Set());
      map.get(rel.fromTableId)!.add(rel.fromColumn);
      map.get(rel.toTableId)!.add(rel.toColumn);
    }
    return map;
  }, [relationships]);

  const connectors = useMemo(() => {
    return relationships.map((rel) => {
      const fromTable = tables.find((t) => t.id === rel.fromTableId);
      const toTable = tables.find((t) => t.id === rel.toTableId);
      if (!fromTable || !toTable) return null;

      const y1 = fromTable.y + columnOffset(fromTable, rel.fromColumn);
      const y2 = toTable.y + columnOffset(toTable, rel.toColumn);
      const fromRight = fromTable.x + TABLE_WIDTH;
      const toLeft = toTable.x;
      const goingRight = toLeft >= fromRight - 40;
      const x1 = goingRight ? fromRight : fromTable.x;
      const x2 = goingRight ? toLeft : toTable.x + TABLE_WIDTH;
      const bend = Math.max(40, Math.abs(x2 - x1) * 0.45);
      const c1 = goingRight ? x1 + bend : x1 - bend;
      const c2 = goingRight ? x2 - bend : x2 + bend;
      const path = `M ${x1} ${y1} C ${c1} ${y1}, ${c2} ${y2}, ${x2} ${y2}`;
      const midX = (x1 + x2) / 2;
      const midY = (y1 + y2) / 2;
      const isSelected = selectedRelationshipId === rel.id;

      return (
        <g key={rel.id}>
          <path
            d={path}
            fill="none"
            stroke="transparent"
            strokeWidth={14}
            style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
            onClick={(e) => {
              e.stopPropagation();
              onSelectRelationship(rel.id);
            }}
          />
          <path
            d={path}
            fill="none"
            stroke={isSelected ? 'hsl(var(--primary))' : rel.isActive ? 'hsl(var(--chart-2))' : 'hsl(var(--muted-foreground))'}
            strokeWidth={isSelected ? 2.6 : 1.8}
            strokeDasharray={rel.isActive ? undefined : '6 4'}
            opacity={rel.isActive ? 0.95 : 0.55}
            style={{ pointerEvents: 'none' }}
          />
          <circle cx={x1} cy={y1} r={3.2} fill={isSelected ? 'hsl(var(--primary))' : 'hsl(var(--chart-2))'} style={{ pointerEvents: 'none' }} />
          <circle cx={x2} cy={y2} r={3.2} fill={isSelected ? 'hsl(var(--primary))' : 'hsl(var(--chart-2))'} style={{ pointerEvents: 'none' }} />
          <g style={{ pointerEvents: 'none' }}>
            <rect
              x={midX - 17}
              y={midY - 8}
              width={34}
              height={15}
              rx={3}
              fill="hsl(var(--card))"
              stroke={isSelected ? 'hsl(var(--primary))' : 'hsl(var(--border))'}
              strokeWidth={1}
            />
            <text
              x={midX}
              y={midY + 3}
              textAnchor="middle"
              fontSize={9}
              fill="hsl(var(--foreground))"
              fontFamily="ui-monospace, monospace"
            >
              {rel.cardinality}
            </text>
          </g>
        </g>
      );
    });
  }, [relationships, tables, selectedRelationshipId, onSelectRelationship]);

  const minimap = useMemo(() => {
    if (tables.length === 0) return null;
    const bounds = modelBounds(tables);
    const pad = 40;
    const w = bounds.maxX - bounds.minX + pad * 2;
    const h = bounds.maxY - bounds.minY + pad * 2;
    const mapW = 168;
    const mapH = 108;
    const scale = Math.min(mapW / w, mapH / h);
    const offsetX = (mapW - w * scale) / 2;
    const offsetY = (mapH - h * scale) / 2;
    const el = containerRef.current;
    const viewW = el ? el.clientWidth / zoom : 0;
    const viewH = el ? el.clientHeight / zoom : 0;
    const viewX = -pan.x / zoom;
    const viewY = -pan.y / zoom;

    return (
      <div
        className="absolute bottom-3 right-3 rounded-md border border-border bg-card/95 backdrop-blur shadow-lg overflow-hidden"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <svg width={mapW} height={mapH} className="block">
          <rect width={mapW} height={mapH} fill="hsl(var(--muted))" opacity={0.35} />
          {tables.map((t) => (
            <rect
              key={t.id}
              x={offsetX + (t.x - bounds.minX + pad) * scale}
              y={offsetY + (t.y - bounds.minY + pad) * scale}
              width={Math.max(4, TABLE_WIDTH * scale)}
              height={Math.max(3, tableHeight(t) * scale)}
              rx={1.5}
              fill={t.id === selectedTableId ? 'hsl(var(--primary))' : 'hsl(var(--chart-2))'}
              opacity={t.id === selectedTableId ? 0.95 : 0.6}
            />
          ))}
          <rect
            x={offsetX + (viewX - bounds.minX + pad) * scale}
            y={offsetY + (viewY - bounds.minY + pad) * scale}
            width={Math.max(6, viewW * scale)}
            height={Math.max(6, viewH * scale)}
            fill="none"
            stroke="hsl(var(--primary))"
            strokeWidth={1.2}
            rx={2}
          />
        </svg>
      </div>
    );
  }, [tables, selectedTableId, zoom, pan]);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragOver(false);
      const datasetId = e.dataTransfer.getData('application/adcp-dataset');
      if (!datasetId) return;
      const point = toModel(e.clientX, e.clientY);
      onDropDataset(datasetId, Math.round(point.x - TABLE_WIDTH / 2), Math.round(point.y - 40));
    },
    [onDropDataset, toModel]
  );

  return (
    <div
      ref={containerRef}
      className={cn(
        'relative flex-1 min-w-0 min-h-0 overflow-hidden bg-background',
        isDragOver && 'ring-2 ring-primary ring-inset'
      )}
      onPointerDown={handleBackgroundPointerDown}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDrop}
      style={{ cursor: drag?.kind === 'pan' ? 'grabbing' : 'default', touchAction: 'none' }}
    >
      {/* Grid background */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage:
            'linear-gradient(hsl(var(--border) / 0.45) 1px, transparent 1px), linear-gradient(90deg, hsl(var(--border) / 0.45) 1px, transparent 1px)',
          backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
          backgroundPosition: `${pan.x}px ${pan.y}px`,
        }}
      />

      {/* Transformed layer */}
      <div
        className="absolute top-0 left-0 origin-top-left"
        style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
      >
        <svg className="absolute top-0 left-0 overflow-visible pointer-events-none" width={1} height={1}>
          {connectors}
          {drag?.kind === 'connect' && (
            <g>
              <path
                d={`M ${drag.x1} ${drag.y1} C ${drag.x1 + 60} ${drag.y1}, ${drag.x2 - 60} ${drag.y2}, ${drag.x2} ${drag.y2}`}
                fill="none"
                stroke="hsl(var(--primary))"
                strokeWidth={2}
                strokeDasharray="5 4"
              />
              <circle cx={drag.x2} cy={drag.y2} r={4} fill="hsl(var(--primary))" />
            </g>
          )}
        </svg>

        {tables.map((table) => (
          <TableNode
            key={table.id}
            table={table}
            selected={selectedTableId === table.id}
            selectedColumn={selectedTableId === table.id ? selectedColumn : null}
            connectedColumns={connectedColumnsByTable.get(table.id) ?? new Set()}
            onHeaderPointerDown={handleHeaderPointerDown}
            onSelectTable={onSelectTable}
            onSelectColumn={onSelectColumn}
            onStartConnect={handleStartConnect}
            onToggleCollapse={onToggleCollapse}
            onContextMenu={onContextMenu}
            onRemoveTable={onRemoveTable}
          />
        ))}
      </div>

      {/* Empty state */}
      {tables.length === 0 && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 pointer-events-none px-6 text-center">
          <div className="w-14 h-14 rounded-xl border border-dashed border-border flex items-center justify-center bg-card/60">
            <MousePointer2 className="w-6 h-6 text-muted-foreground" />
          </div>
          <div>
            <p className="text-sm font-medium text-foreground">Your modeling canvas is empty</p>
            <p className="text-xs text-muted-foreground mt-1 max-w-sm text-pretty">
              Drag a dataset from the left sidebar onto the canvas, or click <span className="text-primary font-medium">Add Table</span> to place it automatically.
            </p>
          </div>
        </div>
      )}

      {/* Zoom controls */}
      <div
        className="absolute bottom-3 left-3 flex items-center gap-1 rounded-md border border-border bg-card/95 backdrop-blur px-1 py-1 shadow-lg"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="w-6 h-6 flex items-center justify-center rounded hover:bg-muted text-muted-foreground hover:text-foreground"
          onClick={() => zoomAt(1 / 1.2)}
          title="Zoom out"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <span className="text-[10px] font-data text-muted-foreground w-9 text-center tabular-nums">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          className="w-6 h-6 flex items-center justify-center rounded hover:bg-muted text-muted-foreground hover:text-foreground"
          onClick={() => zoomAt(1.2)}
          title="Zoom in"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        <div className="w-px h-4 bg-border mx-0.5" />
        <button
          type="button"
          className="w-6 h-6 flex items-center justify-center rounded hover:bg-muted text-muted-foreground hover:text-foreground"
          onClick={fitToScreen}
          title="Fit to screen"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Hint */}
      <div className="absolute top-3 left-3 flex items-center gap-1.5 rounded-md border border-border bg-card/90 backdrop-blur px-2 py-1 text-[10px] text-muted-foreground pointer-events-none">
        <Move className="w-3 h-3" />
        Drag header to move · Ctrl+wheel to zoom · Drag the dot on a column to connect
      </div>

      {minimap}
    </div>
  );
});

export default ModelCanvas;
