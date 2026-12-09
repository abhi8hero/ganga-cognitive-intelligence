import React, { useState } from 'react';
import {
  ArrowLeft, Sparkles, Wand2, Plus, LayoutGrid, ShieldCheck, Undo2, Redo2, Save,
  Download, FolderOpen, Loader2, CloudCheck, Cloud, ChevronDown, Table2, FileJson,
  FileCode2, FileSpreadsheet, Image as ImageIcon, Network,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import type { Dataset } from '@/types';

interface ModelToolbarProps {
  modelName: string;
  onRenameModel: (name: string) => void;
  datasets: Dataset[];
  tableCount: number;
  relationshipCount: number;
  issueCount: number;
  isAnalyzing: boolean;
  isSaving: boolean;
  isDirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onBack: () => void;
  onDetect: () => void;
  onGenerateModel: () => void;
  onAddTable: (datasetId: string) => void;
  onAutoArrange: () => void;
  onValidate: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => void;
  onOpenModels: () => void;
  onExport: (format: 'json' | 'sql' | 'csv' | 'svg' | 'png') => void;
}

export default function ModelToolbar({
  modelName,
  onRenameModel,
  datasets,
  tableCount,
  relationshipCount,
  issueCount,
  isAnalyzing,
  isSaving,
  isDirty,
  canUndo,
  canRedo,
  onBack,
  onDetect,
  onGenerateModel,
  onAddTable,
  onAutoArrange,
  onValidate,
  onUndo,
  onRedo,
  onSave,
  onOpenModels,
  onExport,
}: ModelToolbarProps) {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(modelName);

  const commitName = () => {
    const next = draftName.trim();
    if (next && next !== modelName) onRenameModel(next);
    setEditingName(false);
  };

  return (
    <div className="flex items-center gap-2 px-3 h-12 border-b border-border bg-card shrink-0 min-w-0">
      <Button
        variant="ghost"
        size="icon"
        className="h-7 w-7 shrink-0"
        onClick={onBack}
        title="Back to workspace"
      >
        <ArrowLeft className="w-4 h-4" />
      </Button>

      <div className="flex items-center gap-1.5 shrink-0">
        <Network className="w-4 h-4 text-primary" />
        <span className="text-xs font-semibold text-foreground hidden md:inline">Data Modeling</span>
      </div>

      <div className="w-px h-5 bg-border shrink-0" />

      {/* Model name */}
      <div className="flex items-center gap-1 min-w-0">
        {editingName ? (
          <input
            autoFocus
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitName();
              if (e.key === 'Escape') {
                setDraftName(modelName);
                setEditingName(false);
              }
            }}
            className="h-6 px-1.5 text-xs bg-background border border-primary rounded outline-none w-40"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraftName(modelName);
              setEditingName(true);
            }}
            className="text-xs font-medium text-foreground hover:text-primary truncate max-w-40 px-1 rounded hover:bg-muted"
            title="Rename model"
          >
            {modelName}
          </button>
        )}
        <Badge variant="outline" className="text-[9px] px-1.5 py-0 h-4 shrink-0">
          {tableCount} tables · {relationshipCount} rel
        </Badge>
        {isDirty ? (
          <span className="text-[10px] text-warning flex items-center gap-1 shrink-0">
            <Cloud className="w-3 h-3" /> Unsaved
          </span>
        ) : (
          <span className="text-[10px] text-success flex items-center gap-1 shrink-0">
            <CloudCheck className="w-3 h-3" /> Saved
          </span>
        )}
      </div>

      <div className="flex-1 min-w-0" />

      {/* Primary actions */}
      <div className="flex items-center gap-1 shrink-0">
        <Button
          size="sm"
          className="h-7 text-xs px-2.5 gap-1.5 shadow-glow"
          onClick={onDetect}
          disabled={isAnalyzing || tableCount < 2}
          title="Analyse every column and detect relationships automatically"
        >
          {isAnalyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
          <span className="hidden lg:inline">{isAnalyzing ? 'Analyzing…' : 'Auto Detect'}</span>
        </Button>

        <Button
          variant="outline"
          size="sm"
          className="h-7 text-xs px-2.5 gap-1.5"
          onClick={onGenerateModel}
          disabled={isAnalyzing || tableCount === 0}
          title="Generate a star schema from the available datasets"
        >
          <Wand2 className="w-3.5 h-3.5 text-primary" />
          <span className="hidden lg:inline">Generate Model</span>
        </Button>

        {/* Add table */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="h-7 text-xs px-2.5 gap-1.5" disabled={datasets.length === 0}>
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Add Table</span>
              <ChevronDown className="w-3 h-3 opacity-60" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64 max-h-80 overflow-y-auto">
            <DropdownMenuLabel className="text-[10px] text-muted-foreground">
              Available datasets ({datasets.length})
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {datasets.length === 0 && (
              <div className="px-2 py-3 text-xs text-muted-foreground">
                No datasets yet. Upload data in the workspace first.
              </div>
            )}
            {datasets.map((d) => (
              <DropdownMenuItem key={d.id} className="text-xs gap-2" onClick={() => onAddTable(d.id)}>
                <Table2 className="w-3.5 h-3.5 text-primary shrink-0" />
                <span className="truncate flex-1">{d.name}</span>
                <span className="text-[10px] text-muted-foreground shrink-0">{d.row_count.toLocaleString()}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={onAutoArrange}
          disabled={tableCount === 0}
          title="Auto arrange tables"
        >
          <LayoutGrid className="w-3.5 h-3.5" />
        </Button>

        <Button
          variant="ghost"
          size="sm"
          className={cn('h-7 text-xs px-2 gap-1.5', issueCount > 0 && 'text-warning')}
          onClick={onValidate}
          disabled={tableCount === 0}
          title="Validate the model"
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Validate</span>
          {issueCount > 0 && (
            <span className="text-[9px] font-data px-1 rounded bg-warning/15 text-warning">{issueCount}</span>
          )}
        </Button>

        <div className="w-px h-5 bg-border mx-0.5" />

        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onUndo} disabled={!canUndo} title="Undo">
          <Undo2 className="w-3.5 h-3.5" />
        </Button>
        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onRedo} disabled={!canRedo} title="Redo">
          <Redo2 className="w-3.5 h-3.5" />
        </Button>

        <Button
          variant="outline"
          size="sm"
          className="h-7 text-xs px-2.5 gap-1.5"
          onClick={onSave}
          disabled={isSaving}
          title="Save model to the database"
        >
          {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          <span className="hidden lg:inline">Save</span>
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-7 text-xs px-2 gap-1.5 border border-border/80">
              <Download className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Export</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel className="text-[10px] text-muted-foreground">Export model</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-xs gap-2" onClick={() => onExport('json')}>
              <FileJson className="w-3.5 h-3.5" /> JSON model definition
            </DropdownMenuItem>
            <DropdownMenuItem className="text-xs gap-2" onClick={() => onExport('sql')}>
              <FileCode2 className="w-3.5 h-3.5" /> SQL schema + constraints
            </DropdownMenuItem>
            <DropdownMenuItem className="text-xs gap-2" onClick={() => onExport('csv')}>
              <FileSpreadsheet className="w-3.5 h-3.5" /> Relationship report (CSV)
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-xs gap-2" onClick={() => onExport('svg')}>
              <ImageIcon className="w-3.5 h-3.5" /> Diagram (SVG)
            </DropdownMenuItem>
            <DropdownMenuItem className="text-xs gap-2" onClick={() => onExport('png')}>
              <ImageIcon className="w-3.5 h-3.5" /> Diagram (PNG)
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={onOpenModels}
          title="Manage models and versions"
        >
          <FolderOpen className="w-3.5 h-3.5" />
        </Button>
      </div>
    </div>
  );
}
