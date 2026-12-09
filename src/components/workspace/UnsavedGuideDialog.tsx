import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import {
  Database,
  CloudUpload,
  RotateCcw,
  Sparkles,
  ShieldCheck,
  Zap,
  HelpCircle,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

interface UnsavedGuideDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaveNow?: () => void;
  onDiscardNow?: () => void;
  hasUnsavedChanges: boolean;
}

export default function UnsavedGuideDialog({
  open,
  onOpenChange,
  onSaveNow,
  onDiscardNow,
  hasUnsavedChanges,
}: UnsavedGuideDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-2xl bg-card border-border shadow-2xl p-6">
        <DialogHeader className="space-y-1.5 border-b border-border/80 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-primary/10 text-primary border border-primary/20">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-lg font-bold text-foreground flex items-center gap-2">
                Understanding "Unsaved" State & How to Use It
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                How in-memory speed, undo history, and permanent Supabase database snapshots work together in ADCP.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Current State Banner */}
        <div className={`p-3.5 rounded-lg border text-xs flex items-center justify-between gap-3 ${
          hasUnsavedChanges
            ? 'bg-warning/10 border-warning/30 text-warning-foreground'
            : 'bg-success/10 border-success/30 text-success-foreground'
        }`}>
          <div className="flex items-center gap-2.5 min-w-0">
            {hasUnsavedChanges ? (
              <AlertTriangle className="w-4 h-4 text-warning shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
            )}
            <div>
              <span className="font-semibold text-foreground">
                Current Status: {hasUnsavedChanges ? 'Unsaved Modifications Active' : 'All Changes Saved to Database'}
              </span>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {hasUnsavedChanges
                  ? 'You have edits in working memory. They are cached locally and ready to be saved as an immutable snapshot.'
                  : 'Your working dataset matches the saved version in Supabase PostgreSQL.'}
              </p>
            </div>
          </div>
          {hasUnsavedChanges && onSaveNow && (
            <Button
              size="sm"
              onClick={() => {
                onSaveNow();
                onOpenChange(false);
              }}
              className="h-7 text-xs px-2.5 shrink-0 bg-primary text-primary-foreground gap-1.5 shadow-sm"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              Save Now
            </Button>
          )}
        </div>

        {/* 4 Core Concepts Explained */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 py-2">
          {/* Card 1 */}
          <div className="p-3.5 rounded-lg border border-border/80 bg-muted/30 space-y-2">
            <div className="flex items-center gap-2 text-foreground font-semibold text-xs">
              <Zap className="w-4 h-4 text-primary" />
              <span>1. Why Working Memory is "Unsaved"</span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              When you edit cells, apply DAX formulas, or run cleaning transformations, updates happen instantly in browser memory. This guarantees smooth <strong>60 FPS editing</strong> without waiting for network latency on every cell touch.
            </p>
          </div>

          {/* Card 2 */}
          <div className="p-3.5 rounded-lg border border-border/80 bg-muted/30 space-y-2">
            <div className="flex items-center gap-2 text-foreground font-semibold text-xs">
              <RotateCcw className="w-4 h-4 text-primary" />
              <span>2. Multi-Level Undo / Redo</span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              While in the unsaved working state, you have full multi-level <kbd className="px-1 py-0.5 text-[10px] bg-background border rounded">Ctrl+Z</kbd> (Undo) and <kbd className="px-1 py-0.5 text-[10px] bg-background border rounded">Ctrl+Y</kbd> (Redo) history across all changes before finalizing them.
            </p>
          </div>

          {/* Card 3 */}
          <div className="p-3.5 rounded-lg border border-border/80 bg-muted/30 space-y-2">
            <div className="flex items-center gap-2 text-foreground font-semibold text-xs">
              <CloudUpload className="w-4 h-4 text-success" />
              <span>3. How to Save a Snapshot</span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Click <strong>"Save Snapshot"</strong> in the top bar. This commits your current dataset, schema definitions, and cleaning logs permanently to Supabase PostgreSQL, creating an immutable version baseline you can audit anytime.
            </p>
          </div>

          {/* Card 4 */}
          <div className="p-3.5 rounded-lg border border-border/80 bg-muted/30 space-y-2">
            <div className="flex items-center gap-2 text-foreground font-semibold text-xs">
              <ShieldCheck className="w-4 h-4 text-warning" />
              <span>4. Discarding or Reverting Edits</span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Made an experimental change you don&apos;t want? Click <strong>"Discard Changes"</strong>. ADCP safely rolls your dataset back to the latest saved database version without affecting previous snapshots.
            </p>
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-between border-t border-border/80 pt-4 mt-1">
          <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-primary" />
            <span>Browser refreshes automatically rehydrate your working session.</span>
          </div>

          <div className="flex items-center gap-2">
            {hasUnsavedChanges && onDiscardNow && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  onDiscardNow();
                  onOpenChange(false);
                }}
                className="h-8 text-xs text-destructive hover:bg-destructive/10 border-destructive/30"
              >
                Discard Changes
              </Button>
            )}
            <Button
              variant="default"
              size="sm"
              onClick={() => onOpenChange(false)}
              className="h-8 text-xs px-4"
            >
              Got it
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
