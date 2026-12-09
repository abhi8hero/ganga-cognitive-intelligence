import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Link2 } from 'lucide-react';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { Cardinality, CrossFilterDirection, ModelRelationship, ModelTable } from '@/types/modeling';
import { typeCompatibility } from '@/lib/relationshipDetector';

interface RelationshipDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tables: ModelTable[];
  relationships: ModelRelationship[];
  initial?: { fromTableId: string; fromColumn: string; toTableId: string; toColumn: string; cardinality?: Cardinality } | null;
  onSave: (relationship: Omit<ModelRelationship, 'id' | 'createdAt'>) => void;
}

export default function RelationshipDialog({
  open,
  onOpenChange,
  tables,
  relationships,
  initial,
  onSave,
}: RelationshipDialogProps) {
  const [fromTableId, setFromTableId] = useState('');
  const [fromColumn, setFromColumn] = useState('');
  const [toTableId, setToTableId] = useState('');
  const [toColumn, setToColumn] = useState('');
  const [cardinality, setCardinality] = useState<Cardinality>('1:N');
  const [direction, setDirection] = useState<CrossFilterDirection>('single');
  const [isActive, setIsActive] = useState(true);

  useEffect(() => {
    if (!open) return;
    const first = tables[0];
    const second = tables[1];
    setFromTableId(initial?.fromTableId || first?.id || '');
    setFromColumn(initial?.fromColumn || first?.columns[0]?.name || '');
    setToTableId(initial?.toTableId || second?.id || '');
    setToColumn(initial?.toColumn || second?.columns[0]?.name || '');
    setCardinality(initial?.cardinality ?? '1:N');
    setDirection('single');
    setIsActive(true);
  }, [open, initial, tables]);

  const fromTable = tables.find((t) => t.id === fromTableId);
  const toTable = tables.find((t) => t.id === toTableId);
  const fromCol = fromTable?.columns.find((c) => c.name === fromColumn);
  const toCol = toTable?.columns.find((c) => c.name === toColumn);

  const validation = useMemo(() => {
    if (!fromTable || !toTable || !fromCol || !toCol) {
      return { ok: false, message: 'Select a source and target column.' };
    }
    if (fromTable.id === toTable.id && fromColumn === toColumn) {
      return { ok: false, message: 'Source and target cannot be the same column.' };
    }
    const duplicate = relationships.some(
      (r) =>
        (r.fromTableId === fromTableId && r.fromColumn === fromColumn && r.toTableId === toTableId && r.toColumn === toColumn) ||
        (r.fromTableId === toTableId && r.fromColumn === toColumn && r.toTableId === fromTableId && r.toColumn === fromColumn)
    );
    if (duplicate) {
      return { ok: false, message: 'A relationship between these columns already exists.' };
    }
    const compat = typeCompatibility(fromCol.type, toCol.type);
    if (compat < 0.5) {
      return {
        ok: true,
        warning: `Type mismatch: ${fromCol.type} → ${toCol.type}. Matching rows may be missed.`,
      };
    }
    if (!fromCol.isUnique && !toCol.isUnique) {
      return {
        ok: true,
        warning: 'Neither column is unique — this will create a many-to-many relationship.',
      };
    }
    return { ok: true };
  }, [fromTable, toTable, fromCol, toCol, fromTableId, fromColumn, toTableId, toColumn, relationships]);

  const handleSave = () => {
    if (!validation.ok || !fromTable || !toTable || !fromCol || !toCol) return;
    onSave({
      fromTableId,
      fromColumn,
      toTableId,
      toColumn,
      cardinality,
      crossFilterDirection: direction,
      isActive,
      confidence: 100,
      matchPct: 0,
      method: 'manual',
      explanation: `Manually created relationship between ${fromTable.name}.${fromColumn} and ${toTable.name}.${toColumn}.`,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Link2 className="w-4 h-4 text-primary" /> Create relationship
          </DialogTitle>
          <DialogDescription className="text-xs">
            Connect a column in one table to a column in another. The relationship is validated before it is saved.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[10px] font-medium text-muted-foreground">Source table (one side)</label>
              <Select
                value={fromTableId}
                onValueChange={(v) => {
                  setFromTableId(v);
                  const t = tables.find((x) => x.id === v);
                  setFromColumn(t?.columns[0]?.name ?? '');
                }}
              >
                <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Select table" /></SelectTrigger>
                <SelectContent>
                  {tables.map((t) => (
                    <SelectItem key={t.id} value={t.id} className="text-xs">{t.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={fromColumn} onValueChange={setFromColumn}>
                <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Select column" /></SelectTrigger>
                <SelectContent>
                  {(fromTable?.columns ?? []).map((c) => (
                    <SelectItem key={c.name} value={c.name} className="text-xs">
                      {c.name} · {c.type}{c.isUnique ? ' · unique' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-medium text-muted-foreground">Target table (many side)</label>
              <Select
                value={toTableId}
                onValueChange={(v) => {
                  setToTableId(v);
                  const t = tables.find((x) => x.id === v);
                  setToColumn(t?.columns[0]?.name ?? '');
                }}
              >
                <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Select table" /></SelectTrigger>
                <SelectContent>
                  {tables.map((t) => (
                    <SelectItem key={t.id} value={t.id} className="text-xs">{t.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={toColumn} onValueChange={setToColumn}>
                <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Select column" /></SelectTrigger>
                <SelectContent>
                  {(toTable?.columns ?? []).map((c) => (
                    <SelectItem key={c.name} value={c.name} className="text-xs">
                      {c.name} · {c.type}{c.isUnique ? ' · unique' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[10px] font-medium text-muted-foreground">Cardinality</label>
              <Select value={cardinality} onValueChange={(v) => setCardinality(v as Cardinality)}>
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="1:1" className="text-xs">One to One (1:1)</SelectItem>
                  <SelectItem value="1:N" className="text-xs">One to Many (1:N)</SelectItem>
                  <SelectItem value="N:1" className="text-xs">Many to One (N:1)</SelectItem>
                  <SelectItem value="N:M" className="text-xs">Many to Many (N:M)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] font-medium text-muted-foreground">Cross-filter direction</label>
              <Select value={direction} onValueChange={(v) => setDirection(v as CrossFilterDirection)}>
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="single" className="text-xs">Single direction</SelectItem>
                  <SelectItem value="both" className="text-xs">Both directions</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex items-center justify-between rounded border border-border px-2 py-1.5">
            <span className="text-[11px]">Active relationship</span>
            <Switch checked={isActive} onCheckedChange={setIsActive} />
          </div>

          <div
            className={`flex items-start gap-1.5 rounded border p-2 text-[10px] ${
              !validation.ok
                ? 'border-destructive/40 bg-destructive/10 text-destructive'
                : validation.warning
                  ? 'border-warning/40 bg-warning/10 text-warning'
                  : 'border-success/40 bg-success/10 text-success'
            }`}
          >
            {!validation.ok || validation.warning ? (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            )}
            <span className="text-pretty">
              {!validation.ok ? validation.message : validation.warning ?? 'Relationship is valid and ready to save.'}
            </span>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button size="sm" onClick={handleSave} disabled={!validation.ok}>Create relationship</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
