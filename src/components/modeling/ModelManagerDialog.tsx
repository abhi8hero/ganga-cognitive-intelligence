import React, { useState } from 'react';
import {
  FolderOpen, Plus, Copy, Trash2, History, RotateCcw, Loader2, Check, Pencil,
} from 'lucide-react';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { DataModel, ModelVersion } from '@/types/modeling';

interface ModelManagerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  models: DataModel[];
  currentModelId: string | null;
  versions: ModelVersion[];
  isLoadingVersions: boolean;
  onOpenModel: (model: DataModel) => void;
  onCreateModel: () => void;
  onRenameModel: (model: DataModel, name: string) => void;
  onDuplicateModel: (model: DataModel) => void;
  onDeleteModel: (model: DataModel) => void;
  onLoadVersions: (modelId: string) => void;
  onSaveVersion: () => void;
  onRestoreVersion: (version: ModelVersion) => void;
}

export default function ModelManagerDialog({
  open,
  onOpenChange,
  models,
  currentModelId,
  versions,
  isLoadingVersions,
  onOpenModel,
  onCreateModel,
  onRenameModel,
  onDuplicateModel,
  onDeleteModel,
  onLoadVersions,
  onSaveVersion,
  onRestoreVersion,
}: ModelManagerDialogProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-2xl max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <FolderOpen className="w-4 h-4 text-primary" /> Data models
          </DialogTitle>
          <DialogDescription className="text-xs">
            Open, rename, duplicate or delete saved models. Every save can be captured as a restorable version.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] text-muted-foreground">{models.length} saved model(s)</span>
          <Button size="sm" className="h-7 text-xs gap-1" onClick={onCreateModel}>
            <Plus className="w-3.5 h-3.5" /> New model
          </Button>
        </div>

        <div className="space-y-1.5 max-h-64 overflow-y-auto">
          {models.length === 0 && (
            <p className="text-xs text-muted-foreground text-center py-6">
              No saved models yet. Build a model on the canvas and press Save.
            </p>
          )}
          {models.map((model) => (
            <div
              key={model.id}
              className={cn(
                'flex items-center gap-2 rounded border px-2 py-1.5',
                model.id === currentModelId ? 'border-primary/50 bg-primary/5' : 'border-border'
              )}
            >
              {renamingId === model.id ? (
                <input
                  autoFocus
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onBlur={() => {
                    if (draft.trim()) onRenameModel(model, draft.trim());
                    setRenamingId(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      if (draft.trim()) onRenameModel(model, draft.trim());
                      setRenamingId(null);
                    }
                    if (e.key === 'Escape') setRenamingId(null);
                  }}
                  className="flex-1 min-w-0 h-6 px-1.5 text-xs bg-background border border-primary rounded outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenModel(model)}
                  className="flex-1 min-w-0 text-left"
                >
                  <span className="block text-xs font-medium truncate">{model.name}</span>
                  <span className="block text-[9px] text-muted-foreground">
                    {model.tables.length} tables · {model.relationships.length} relationships · v{model.version}
                  </span>
                </button>
              )}
              {model.id === currentModelId && (
                <Badge variant="outline" className="text-[8px] px-1 py-0 h-4 border-primary/40 text-primary shrink-0">
                  <Check className="w-2.5 h-2.5 mr-0.5" /> Open
                </Badge>
              )}
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 shrink-0"
                onClick={() => {
                  setRenamingId(model.id);
                  setDraft(model.name);
                }}
                title="Rename"
              >
                <Pencil className="w-3 h-3" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 shrink-0"
                onClick={() => onDuplicateModel(model)}
                title="Duplicate"
              >
                <Copy className="w-3 h-3" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 shrink-0"
                onClick={() => onLoadVersions(model.id)}
                title="Version history"
              >
                <History className="w-3 h-3" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 shrink-0 text-destructive hover:text-destructive"
                onClick={() => onDeleteModel(model)}
                title="Delete"
              >
                <Trash2 className="w-3 h-3" />
              </Button>
            </div>
          ))}
        </div>

        <div className="mt-3 border-t border-border pt-2">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-medium flex items-center gap-1">
              <History className="w-3.5 h-3.5 text-primary" /> Version history
            </span>
            <Button
              variant="outline"
              size="sm"
              className="h-6 text-[10px] px-1.5"
              onClick={onSaveVersion}
              disabled={!currentModelId}
            >
              Save current as version
            </Button>
          </div>
          {isLoadingVersions ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading versions…
            </div>
          ) : versions.length === 0 ? (
            <p className="text-[10px] text-muted-foreground py-2">
              No versions captured yet. Save a version to create a restore point.
            </p>
          ) : (
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {versions.map((v) => (
                <div key={v.id} className="flex items-center gap-2 rounded border border-border px-2 py-1">
                  <div className="flex-1 min-w-0">
                    <span className="block text-[10px] font-medium truncate">{v.label}</span>
                    <span className="block text-[9px] text-muted-foreground">
                      v{v.version} · {new Date(v.createdAt).toLocaleString()} · {v.snapshot.tables.length} tables
                    </span>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-6 text-[10px] px-1.5 gap-1 shrink-0"
                    onClick={() => onRestoreVersion(v)}
                  >
                    <RotateCcw className="w-3 h-3" /> Restore
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
