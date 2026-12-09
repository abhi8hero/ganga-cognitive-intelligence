import React, { useMemo, useState } from 'react';
import {
  Search, ChevronDown, ChevronRight, Table2, KeyRound, Link2, Fingerprint, Plus,
  Check, X, Sparkles, Bot, Loader2, AlertTriangle, Info, CircleAlert, Wand2, Database,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { Dataset } from '@/types';
import type { AssistantInsight, ModelTable, RelationshipSuggestion } from '@/types/modeling';

type SidebarTab = 'datasets' | 'suggestions' | 'assistant';

interface ModelSidebarProps {
  datasets: Dataset[];
  tables: ModelTable[];
  suggestions: RelationshipSuggestion[];
  insights: AssistantInsight[];
  isAnalyzing: boolean;
  isAssistantBusy: boolean;
  onAddTable: (datasetId: string) => void;
  onFocusTable: (tableId: string) => void;
  onAcceptSuggestion: (id: string) => void;
  onRejectSuggestion: (id: string) => void;
  onReviewSuggestion: (id: string) => void;
  onAcceptAllHighConfidence: () => void;
  onRunAssistant: (request: 'analyze' | 'connect' | 'explain' | 'missing' | 'fact-dim' | 'star' | 'bridge' | 'problems' | 'optimize') => void;
  onInsightAction: (action: string) => void;
}

const SEVERITY_ICON = {
  error: <CircleAlert className="w-3.5 h-3.5 text-destructive shrink-0" />,
  warning: <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0" />,
  info: <Info className="w-3.5 h-3.5 text-primary shrink-0" />,
};

const ASSISTANT_ACTIONS: { key: 'analyze' | 'connect' | 'explain' | 'missing' | 'fact-dim' | 'star' | 'bridge' | 'problems' | 'optimize'; label: string }[] = [
  { key: 'analyze', label: 'Analyze all datasets' },
  { key: 'connect', label: 'Auto-connect related tables' },
  { key: 'explain', label: 'Explain existing relationships' },
  { key: 'missing', label: 'Identify missing relationships' },
  { key: 'fact-dim', label: 'Detect fact & dimension tables' },
  { key: 'star', label: 'Recommend a star schema' },
  { key: 'bridge', label: 'Suggest bridge tables' },
  { key: 'problems', label: 'Identify modeling problems' },
  { key: 'optimize', label: 'Recommend an optimized model' },
];

export default function ModelSidebar({
  datasets,
  tables,
  suggestions,
  insights,
  isAnalyzing,
  isAssistantBusy,
  onAddTable,
  onFocusTable,
  onAcceptSuggestion,
  onRejectSuggestion,
  onReviewSuggestion,
  onAcceptAllHighConfidence,
  onRunAssistant,
  onInsightAction,
}: ModelSidebarProps) {
  const [tab, setTab] = useState<SidebarTab>('datasets');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const tableById = useMemo(() => new Map(tables.map((t) => [t.id, t])), [tables]);
  const pending = suggestions.filter((s) => s.status === 'pending');

  const filtered = datasets.filter((d) => d.name.toLowerCase().includes(query.toLowerCase()));

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <aside className="w-64 shrink-0 border-r border-border bg-card flex flex-col min-h-0">
      {/* Tabs */}
      <div className="flex border-b border-border shrink-0">
        {([
          { key: 'datasets', label: 'Datasets', icon: Database },
          { key: 'suggestions', label: 'Suggestions', icon: Sparkles },
          { key: 'assistant', label: 'Assistant', icon: Bot },
        ] as const).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              'flex-1 flex items-center justify-center gap-1 py-2 text-[11px] font-medium border-b-2 transition-colors',
              tab === key
                ? 'border-b-primary text-primary bg-primary/5'
                : 'border-b-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            <Icon className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">{label}</span>
            {key === 'suggestions' && pending.length > 0 && (
              <span className="text-[9px] px-1 rounded bg-primary/15 text-primary font-data">{pending.length}</span>
            )}
          </button>
        ))}
      </div>

      {tab === 'datasets' && (
        <>
          <div className="p-2 border-b border-border shrink-0">
            <div className="relative">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search datasets…"
                className="h-7 pl-7 text-xs"
              />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto min-h-0">
            {filtered.length === 0 && (
              <p className="px-3 py-6 text-xs text-muted-foreground text-center">
                {datasets.length === 0
                  ? 'No datasets available. Upload data in the workspace first.'
                  : 'No datasets match your search.'}
              </p>
            )}
            {filtered.map((dataset) => {
              const inModel = tableById.has(dataset.id);
              const isOpen = expanded.has(dataset.id);
              const modelTable = tableById.get(dataset.id);
              return (
                <div
                  key={dataset.id}
                  className="border-b border-border/60"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/adcp-dataset', dataset.id);
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                >
                  <div className="flex items-center gap-1 px-2 py-1.5 hover:bg-muted/50">
                    <button
                      type="button"
                      onClick={() => toggle(dataset.id)}
                      className="text-muted-foreground hover:text-foreground shrink-0"
                      aria-label={isOpen ? 'Collapse' : 'Expand'}
                    >
                      {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    </button>
                    <Table2 className="w-3.5 h-3.5 text-primary shrink-0" />
                    <button
                      type="button"
                      onClick={() => (inModel ? onFocusTable(dataset.id) : onAddTable(dataset.id))}
                      className="flex-1 min-w-0 text-left"
                      title={inModel ? 'Focus table on canvas' : 'Add table to model'}
                    >
                      <span className="block text-[11px] font-medium truncate">{dataset.name}</span>
                      <span className="block text-[9px] text-muted-foreground">
                        {dataset.row_count.toLocaleString()} rows · {dataset.column_count} cols
                      </span>
                    </button>
                    {inModel ? (
                      <Badge variant="outline" className="text-[8px] px-1 py-0 h-4 border-success/40 text-success shrink-0">
                        In model
                      </Badge>
                    ) : (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-5 w-5 shrink-0"
                        onClick={() => onAddTable(dataset.id)}
                        title="Add to model"
                      >
                        <Plus className="w-3 h-3" />
                      </Button>
                    )}
                  </div>
                  {isOpen && (
                    <div className="pb-1">
                      {(modelTable?.columns ?? dataset.schema_info).map((col) => {
                        const modelCol = modelTable?.columns.find((c) => c.name === col.name);
                        const role = modelCol?.keyRole ?? 'none';
                        return (
                          <div key={col.name} className="flex items-center gap-1.5 pl-8 pr-2 py-0.5">
                            {role === 'primary' ? (
                              <KeyRound className="w-2.5 h-2.5 text-warning shrink-0" />
                            ) : role === 'foreign' ? (
                              <Link2 className="w-2.5 h-2.5 text-primary shrink-0" />
                            ) : modelCol?.isUnique ? (
                              <Fingerprint className="w-2.5 h-2.5 text-success shrink-0" />
                            ) : (
                              <span className="w-2.5 h-2.5 shrink-0" />
                            )}
                            <span className="text-[10px] font-data truncate flex-1 min-w-0">{col.name}</span>
                            <span className="text-[8px] text-muted-foreground uppercase shrink-0">{col.type.slice(0, 3)}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="p-2 border-t border-border text-[9px] text-muted-foreground shrink-0">
            Drag a dataset onto the canvas to place it manually.
          </div>
        </>
      )}

      {tab === 'suggestions' && (
        <>
          <div className="flex items-center justify-between px-2 py-1.5 border-b border-border shrink-0">
            <span className="text-[10px] text-muted-foreground">
              {pending.length} pending · {suggestions.length} total
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="h-6 text-[10px] px-1.5 gap-1"
              onClick={onAcceptAllHighConfidence}
              disabled={pending.filter((s) => s.confidence >= 80).length === 0}
              title="Accept every suggestion with 80%+ confidence"
            >
              <Check className="w-3 h-3" /> Accept 80%+
            </Button>
          </div>
          <div className="flex-1 overflow-y-auto min-h-0">
            {isAnalyzing && (
              <div className="flex items-center gap-2 px-3 py-4 text-xs text-muted-foreground">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Analysing column value domains…
              </div>
            )}
            {!isAnalyzing && suggestions.length === 0 && (
              <div className="px-3 py-6 text-center">
                <Sparkles className="w-6 h-6 text-muted-foreground mx-auto mb-2" />
                <p className="text-xs text-muted-foreground text-pretty">
                  No suggestions yet. Add at least two tables, then run Auto Detect.
                </p>
              </div>
            )}
            {suggestions.map((s) => (
              <div
                key={s.id}
                className={cn(
                  'px-2 py-2 border-b border-border/60',
                  s.status === 'rejected' && 'opacity-50',
                  s.status === 'accepted' && 'bg-success/5'
                )}
              >
                <div className="flex items-center gap-1 mb-1">
                  <span className="text-[10px] font-medium truncate flex-1 min-w-0">
                    {s.fromTableName}.{s.fromColumn}
                  </span>
                  <span className="text-[9px] text-muted-foreground shrink-0">→</span>
                  <span className="text-[10px] font-medium truncate flex-1 min-w-0 text-right">
                    {s.toTableName}.{s.toColumn}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 mb-1">
                  <Badge variant="outline" className="text-[8px] px-1 py-0 h-4 font-data">{s.cardinality}</Badge>
                  <div className="flex-1 h-1 rounded-full bg-muted overflow-hidden">
                    <div
                      className={cn('h-full', s.confidence >= 80 ? 'bg-success' : s.confidence >= 60 ? 'bg-warning' : 'bg-muted-foreground')}
                      style={{ width: `${s.confidence}%` }}
                    />
                  </div>
                  <span className="text-[9px] font-data text-muted-foreground shrink-0">{s.confidence}%</span>
                </div>
                <p className="text-[9px] text-muted-foreground line-clamp-2 mb-1.5">{s.explanation}</p>
                {s.status === 'pending' ? (
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      className="h-5 text-[9px] px-1.5 gap-0.5 flex-1"
                      onClick={() => onAcceptSuggestion(s.id)}
                    >
                      <Check className="w-2.5 h-2.5" /> Accept
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-5 text-[9px] px-1.5 gap-0.5 flex-1"
                      onClick={() => onReviewSuggestion(s.id)}
                    >
                      Review
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-5 text-[9px] px-1.5 gap-0.5 text-destructive hover:text-destructive"
                      onClick={() => onRejectSuggestion(s.id)}
                    >
                      <X className="w-2.5 h-2.5" />
                    </Button>
                  </div>
                ) : (
                  <span className={cn('text-[9px] font-medium', s.status === 'accepted' ? 'text-success' : 'text-muted-foreground')}>
                    {s.status === 'accepted' ? 'Accepted' : 'Rejected'}
                  </span>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {tab === 'assistant' && (
        <>
          <div className="p-2 border-b border-border shrink-0">
            <div className="flex items-center gap-1.5 mb-1.5">
              <Bot className="w-3.5 h-3.5 text-primary" />
              <span className="text-[11px] font-semibold">Modeling Assistant</span>
            </div>
            <p className="text-[9px] text-muted-foreground text-pretty">
              Understands your schemas and profiles. Validation stays deterministic.
            </p>
          </div>
          <div className="p-2 border-b border-border shrink-0 max-h-44 overflow-y-auto">
            <div className="grid grid-cols-1 gap-1">
              {ASSISTANT_ACTIONS.map((a) => (
                <button
                  key={a.key}
                  type="button"
                  onClick={() => onRunAssistant(a.key)}
                  disabled={isAssistantBusy}
                  className="text-left text-[10px] px-2 py-1 rounded border border-border hover:border-primary/50 hover:bg-primary/5 transition-colors disabled:opacity-50"
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex-1 overflow-y-auto min-h-0 p-2 space-y-2">
            {isAssistantBusy && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Thinking…
              </div>
            )}
            {!isAssistantBusy && insights.length === 0 && (
              <p className="text-[10px] text-muted-foreground text-center py-4 text-pretty">
                Pick an action above to analyse the model.
              </p>
            )}
            {insights.map((insight) => (
              <div key={insight.id} className="rounded border border-border bg-background/60 p-2">
                <div className="flex items-start gap-1.5">
                  {SEVERITY_ICON[insight.severity]}
                  <p className="text-[10px] font-medium flex-1 min-w-0 text-pretty">{insight.title}</p>
                </div>
                <p className="text-[9px] text-muted-foreground mt-1 whitespace-pre-line text-pretty">
                  {insight.detail}
                </p>
                {insight.actionLabel && insight.actionType && insight.actionType !== 'none' && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-5 text-[9px] px-1.5 mt-1.5 gap-1"
                    onClick={() => onInsightAction(insight.actionType!)}
                  >
                    <Wand2 className="w-2.5 h-2.5" /> {insight.actionLabel}
                  </Button>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </aside>
  );
}
