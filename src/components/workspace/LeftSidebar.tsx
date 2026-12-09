import React, { useRef, useState } from 'react';
import { useWorkspace } from '@/contexts/WorkspaceContext';
import {
  Database, Filter, SortAsc, Wand2, Trash2, PlusCircle,
  RotateCcw, RotateCw, RefreshCw, Eraser, Layers,
  ChevronLeft, ChevronRight, Files, Plus, X, Server
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { CleaningMode, Dataset } from '@/types';
import { runBasicCleaning, runSmartCleaning } from '@/lib/cleaningEngine';
import { detectErrors } from '@/lib/errorDetector';
import { parseFile } from '@/lib/fileParser';
import { profileDataset } from '@/lib/dataProfiler';
import { toast } from 'sonner';

interface LeftSidebarProps {
  onAddRow: () => void;
  onDeleteSelectedRow: () => void;
}

const CLEANING_MODES: { value: CleaningMode; label: string; desc: string; icon: React.ReactNode }[] = [
  {
    value: 'basic',
    label: 'Basic',
    desc: 'Column names (removes underscores), whitespace, empty rows',
    icon: <Eraser className="w-3.5 h-3.5" />,
  },
  {
    value: 'smart',
    label: 'Smart',
    desc: 'Duplicates, types, missing values, text, dates & outliers',
    icon: <Wand2 className="w-3.5 h-3.5 text-primary" />,
  },
  {
    value: 'ai',
    label: 'AI',
    desc: 'Coming soon — Agent workflow',
    icon: <Layers className="w-3.5 h-3.5" />,
  },
];

export default function LeftSidebar({ onAddRow, onDeleteSelectedRow }: LeftSidebarProps) {
  const { state, dispatch, switchDataset, addDataset, removeDataset } = useWorkspace();
  const { dataset, datasets, activeDatasetId, rows, columns, errors, cleaningMode, undoStack, redoStack, leftSidebarOpen, logs } = state;
  const [isCleaning, setIsCleaning] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleRunCleaning = async () => {
    if (!rows.length) return;

    // For Smart Clean, open the centered modal with 6 operations, affected counts, and preview
    if (cleaningMode === 'smart') {
      dispatch({ type: 'SET_SMART_CLEAN_OPEN', open: true });
      return;
    }

    setIsCleaning(true);
    dispatch({ type: 'SET_LOADING', loading: true });
    dispatch({ type: 'SET_DATASET_STATUS', status: 'cleaning' });

    await new Promise((r) => setTimeout(r, 400));

    try {
      let result;
      if (cleaningMode === 'basic') {
        result = runBasicCleaning(rows, columns, dataset?.id ?? 'local');
      } else {
        result = runSmartCleaning(rows, columns, dataset?.id ?? 'local');
      }

      dispatch({ type: 'SET_ROWS', rows: result.rows, pushUndo: true });
      dispatch({ type: 'SET_COLUMNS', columns: result.columns });

      const { errors: newErrors } = detectErrors(result.rows, result.columns, dataset?.id ?? 'local');
      dispatch({ type: 'SET_ERRORS', errors: newErrors });

      const logsWithIds = result.logs.map((l) => ({
        ...l,
        id: Math.random().toString(36).slice(2),
        created_at: new Date().toISOString(),
      }));
      dispatch({ type: 'ADD_LOGS', logs: logsWithIds });
      dispatch({ type: 'SET_DATASET_STATUS', status: 'cleaned' });

      if (result.totalFixed > 0) {
        toast.success(`Cleaned ${result.totalFixed} issue(s) using ${cleaningMode} mode`);
      } else {
        toast.info('No issues found to clean');
      }
    } catch (e) {
      toast.error('Cleaning failed: ' + (e instanceof Error ? e.message : 'Unknown error'));
    } finally {
      setIsCleaning(false);
      dispatch({ type: 'SET_LOADING', loading: false });
    }
  };

  const handleUploadAdditionalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (datasets.length >= 4) {
      toast.error('Maximum of 4 datasets reached. Remove one before adding another.');
      e.target.value = '';
      return;
    }

    const toastId = toast.loading(`Parsing ${file.name}...`);
    try {
      const parsed = await parseFile(file);

      const newDataset: Dataset = {
        id: 'ds-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
        name: file.name,
        original_filename: file.name,
        file_format: parsed.format,
        row_count: parsed.rowCount,
        column_count: parsed.columnCount,
        schema_info: parsed.columns,
        status: 'ready',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      addDataset(newDataset, parsed.rawData, parsed.columns, []);
      toast.dismiss(toastId);
      toast.success(`Added ${file.name} (${parsed.rowCount} rows)`);
    } catch (err: unknown) {
      toast.dismiss(toastId);
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`Failed to load dataset: ${msg}`);
    } finally {
      e.target.value = '';
    }
  };

  if (!leftSidebarOpen) {
    return (
      <div className="flex flex-col items-center py-2 gap-2 w-10 shrink-0 border-r border-border bg-sidebar h-full">
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          onClick={() => dispatch({ type: 'TOGGLE_LEFT_SIDEBAR' })}
          title="Expand left panel"
        >
          <ChevronRight className="w-4 h-4" />
        </Button>
        <div className="w-5 border-t border-sidebar-border" />
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-sidebar-foreground hover:bg-sidebar-accent"
          onClick={() => dispatch({ type: 'SET_SMART_CLEAN_OPEN', open: true })}
          title="Smart Clean Dialog"
        >
          <Wand2 className="w-3.5 h-3.5 text-primary" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-sidebar-foreground hover:bg-sidebar-accent"
          onClick={() => dispatch({ type: 'UNDO' })}
          disabled={undoStack.length === 0}
          title="Undo"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-sidebar-foreground hover:bg-sidebar-accent"
          onClick={() => dispatch({ type: 'REDO' })}
          disabled={redoStack.length === 0}
          title="Redo"
        >
          <RotateCw className="w-3.5 h-3.5" />
        </Button>
      </div>
    );
  }

  return (
    <div className="relative flex h-full shrink-0">
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleUploadAdditionalFile}
        accept=".csv,.xlsx,.xls,.json,.txt"
        className="hidden"
      />

      {/* Collapse tab */}
      <button
        onClick={() => dispatch({ type: 'TOGGLE_LEFT_SIDEBAR' })}
        className="absolute -right-2.5 top-1/2 -translate-y-1/2 z-30 h-10 w-5 rounded-r-md border border-l-0 border-border bg-card text-muted-foreground hover:text-primary hover:border-primary/40 transition-colors flex items-center justify-center shadow-md"
        title="Hide left panel"
      >
        <ChevronLeft className="w-3 h-3" />
      </button>

      <div className="flex flex-col w-56 shrink-0 border-r border-border bg-sidebar h-full overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-3 py-2.5 border-b border-sidebar-border">
          <div className="flex items-center gap-2">
            <Database className="w-3.5 h-3.5 text-sidebar-primary" />
            <span className="text-xs font-semibold text-sidebar-foreground">Dataset Tools</span>
          </div>
          <Badge variant="outline" className="text-[9px] h-4 px-1 border-sidebar-border text-sidebar-foreground/60">
            {rows.length.toLocaleString()} rows
          </Badge>
        </div>

        {/* Multi-Dataset Manager Section (up to 4 files) */}
        <div className="px-3 py-2.5 border-b border-sidebar-border bg-sidebar-accent/10 space-y-1.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Files className="w-3.5 h-3.5 text-primary" />
              <span className="text-[11px] font-semibold text-sidebar-foreground">
                Datasets ({datasets.length}/4)
              </span>
            </div>
            {datasets.length < 4 && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-[10px] text-primary hover:underline flex items-center gap-0.5 font-medium"
              >
                <Plus className="w-3 h-3" />
                Add
              </button>
            )}
          </div>

          <div className="space-y-1 max-h-36 overflow-y-auto">
            {datasets.map((d, idx) => {
              const isActive = d.dataset.id === activeDatasetId;
              return (
                <div
                  key={d.dataset.id}
                  onClick={() => switchDataset(d.dataset.id)}
                  className={cn(
                    'flex items-center justify-between px-2 py-1.5 rounded text-xs cursor-pointer transition-colors',
                    isActive
                      ? 'bg-primary/15 text-primary border border-primary/30 font-medium'
                      : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground'
                  )}
                >
                  <div className="flex items-center gap-1.5 truncate">
                    <span className="text-[9px] text-muted-foreground font-mono">#{idx + 1}</span>
                    <span className="truncate text-[11px]" title={d.dataset.name}>
                      {d.dataset.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[9px] text-muted-foreground font-mono">
                      {d.rows.length.toLocaleString()}r
                    </span>
                    {datasets.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeDataset(d.dataset.id);
                        }}
                        className="text-muted-foreground hover:text-destructive p-0.5 rounded"
                        title="Remove dataset"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Dataset info */}
        {dataset && (
          <div className="px-3 py-2.5 space-y-2 border-b border-sidebar-border">
            <p className="text-xs font-medium text-sidebar-foreground truncate" title={dataset.name}>
              {dataset.name}
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              <StatChip label="Rows" value={rows.length.toLocaleString()} />
              <StatChip label="Cols" value={columns.length.toLocaleString()} />
              <StatChip
                label="Issues"
                value={errors.filter((e) => !e.is_fixed).length.toLocaleString()}
                warn={errors.filter((e) => !e.is_fixed).length > 0}
              />
              <StatChip label="Ops" value={logs.length.toLocaleString()} />
            </div>
          </div>
        )}

        {/* Cleaning modes */}
        <div className="px-3 py-3 border-b border-sidebar-border space-y-2">
          <p className="text-xs font-medium text-sidebar-foreground">Cleaning Mode</p>
          <div className="space-y-1">
            {CLEANING_MODES.map((mode) => (
              <button
                key={mode.value}
                onClick={() => {
                  if (mode.value !== 'ai') dispatch({ type: 'SET_CLEANING_MODE', mode: mode.value as CleaningMode });
                }}
                className={cn(
                  'w-full flex items-start gap-2 px-2 py-2 rounded text-left transition-colors',
                  cleaningMode === mode.value
                    ? 'bg-sidebar-primary/15 text-sidebar-primary border border-sidebar-primary/30'
                    : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                  mode.value === 'ai' && 'opacity-50 cursor-not-allowed'
                )}
              >
                <span className="mt-0.5 shrink-0">{mode.icon}</span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium">{mode.label}</span>
                    {mode.value === 'smart' && (
                      <Badge variant="outline" className="text-[9px] h-3.5 px-1 border-primary/40 text-primary">
                        Dhaara
                      </Badge>
                    )}
                    {mode.value === 'ai' && (
                      <Badge variant="outline" className="text-[9px] h-4 px-1 border-warning/40 text-warning">
                        Monikka
                      </Badge>
                    )}
                  </div>
                  <p className="text-[10px] text-sidebar-foreground/60 leading-tight mt-0.5">{mode.desc}</p>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Run cleaning button */}
        <div className="px-3 py-3 border-b border-sidebar-border space-y-1.5">
          <Button
            className="w-full h-8 text-xs gap-1.5 shadow-glow"
            onClick={handleRunCleaning}
            disabled={!dataset || isCleaning}
          >
            {isCleaning ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                Cleaning...
              </>
            ) : (
              <>
                <Wand2 className="w-3.5 h-3.5" />
                {cleaningMode === 'smart' ? 'Run Smart Clean' : `Run ${cleaningMode === 'basic' ? 'Basic' : 'AI'} Cleaning`}
              </>
            )}
          </Button>
          {cleaningMode === 'smart' && (
            <p className="text-[10px] text-muted-foreground text-center">
              Opens 6-operation dialog with anomaly counts & previews.
            </p>
          )}
        </div>

        {/* Row/Column operations */}
        <div className="px-3 py-3 border-b border-sidebar-border space-y-2">
          <p className="text-xs font-medium text-sidebar-foreground">Row Operations</p>
          <div className="space-y-1">
            <SidebarButton icon={<PlusCircle className="w-3.5 h-3.5" />} label="Add Row" onClick={onAddRow} disabled={!dataset} />
            <SidebarButton icon={<Trash2 className="w-3.5 h-3.5" />} label="Delete Selected Row" onClick={onDeleteSelectedRow} disabled={!state.selectedCell} />
          </div>
        </div>

        {/* Filter & Sort quick actions */}
        <div className="px-3 py-3 border-b border-sidebar-border space-y-2">
          <p className="text-xs font-medium text-sidebar-foreground">View & Tools</p>
          <div className="space-y-1">
            <SidebarButton
              icon={<Wand2 className="w-3.5 h-3.5 text-primary" />}
              label="Smart Clean Dialog"
              onClick={() => dispatch({ type: 'SET_SMART_CLEAN_OPEN', open: true })}
              disabled={!dataset}
            />
            <SidebarButton
              icon={<Filter className="w-3.5 h-3.5" />}
              label={state.filters.length > 0 ? `Filters (${state.filters.length})` : 'Clear Filters'}
              onClick={() => dispatch({ type: 'SET_FILTERS', filters: [] })}
              disabled={state.filters.length === 0}
            />
            <SidebarButton
              icon={<SortAsc className="w-3.5 h-3.5" />}
              label={state.sortConfig ? `Sort: ${state.sortConfig.column} (${state.sortConfig.direction})` : 'Clear Sort'}
              onClick={() => dispatch({ type: 'SET_SORT', config: null })}
              disabled={!state.sortConfig}
            />
          </div>
        </div>

        {/* Supabase connection badge at footer */}
        <div className="mt-auto p-3 border-t border-sidebar-border bg-sidebar-accent/5 flex items-center justify-between text-[10px] text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <Server className="w-3 h-3 text-emerald-500" />
            <span>Cloud DB</span>
          </div>
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
        </div>
      </div>
    </div>
  );
}

function StatChip({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="bg-sidebar-accent/50 rounded px-2 py-1 flex items-center justify-between">
      <span className="text-[10px] text-sidebar-foreground/60">{label}</span>
      <span className={cn('text-[11px] font-semibold font-mono', warn ? 'text-warning' : 'text-sidebar-foreground')}>
        {value}
      </span>
    </div>
  );
}

function SidebarButton({
  icon,
  label,
  onClick,
  disabled,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      className="w-full justify-start h-7 text-xs px-2 gap-2 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground disabled:opacity-40"
      onClick={onClick}
      disabled={disabled}
    >
      {icon}
      <span className="truncate">{label}</span>
    </Button>
  );
}
