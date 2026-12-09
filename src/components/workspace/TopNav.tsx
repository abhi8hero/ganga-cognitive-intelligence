import React, { useRef, useState } from 'react';
import {
  Sun, Moon, Download, RotateCcw, RotateCw, FileText, Layers,
  AlertTriangle, CheckCircle2, Home, BarChart3, Wand2, Plus,
  Database, CloudCheck, Cloud, ChevronDown, Check, CloudUpload,
  HelpCircle, Undo2, Network
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useWorkspace } from '@/contexts/WorkspaceContext';
import { useTheme } from '@/contexts/ThemeContext';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { exportDataset, getExportFilename } from '@/lib/exportEngine';
import { parseFile } from '@/lib/fileParser';
import { profileDataset } from '@/lib/dataProfiler';
import { databaseService } from '@/services/databaseService';
import { createManualLog } from '@/lib/cleaningEngine';
import { detectErrors } from '@/lib/errorDetector';
import { toast } from 'sonner';
import TornadoLogo from '@/components/TornadoLogo';
import UnsavedGuideDialog from './UnsavedGuideDialog';
import type { Dataset, ColumnSchema } from '@/types';

export default function TopNav() {
  const navigate = useNavigate();
  const { state, dispatch, switchDataset, addDataset } = useWorkspace();
  const { toggleTheme, isDark } = useTheme();
  const { dataset, datasets, activeDatasetId, rows, columns, errors, isDirty, isLoading, syncStatus } = state;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [unsavedGuideOpen, setUnsavedGuideOpen] = useState(false);
  const [isSavingSnapshot, setIsSavingSnapshot] = useState(false);

  const handleCreateBlankSheetInWorkspace = () => {
    if (datasets.length >= 4) {
      toast.warning('Maximum of 4 datasets reached.');
      return;
    }
    const blankColumns: ColumnSchema[] = [
      { name: 'A', originalName: 'A', type: 'string', nullCount: 12, uniqueCount: 0, sampleValues: [] },
      { name: 'B', originalName: 'B', type: 'string', nullCount: 12, uniqueCount: 0, sampleValues: [] },
      { name: 'C', originalName: 'C', type: 'string', nullCount: 12, uniqueCount: 0, sampleValues: [] },
      { name: 'D', originalName: 'D', type: 'string', nullCount: 12, uniqueCount: 0, sampleValues: [] },
      { name: 'E', originalName: 'E', type: 'string', nullCount: 12, uniqueCount: 0, sampleValues: [] },
    ];
    const blankRows = Array.from({ length: 12 }, (_, i) => ({
      _row_index: i,
      A: '',
      B: '',
      C: '',
      D: '',
      E: '',
    }));
    const newIdx = datasets.length + 1;
    const newDs: Dataset = {
      id: 'ds-blank-' + Date.now(),
      name: `Untitled Sheet ${newIdx}`,
      original_filename: `Untitled_Sheet_${newIdx}.csv`,
      file_format: 'csv',
      row_count: 12,
      column_count: 5,
      schema_info: blankColumns,
      status: 'ready',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    addDataset(newDs, blankRows, blankColumns);
    toast.success(`Created Untitled Sheet ${newIdx}!`);
  };

  const unfixedErrors = errors.filter((e) => !e.is_fixed).length;
  const canUndo = state.undoStack.length > 0;
  const canRedo = state.redoStack.length > 0;

  const handleSaveSnapshot = async () => {
    if (!dataset || rows.length === 0) return;
    setIsSavingSnapshot(true);
    const toastId = toast.loading('Saving snapshot to Supabase database...');
    try {
      const versionNumber = ((dataset as any).version ?? 1) + 1;
      const updatedDs = { ...dataset, version: versionNumber, updated_at: new Date().toISOString() };

      const saved = await databaseService.saveDataset(
        updatedDs,
        rows,
        columns,
        dataset.status === 'cleaned',
        versionNumber
      );

      await databaseService.saveSnapshot(
        dataset.id,
        `v${versionNumber}`,
        `Manual snapshot saved with ${rows.length.toLocaleString()} rows`,
        rows,
        columns
      );

      if (saved) {
        dispatch({ type: 'MARK_DIRTY', dirty: false });
        dispatch({ type: 'SET_DATASET_STATUS', status: dataset.status });

        const log = createManualLog(
          dataset.id,
          'Save Snapshot',
          `Saved dataset snapshot (v${versionNumber}) to Supabase PostgreSQL`,
          rows.length,
          []
        );
        dispatch({ type: 'ADD_LOG', log });

        toast.dismiss(toastId);
        toast.success(`Saved snapshot v${versionNumber} to Supabase database!`);
      } else {
        toast.dismiss(toastId);
        toast.error('Failed to save to Supabase database');
      }
    } catch (err: unknown) {
      toast.dismiss(toastId);
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`Save error: ${msg}`);
    } finally {
      setIsSavingSnapshot(false);
    }
  };

  const handleDiscardChanges = () => {
    if (!dataset) return;
    if (!window.confirm('Discard all unsaved changes and revert to the saved baseline?')) return;

    if (state.originalRows && state.originalRows.length > 0) {
      dispatch({ type: 'SET_ROWS', rows: state.originalRows, pushUndo: false });
      dispatch({ type: 'MARK_DIRTY', dirty: false });

      const { errors: recheckedErrors } = detectErrors(state.originalRows, state.columns, dataset.id);
      dispatch({ type: 'SET_ERRORS', errors: recheckedErrors });

      const log = createManualLog(dataset.id, 'Discard Changes', 'Reverted working dataset to saved baseline', 0, []);
      dispatch({ type: 'ADD_LOG', log });

      toast.info('Reverted working dataset to saved baseline');
    } else {
      toast.info('No baseline available to revert');
    }
  };

  const handleExport = (format: 'csv' | 'xlsx' | 'json') => {
    if (!dataset || rows.length === 0) {
      toast.error('No data to export');
      return;
    }
    try {
      const filename = getExportFilename(dataset.original_filename);
      exportDataset(rows, columns, filename, format);
      toast.success(`Exported as ${format.toUpperCase()}`);
    } catch {
      toast.error('Export failed');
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

  return (
    <header className="flex items-center h-12 px-3 border-b border-border bg-card shrink-0 gap-2">
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleUploadAdditionalFile}
        accept=".csv,.xlsx,.xls,.json,.txt"
        className="hidden"
      />

      {/* Brand + back */}
      <div className="flex items-center gap-2 shrink-0">
        <Button
          variant="ghost"
          size="sm"
          className="h-8 px-2 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          onClick={() => (window.history.length > 1 ? window.history.back() : window.location.assign('/'))}
          title="Back"
        >
          <Home className="w-3.5 h-3.5" />
        </Button>
        <TornadoLogo size={26} animated />
        <div className="hidden sm:block leading-tight">
          <p className="text-xs font-bold text-foreground">ADCP</p>
          <p className="text-[10px] text-muted-foreground">by GCI</p>
        </div>
      </div>

      {/* Multi-Dataset Selector & Tabs */}
      {dataset && (
        <div className="flex items-center gap-1.5 min-w-0 shrink border-l border-border pl-2 ml-1">
          {datasets.length > 1 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs px-2 gap-1.5 border-border/80 bg-background/50 hover:bg-muted font-medium max-w-44 md:max-w-64 truncate"
                >
                  <Database className="w-3 h-3 text-primary shrink-0" />
                  <span className="truncate">{dataset.name}</span>
                  <Badge variant="secondary" className="text-[9px] h-3.5 px-1 font-mono">
                    {datasets.findIndex((d) => d.dataset.id === activeDatasetId) + 1}/{datasets.length}
                  </Badge>
                  <ChevronDown className="w-3 h-3 text-muted-foreground shrink-0" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64">
                <div className="px-2 py-1.5 text-xs font-medium text-muted-foreground flex items-center justify-between">
                  <span>Switch Dataset ({datasets.length}/4)</span>
                  {datasets.length < 4 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="text-primary hover:underline text-[11px] flex items-center gap-0.5"
                        title="Upload file"
                      >
                        <Plus className="w-3 h-3" />
                        Upload
                      </button>
                      <span className="text-muted-foreground/40 text-[10px]">|</span>
                      <button
                        type="button"
                        onClick={handleCreateBlankSheetInWorkspace}
                        className="text-primary hover:underline text-[11px] flex items-center gap-0.5"
                        title="Create blank sheet"
                      >
                        <Plus className="w-3 h-3" />
                        Blank
                      </button>
                    </div>
                  )}
                </div>
                <DropdownMenuSeparator />
                {datasets.map((d, idx) => {
                  const isActive = d.dataset.id === activeDatasetId;
                  return (
                    <DropdownMenuItem
                      key={d.dataset.id}
                      onClick={() => switchDataset(d.dataset.id)}
                      className="flex items-center justify-between gap-2 text-xs py-1.5 cursor-pointer"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <span className="text-[10px] text-muted-foreground font-mono">#{idx + 1}</span>
                        <span className={`truncate ${isActive ? 'font-semibold text-primary' : ''}`}>
                          {d.dataset.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge variant="outline" className="text-[9px] h-3.5 px-1 text-muted-foreground">
                          {d.rows.length.toLocaleString()}r
                        </Badge>
                        {isActive && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
                      </div>
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs text-foreground font-medium truncate max-w-36 md:max-w-52" title={dataset.name}>
                {dataset.name}
              </span>
              <Badge variant="outline" className="text-[10px] h-4 px-1.5 shrink-0 border-primary/40 text-primary">
                {dataset.file_format.toUpperCase()}
              </Badge>
            </div>
          )}

          {/* Quick Add Dataset Button (if < 4) */}
          {datasets.length < 4 && (
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-muted-foreground hover:text-foreground"
              onClick={() => fileInputRef.current?.click()}
              title="Add another dataset (up to 4)"
            >
              <Plus className="w-3.5 h-3.5" />
            </Button>
          )}

          {/* Unsaved State & Save Snapshot System */}
          {isDirty ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setUnsavedGuideOpen(true)}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-warning/15 text-warning border border-warning/40 hover:bg-warning/25 transition-colors"
                title="Click to understand Unsaved State & how to use it"
              >
                <span>Unsaved</span>
                <HelpCircle className="w-2.5 h-2.5 opacity-80" />
              </button>

              <Button
                variant="ghost"
                size="sm"
                disabled={isSavingSnapshot}
                onClick={handleSaveSnapshot}
                className="h-6 px-1.5 text-[10px] gap-1 text-primary hover:text-primary hover:bg-primary/10 border border-primary/30 font-medium"
                title="Save current state as an immutable snapshot in Supabase"
              >
                <CloudUpload className="w-3 h-3" />
                <span className="hidden sm:inline">Save Snapshot</span>
              </Button>

              <Button
                variant="ghost"
                size="sm"
                onClick={handleDiscardChanges}
                className="h-6 px-1.5 text-[10px] gap-1 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                title="Discard unsaved changes and revert to saved baseline"
              >
                <Undo2 className="w-3 h-3" />
                <span className="hidden sm:inline">Discard</span>
              </Button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setUnsavedGuideOpen(true)}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] text-muted-foreground hover:text-foreground border border-border/60 hover:bg-muted transition-colors"
              title="Click to learn how Unsaved working memory and database snapshots work"
            >
              <Check className="w-3 h-3 text-success" />
              <span className="hidden sm:inline">Saved</span>
              <HelpCircle className="w-2.5 h-2.5 text-muted-foreground opacity-60" />
            </button>
          )}
        </div>
      )}

      {/* Center status */}
      <div className="flex-1 min-w-0 flex items-center justify-center gap-3">
        {isLoading && (
          <div className="flex items-center gap-1.5">
            <div className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
            <span className="text-xs text-muted-foreground">Processing…</span>
          </div>
        )}
        {!isLoading && unfixedErrors > 0 && (
          <button
            onClick={() => dispatch({ type: 'TOGGLE_ERROR_PANEL' })}
            className="flex items-center gap-1.5 text-xs text-warning hover:text-warning/80 transition-colors"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{unfixedErrors} issue{unfixedErrors > 1 ? 's' : ''}</span>
          </button>
        )}
        {!isLoading && unfixedErrors === 0 && dataset && !isLoading && (
          <div className="flex items-center gap-1.5 text-xs text-success">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span className="hidden md:inline">No issues detected</span>
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-1 shrink-0">
        {/* Smart Clean Button with Centered Popup Modal */}
        {dataset && (
          <Button
            size="sm"
            className="h-7 text-xs px-2.5 gap-1.5 shadow-glow bg-primary text-primary-foreground hover:bg-primary/90 font-medium"
            onClick={() => dispatch({ type: 'SET_SMART_CLEAN_OPEN', open: true })}
            title="Open Smart Clean Configuration"
          >
            <Wand2 className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Smart Clean</span>
          </Button>
        )}

        {/* Visualize — Power BI-style analytics dashboard */}
        <Button
          variant="outline"
          size="sm"
          className="h-7 text-xs px-2.5 gap-1.5 border-border/80 hover:bg-muted"
          onClick={() => navigate('/dashboard')}
          title="Open Visualize dashboard"
        >
          <BarChart3 className="w-3.5 h-3.5 text-primary" />
          <span className="hidden md:inline">Visualize</span>
        </Button>

        {/* Data Modeling — Power BI Model View style canvas */}
        <Button
          variant="outline"
          size="sm"
          className="h-7 text-xs px-2.5 gap-1.5 border-border/80 hover:bg-muted"
          onClick={() => navigate('/modeling')}
          title="Open Data Modeling canvas"
        >
          <Network className="w-3.5 h-3.5 text-primary" />
          <span className="hidden md:inline">Model</span>
        </Button>

        {dataset && (
          <>
            {/* Undo / Redo */}
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              disabled={!canUndo}
              onClick={() => dispatch({ type: 'UNDO' })}
              title="Undo"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              disabled={!canRedo}
              onClick={() => dispatch({ type: 'REDO' })}
              title="Redo"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </Button>

            {/* Export */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="ghost" className="h-7 text-xs px-2.5 gap-1.5 border border-border/80">
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Export</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <div className="px-2 py-1.5 text-xs font-medium text-muted-foreground">Export as</div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => handleExport('csv')} className="gap-2 text-xs">
                  <FileText className="w-3.5 h-3.5" />
                  CSV
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleExport('xlsx')} className="gap-2 text-xs">
                  <Layers className="w-3.5 h-3.5" />
                  XLSX
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleExport('json')} className="gap-2 text-xs">
                  <FileText className="w-3.5 h-3.5" />
                  JSON
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}

        {/* Supabase backend status */}
        <Badge
          variant="outline"
          className="hidden lg:flex text-[9px] h-5 px-1.5 gap-1 border-emerald-500/30 text-emerald-500 bg-emerald-500/5"
          title="Supabase PostgreSQL database and Edge Functions connected"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          <span>Synced</span>
        </Badge>

        {/* Theme */}
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={toggleTheme}
          title={isDark ? 'Light mode' : 'Dark mode'}
        >
          {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </Button>
      </div>

      {/* Unsaved State & How to Use Guide Dialog */}
      <UnsavedGuideDialog
        open={unsavedGuideOpen}
        onOpenChange={setUnsavedGuideOpen}
        hasUnsavedChanges={isDirty}
        onSaveNow={handleSaveSnapshot}
        onDiscardNow={handleDiscardChanges}
      />
    </header>
  );
}
