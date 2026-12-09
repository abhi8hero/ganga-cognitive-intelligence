import React from 'react';
import {
  Table2, KeyRound, Link2, Fingerprint, Trash2, Plus, ShieldCheck, AlertTriangle,
  CircleAlert, Info, ArrowRight, ArrowLeftRight, Power,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import type {
  Cardinality,
  CrossFilterDirection,
  KeyRole,
  ModelRelationship,
  ModelTable,
  ValidationIssue,
} from '@/types/modeling';
import { summarizeIssues } from '@/lib/modelValidator';

interface PropertiesPanelProps {
  tables: ModelTable[];
  relationships: ModelRelationship[];
  issues: ValidationIssue[];
  selectedTableId: string | null;
  selectedColumn: string | null;
  selectedRelationshipId: string | null;
  onUpdateRelationship: (id: string, patch: Partial<ModelRelationship>) => void;
  onDeleteRelationship: (id: string) => void;
  onUpdateColumnRole: (tableId: string, column: string, role: KeyRole) => void;
  onRemoveTable: (tableId: string) => void;
  onFocusIssue: (issue: ValidationIssue) => void;
  onOpenManualRelationship: () => void;
}

const SEVERITY_STYLE = {
  error: { icon: CircleAlert, cls: 'text-destructive', bg: 'bg-destructive/10 border-destructive/30' },
  warning: { icon: AlertTriangle, cls: 'text-warning', bg: 'bg-warning/10 border-warning/30' },
  info: { icon: Info, cls: 'text-primary', bg: 'bg-primary/10 border-primary/30' },
};

function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="border-b border-border">
      <div className="flex items-center justify-between px-3 py-1.5 bg-muted/40">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{title}</span>
        {action}
      </div>
      <div className="px-3 py-2">{children}</div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 py-0.5">
      <span className="text-[10px] text-muted-foreground shrink-0">{label}</span>
      <span className="text-[10px] font-data text-foreground truncate text-right min-w-0">{value}</span>
    </div>
  );
}

export default function PropertiesPanel({
  tables,
  relationships,
  issues,
  selectedTableId,
  selectedColumn,
  selectedRelationshipId,
  onUpdateRelationship,
  onDeleteRelationship,
  onUpdateColumnRole,
  onRemoveTable,
  onFocusIssue,
  onOpenManualRelationship,
}: PropertiesPanelProps) {
  const table = tables.find((t) => t.id === selectedTableId) ?? null;
  const column = table?.columns.find((c) => c.name === selectedColumn) ?? null;
  const relationship = relationships.find((r) => r.id === selectedRelationshipId) ?? null;
  const summary = summarizeIssues(issues);

  const relFromTable = relationship ? tables.find((t) => t.id === relationship.fromTableId) : null;
  const relToTable = relationship ? tables.find((t) => t.id === relationship.toTableId) : null;

  return (
    <aside className="w-72 shrink-0 border-l border-border bg-card flex flex-col min-h-0">
      <div className="px-3 py-2 border-b border-border shrink-0 flex items-center justify-between">
        <span className="text-xs font-semibold">Properties</span>
        <Button
          variant="outline"
          size="sm"
          className="h-6 text-[10px] px-1.5 gap-1"
          onClick={onOpenManualRelationship}
          disabled={tables.length < 2}
        >
          <Plus className="w-3 h-3" /> Relationship
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto min-h-0">
        {/* Relationship */}
        {relationship && (
          <Section
            title="Relationship"
            action={
              <button
                type="button"
                onClick={() => onDeleteRelationship(relationship.id)}
                className="text-destructive hover:text-destructive/80"
                title="Delete relationship"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            }
          >
            <div className="flex items-center gap-1 mb-2 text-[10px] font-data">
              <span className="truncate flex-1 min-w-0 text-right">
                {relFromTable?.name}.{relationship.fromColumn}
              </span>
              <ArrowRight className="w-3 h-3 text-primary shrink-0" />
              <span className="truncate flex-1 min-w-0">
                {relToTable?.name}.{relationship.toColumn}
              </span>
            </div>

            <div className="space-y-2">
              <div>
                <label className="text-[9px] text-muted-foreground block mb-0.5">Cardinality</label>
                <Select
                  value={relationship.cardinality}
                  onValueChange={(v) => onUpdateRelationship(relationship.id, { cardinality: v as Cardinality })}
                >
                  <SelectTrigger className="h-7 text-[10px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1:1" className="text-xs">One to One (1:1)</SelectItem>
                    <SelectItem value="1:N" className="text-xs">One to Many (1:N)</SelectItem>
                    <SelectItem value="N:1" className="text-xs">Many to One (N:1)</SelectItem>
                    <SelectItem value="N:M" className="text-xs">Many to Many (N:M)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label className="text-[9px] text-muted-foreground block mb-0.5">Cross-filter direction</label>
                <Select
                  value={relationship.crossFilterDirection}
                  onValueChange={(v) =>
                    onUpdateRelationship(relationship.id, { crossFilterDirection: v as CrossFilterDirection })
                  }
                >
                  <SelectTrigger className="h-7 text-[10px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="single" className="text-xs">Single direction</SelectItem>
                    <SelectItem value="both" className="text-xs">Both directions</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                  <Power className="w-3 h-3" /> Active
                </span>
                <Switch
                  checked={relationship.isActive}
                  onCheckedChange={(checked) => onUpdateRelationship(relationship.id, { isActive: checked })}
                  className="scale-75 origin-right"
                />
              </div>

              <div className="rounded border border-border bg-background/60 p-1.5 space-y-0.5">
                <Row label="Confidence" value={`${relationship.confidence}%`} />
                <Row label="Value match" value={`${relationship.matchPct.toFixed(1)}%`} />
                <Row label="Detected by" value={relationship.method} />
              </div>
              <p className="text-[9px] text-muted-foreground text-pretty">{relationship.explanation}</p>
            </div>
          </Section>
        )}

        {/* Column */}
        {table && column && (
          <Section title="Column">
            <div className="flex items-center gap-1.5 mb-1.5">
              {column.keyRole === 'primary' ? (
                <KeyRound className="w-3.5 h-3.5 text-warning" />
              ) : column.keyRole === 'foreign' ? (
                <Link2 className="w-3.5 h-3.5 text-primary" />
              ) : column.isUnique ? (
                <Fingerprint className="w-3.5 h-3.5 text-success" />
              ) : (
                <span className="w-3.5 h-3.5" />
              )}
              <span className="text-[11px] font-semibold font-data truncate">{column.name}</span>
            </div>
            <Row label="Table" value={table.name} />
            <Row label="Data type" value={column.type} />
            <Row label="Distinct values" value={column.distinctCount.toLocaleString()} />
            <Row label="Null values" value={column.nullCount.toLocaleString()} />
            <Row label="Unique" value={column.isUnique ? 'Yes' : 'No'} />
            <Row label="Nullable" value={column.nullable ? 'Yes' : 'No'} />
            <div className="mt-2">
              <label className="text-[9px] text-muted-foreground block mb-0.5">Key classification</label>
              <Select
                value={column.keyRole}
                onValueChange={(v) => onUpdateColumnRole(table.id, column.name, v as KeyRole)}
              >
                <SelectTrigger className="h-7 text-[10px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="primary" className="text-xs">Primary Key (PK)</SelectItem>
                  <SelectItem value="foreign" className="text-xs">Foreign Key (FK)</SelectItem>
                  <SelectItem value="unique" className="text-xs">Unique Column</SelectItem>
                  <SelectItem value="none" className="text-xs">Attribute</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {column.sampleValues.length > 0 && (
              <div className="mt-2">
                <span className="text-[9px] text-muted-foreground">Sample values</span>
                <div className="flex flex-wrap gap-1 mt-0.5">
                  {column.sampleValues.slice(0, 4).map((v, i) => (
                    <span key={i} className="text-[9px] font-data px-1 py-0.5 rounded bg-muted text-muted-foreground truncate max-w-full">
                      {v}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </Section>
        )}

        {/* Table */}
        {table && (
          <Section
            title="Table"
            action={
              <button
                type="button"
                onClick={() => onRemoveTable(table.id)}
                className="text-destructive hover:text-destructive/80"
                title="Remove table from model"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            }
          >
            <div className="flex items-center gap-1.5 mb-1.5">
              <Table2 className="w-3.5 h-3.5 text-primary" />
              <span className="text-[11px] font-semibold truncate">{table.name}</span>
              <Badge variant="outline" className="text-[8px] px-1 py-0 h-4 ml-auto">{table.role}</Badge>
            </div>
            <Row label="Rows" value={table.rowCount.toLocaleString()} />
            <Row label="Columns" value={table.columns.length} />
            <Row label="Primary keys" value={table.columns.filter((c) => c.keyRole === 'primary').length} />
            <Row label="Foreign keys" value={table.columns.filter((c) => c.keyRole === 'foreign').length} />
            <Row
              label="Relationships"
              value={relationships.filter((r) => r.fromTableId === table.id || r.toTableId === table.id).length}
            />
            <Row label="Position" value={`${Math.round(table.x)}, ${Math.round(table.y)}`} />
          </Section>
        )}

        {/* Validation */}
        <Section
          title="Validation"
          action={
            <div className="flex items-center gap-1">
              {summary.errors > 0 && <span className="text-[9px] text-destructive font-data">{summary.errors}E</span>}
              {summary.warnings > 0 && <span className="text-[9px] text-warning font-data">{summary.warnings}W</span>}
              {summary.infos > 0 && <span className="text-[9px] text-primary font-data">{summary.infos}I</span>}
            </div>
          }
        >
          {issues.length === 0 ? (
            <div className="flex items-center gap-1.5 text-[10px] text-success">
              <ShieldCheck className="w-3.5 h-3.5" /> No modeling problems detected
            </div>
          ) : (
            <div className="space-y-1.5">
              {issues.slice(0, 20).map((issue) => {
                const style = SEVERITY_STYLE[issue.severity];
                const Icon = style.icon;
                return (
                  <button
                    key={issue.id}
                    type="button"
                    onClick={() => onFocusIssue(issue)}
                    className={cn('w-full text-left rounded border p-1.5 hover:brightness-110 transition-all', style.bg)}
                  >
                    <div className="flex items-start gap-1">
                      <Icon className={cn('w-3 h-3 shrink-0 mt-0.5', style.cls)} />
                      <span className="text-[9px] font-medium flex-1 min-w-0 text-pretty">{issue.title}</span>
                    </div>
                    <p className="text-[8px] text-muted-foreground mt-0.5 line-clamp-2 text-pretty">{issue.description}</p>
                    <p className="text-[8px] text-foreground/70 mt-0.5 line-clamp-2 text-pretty">
                      Fix: {issue.recommendation}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </Section>

        {!table && !relationship && (
          <div className="px-3 py-6 text-center">
            <ArrowLeftRight className="w-6 h-6 text-muted-foreground mx-auto mb-2" />
            <p className="text-[10px] text-muted-foreground text-pretty">
              Select a table, column or relationship on the canvas to inspect and configure it.
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
