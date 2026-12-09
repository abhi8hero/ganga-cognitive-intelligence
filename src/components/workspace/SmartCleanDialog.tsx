import React, { useEffect, useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { useWorkspace } from '@/contexts/WorkspaceContext';
import {
  smartCleanService,
  type SmartCleanAnalysisResult,
  type CleanPreviewSample,
  type CustomRule,
} from '@/services/smartCleanService';
import { databaseService } from '@/services/databaseService';
import {
  Wand2,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Eye,
  Sliders,
  ShieldCheck,
  Server,
  Layers,
  ArrowRight,
  Send,
  Plus,
  Trash2,
  Cpu,
  Bot,
} from 'lucide-react';
import { toast } from 'sonner';

interface SmartCleanDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const DEFAULT_OPERATIONS = [
  'missing_values',
  'remove_duplicates',
  'fix_types',
  'standardize_text',
  'correct_dates',
  'detect_outliers',
];

const PRESET_PROMPTS = [
  "Fill empty or missing text fields with 'Not Specified'",
  'Convert all text columns to UPPERCASE',
  'Standardize phone numbers and remove non-digit characters',
  'Replace negative numeric values with zero',
  'Remove special characters and noisy punctuation from names/addresses',
];

export default function SmartCleanDialog({ open, onOpenChange }: SmartCleanDialogProps) {
  const { state, dispatch } = useWorkspace();
  const { rows, columns, dataset } = state;

  const [analyzing, setAnalyzing] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<SmartCleanAnalysisResult | null>(null);
  const [selectedOperations, setSelectedOperations] = useState<string[]>(DEFAULT_OPERATIONS);
  const [showPreviewTab, setShowPreviewTab] = useState(false);
  const [previewSamples, setPreviewSamples] = useState<CleanPreviewSample[]>([]);

  // Natural Language Custom Rules state
  const [userPrompt, setUserPrompt] = useState('');
  const [generatingRules, setGeneratingRules] = useState(false);
  const [customRules, setCustomRules] = useState<CustomRule[]>([]);

  // Trigger analysis when dialog opens
  useEffect(() => {
    if (!open || rows.length === 0) return;

    let isMounted = true;
    setAnalyzing(true);
    setPreviewSamples([]);
    setShowPreviewTab(false);

    smartCleanService
      .analyze(rows, columns)
      .then((res) => {
        if (!isMounted) return;
        setAnalysisResult(res);
        const withIssues = Object.values(res.operations)
          .filter((op) => op.affectedRows > 0)
          .map((op) => op.id);
        setSelectedOperations(withIssues.length > 0 ? withIssues : DEFAULT_OPERATIONS);
      })
      .catch((err) => {
        console.error('[SmartCleanDialog] Analysis error:', err);
      })
      .finally(() => {
        if (isMounted) setAnalyzing(false);
      });

    return () => {
      isMounted = false;
    };
  }, [open, rows, columns]);

  // Generate dynamic change preview when preview tab is viewed or selections change
  useEffect(() => {
    if (!open || rows.length === 0) {
      setPreviewSamples([]);
      return;
    }
    const activeCustom = customRules.filter((r) => r.checked);
    if (selectedOperations.length === 0 && activeCustom.length === 0) {
      setPreviewSamples([]);
      return;
    }

    const { previewSamples: samples } = smartCleanService.generatePreview(
      rows,
      columns,
      selectedOperations,
      activeCustom
    );
    setPreviewSamples(samples);
  }, [open, selectedOperations, customRules, rows, columns]);

  const toggleOperation = (id: string) => {
    setSelectedOperations((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    setSelectedOperations(DEFAULT_OPERATIONS);
    setCustomRules((prev) => prev.map((r) => ({ ...r, checked: true })));
  };

  const handleDeselectAll = () => {
    setSelectedOperations([]);
    setCustomRules((prev) => prev.map((r) => ({ ...r, checked: false })));
  };

  // Toggle custom rule checkbox
  const toggleCustomRule = (ruleId: string) => {
    setCustomRules((prev) =>
      prev.map((r) => (r.id === ruleId ? { ...r, checked: !r.checked } : r))
    );
  };

  // Delete custom rule
  const deleteCustomRule = (ruleId: string) => {
    setCustomRules((prev) => prev.filter((r) => r.id !== ruleId));
  };

  // Generate custom rules from user prompt via Dhaara Function
  const handleGenerateRules = async () => {
    if (!userPrompt.trim()) {
      toast.warning('Please enter a natural language cleaning instruction');
      return;
    }

    setGeneratingRules(true);
    const toastId = toast.loading('Dhaara  analyzing instruction and dataset schema...');

    try {
      const generated = await smartCleanService.generateCustomRules(userPrompt, rows, columns);
      if (generated && generated.length > 0) {
        // Merge with existing rules without duplicates
        setCustomRules((prev) => {
          const existingIds = new Set(prev.map((r) => r.name));
          const newRules = generated.filter((g) => !existingIds.has(g.name));
          return [...prev, ...newRules];
        });
        toast.dismiss(toastId);
        toast.success(
          `Generated ${generated.length} custom cleaning rule(s) via Dhaara! Checkboxes added below.`
        );
        setUserPrompt('');
      } else {
        toast.dismiss(toastId);
        toast.info('No matching anomalies found for this instruction. Try a different prompt.');
      }
    } catch (err) {
      toast.dismiss(toastId);
      toast.error('Failed to generate rules: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setGeneratingRules(false);
    }
  };

  // Calculate estimated affected rows for selected operations + active custom rules
  const currentAffectedCount = useMemo(() => {
    let count = 0;
    if (analysisResult) {
      count += selectedOperations.reduce((sum, opId) => {
        const op = analysisResult.operations[opId];
        return sum + (op?.affectedRows ?? 0);
      }, 0);
    }
    const activeCustom = customRules.filter((r) => r.checked);
    count += activeCustom.reduce((sum, r) => sum + (r.affectedRows ?? 0), 0);
    return count;
  }, [analysisResult, selectedOperations, customRules]);

  const activeCustomRules = customRules.filter((r) => r.checked);

  const handleApplyClean = async () => {
    if (selectedOperations.length === 0 && activeCustomRules.length === 0) {
      toast.warning('Please select at least one cleaning operation or custom rule');
      return;
    }

    setCleaning(true);
    const toastId = toast.loading('Running Smart Clean & Custom Rules via Dhaara...');

    try {
      const result = await smartCleanService.clean(
        rows,
        columns,
        selectedOperations,
        activeCustomRules,
        dataset?.id,
        dataset?.name
      );

      if (result.success && result.cleanedRows) {
        // Save undo snapshot and update rows
        dispatch({ type: 'SET_ROWS', rows: result.cleanedRows, pushUndo: true });

        // Add cleaning log in workspace
        const logId = `smart-clean-${Date.now()}`;
        const opsDescr = [
          ...selectedOperations,
          ...activeCustomRules.map((r) => `[Custom: ${r.name}]`),
        ].join(', ');

        dispatch({
          type: 'ADD_LOG',
          log: {
            id: logId,
            dataset_id: dataset?.id ?? 'local',
            operation_type: 'Smart Clean & Custom Rules',
            operation_mode: 'smart',
            description: `Applied: ${opsDescr} (${result.summary.length} transform passes)`,
            affected_rows: currentAffectedCount,
            affected_columns: [],
            before_snapshot: null,
            created_at: new Date().toISOString(),
          },
        });

        // Persist cleaned dataset state to Supabase
        if (dataset) {
          databaseService.saveDataset(
            dataset,
            result.cleanedRows,
            columns,
            true,
            (dataset as any).version ? (dataset as any).version + 1 : 2
          );
        }

        toast.dismiss(toastId);
        toast.success(
          `Smart Clean completed! ${result.summary.length > 0 ? result.summary[0] : 'Dataset successfully remediated.'}`,
          {
            description: `Original baseline preserved as snapshot in Supabase. Execution engine: ${
              result.source === 'edge_function' ? 'Dhaara' : 'Client Resilient Engine'
            }.`,
          }
        );
        onOpenChange(false);
      } else {
        throw new Error('Failed to clean rows');
      }
    } catch (err: unknown) {
      toast.dismiss(toastId);
      const msg = err instanceof Error ? err.message : String(err);
      toast.error('Smart Clean failed: ' + msg);
    } finally {
      setCleaning(false);
    }
  };

  const opsList = analysisResult ? Object.values(analysisResult.operations) : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-3xl max-h-[90dvh] overflow-y-auto bg-card border-border shadow-2xl p-0 gap-0">
        {/* Header */}
        <DialogHeader className="p-5 pb-4 border-b border-border/80 bg-muted/20">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shadow-sm">
                  <Wand2 className="w-4 h-4" />
                </div>
                <DialogTitle className="text-base md:text-lg font-bold text-foreground">
                  Smart Clean & Custom Rules
                </DialogTitle>
              </div>
              <DialogDescription className="text-xs text-muted-foreground">
                Automated dataset analysis, 6 core remediation services, and prompt-driven custom rules powered by Dhaara.
              </DialogDescription>
            </div>

            {/* Backend status indicator */}
            <Badge
              variant="outline"
              className="text-[10px] h-5 px-2 gap-1.5 shrink-0 border-primary/30 bg-primary/5 text-primary"
            >
              <Server className="w-3 h-3" />
              <span>{analysisResult?.source === 'edge_function' ? 'Dhaara' : 'Active Engine'}</span>
            </Badge>
          </div>

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-3 gap-2 pt-3 mt-2 border-t border-border/50 text-xs">
            <div className="bg-background/60 border border-border/60 rounded p-2 text-center">
              <span className="text-[10px] uppercase text-muted-foreground block font-medium">Total Rows</span>
              <span className="text-sm font-semibold text-foreground">
                {rows.length.toLocaleString()}
              </span>
            </div>
            <div className="bg-background/60 border border-border/60 rounded p-2 text-center">
              <span className="text-[10px] uppercase text-muted-foreground block font-medium">Identified Issues</span>
              <span className="text-sm font-semibold text-warning">
                {analyzing ? 'Scanning...' : (analysisResult?.totalAffectedRows ?? 0).toLocaleString()}
              </span>
            </div>
            <div className="bg-background/60 border border-border/60 rounded p-2 text-center">
              <span className="text-[10px] uppercase text-muted-foreground block font-medium">Selected Operations</span>
              <span className="text-sm font-semibold text-primary">
                {selectedOperations.length} core + {activeCustomRules.length} custom
              </span>
            </div>
          </div>
        </DialogHeader>

        {/* Content Body */}
        <div className="p-5 space-y-4">
          {/* Tabs: Operations Checklist vs Proposed Changes Preview */}
          <div className="flex items-center justify-between border-b border-border/70 pb-2">
            <div className="flex items-center gap-1.5">
              <Button
                variant={!showPreviewTab ? 'secondary' : 'ghost'}
                size="sm"
                className="h-7 text-xs px-2.5 gap-1.5"
                onClick={() => setShowPreviewTab(false)}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Cleaning Operations ({selectedOperations.length + activeCustomRules.length})</span>
              </Button>
              <Button
                variant={showPreviewTab ? 'secondary' : 'ghost'}
                size="sm"
                className="h-7 text-xs px-2.5 gap-1.5"
                onClick={() => setShowPreviewTab(true)}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Proposed Changes Preview ({previewSamples.length})</span>
              </Button>
            </div>

            {!showPreviewTab && (
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="text-primary hover:underline text-[11px] font-medium"
                >
                  Select All
                </button>
                <span className="text-border">|</span>
                <button
                  type="button"
                  onClick={handleDeselectAll}
                  className="text-muted-foreground hover:underline text-[11px]"
                >
                  Clear All
                </button>
              </div>
            )}
          </div>

          {analyzing ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
              <RefreshCw className="w-6 h-6 text-primary animate-spin" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">Analyzing Dataset Quality...</p>
                <p className="text-xs text-muted-foreground">
                  Running missing value, duplicate, typing, and outlier evaluations via Supabase
                </p>
              </div>
            </div>
          ) : !showPreviewTab ? (
            /* Operations Checklist */
            <div className="space-y-4">
              {/* 1. The 6 Core Services Options */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground px-0.5">
                  <span>Core Quality Services (6 Operations)</span>
                  <span className="text-[11px] font-normal">Select services to apply</span>
                </div>

                {opsList.map((op) => {
                  const isSelected = selectedOperations.includes(op.id);
                  const hasIssues = op.affectedRows > 0;

                  return (
                    <div
                      key={op.id}
                      onClick={() => toggleOperation(op.id)}
                      className={`flex items-start gap-3 p-3 rounded-lg border transition-all cursor-pointer ${
                        isSelected
                          ? 'border-primary/50 bg-primary/5 shadow-sm'
                          : 'border-border/60 bg-card hover:bg-muted/30'
                      }`}
                    >
                      <Checkbox
                        id={`op-${op.id}`}
                        checked={isSelected}
                        onCheckedChange={() => toggleOperation(op.id)}
                        className="mt-0.5"
                        onClick={(e) => e.stopPropagation()}
                      />
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor={`op-${op.id}`}
                            className="text-xs md:text-sm font-semibold text-foreground cursor-pointer"
                          >
                            {op.name}
                          </label>
                          <Badge
                            variant="outline"
                            className={`text-[10px] h-5 px-2 shrink-0 font-medium ${
                              hasIssues
                                ? 'border-warning/40 text-warning bg-warning/10'
                                : 'border-success/40 text-success bg-success/10'
                            }`}
                          >
                            {hasIssues ? (
                              <>
                                <AlertTriangle className="w-2.5 h-2.5 mr-1" />
                                {op.affectedRows.toLocaleString()} affected records
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-2.5 h-2.5 mr-1" />
                                0 issues detected
                              </>
                            )}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">{op.description}</p>
                        {op.details && (
                          <p className="text-[11px] text-muted-foreground/80 font-mono">
                            {op.details}
                          </p>
                        )}
                        {op.columnsAffected.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 pt-1">
                            <span className="text-[10px] text-muted-foreground">Columns:</span>
                            {op.columnsAffected.slice(0, 5).map((c) => (
                              <span
                                key={c}
                                className="text-[10px] bg-muted px-1.5 py-0.5 rounded text-foreground/80 font-mono"
                              >
                                {c}
                              </span>
                            ))}
                            {op.columnsAffected.length > 5 && (
                              <span className="text-[10px] text-muted-foreground">
                                +{op.columnsAffected.length - 5} more
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* 2. Natural Language Prompt-Based Custom Cleaning Rules (Requirement 2) */}
              <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-md bg-primary/20 flex items-center justify-center text-primary">
                      <Sparkles className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <h4 className="text-xs md:text-sm font-semibold text-foreground">
                        Natural Language Custom Cleaning Rules
                      </h4>
                      <p className="text-[11px] text-muted-foreground">
                        Tell the Dhaara Function what you want to clean in plain English to generate extra custom checkboxes.
                      </p>
                    </div>
                  </div>
                  <Badge variant="outline" className="text-[10px] h-4 border-primary/40 text-primary shrink-0">
                    Dhaara
                  </Badge>
                </div>

                {/* Prompt input box & generate button */}
                <div className="space-y-2">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="flex-1 relative">
                      <Input
                        value={userPrompt}
                        onChange={(e) => setUserPrompt(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleGenerateRules();
                          }
                        }}
                        placeholder="e.g. Standardize phone numbers and remove special characters from addresses..."
                        className="text-xs bg-card border-border/80 h-9 pr-8"
                        disabled={generatingRules}
                      />
                      {userPrompt && (
                        <button
                          type="button"
                          onClick={() => setUserPrompt('')}
                          className="absolute right-2 top-2.5 text-muted-foreground hover:text-foreground text-xs"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleGenerateRules}
                      disabled={generatingRules || !userPrompt.trim()}
                      className="h-9 px-3.5 text-xs gap-1.5 shrink-0 shadow-sm"
                    >
                      {generatingRules ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Analyzing...</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          <span>Generate Custom Rules</span>
                        </>
                      )}
                    </Button>
                  </div>

                  {/* Preset Quick Chips */}
                  <div className="space-y-1">
                    <span className="text-[10px] text-muted-foreground font-medium block">
                      Quick suggestions (click to use):
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {PRESET_PROMPTS.map((promptText, pIdx) => (
                        <button
                          key={pIdx}
                          type="button"
                          onClick={() => setUserPrompt(promptText)}
                          className="text-[10px] px-2 py-0.5 rounded-full border border-border/70 bg-background/80 hover:border-primary/50 hover:text-primary text-muted-foreground transition-colors truncate max-w-full text-left"
                        >
                          + {promptText}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Generated Extra Custom Checkboxes */}
                {customRules.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-border/60">
                    <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                      <span className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-primary" />
                        Generated Custom Cleaning Checkboxes ({customRules.length})
                      </span>
                      <span className="text-[11px] text-muted-foreground font-normal">
                        Toggle to include in Smart Clean
                      </span>
                    </div>

                    <div className="space-y-2">
                      {customRules.map((rule) => {
                        const isChecked = !!rule.checked;
                        return (
                          <div
                            key={rule.id}
                            onClick={() => toggleCustomRule(rule.id)}
                            className={`flex items-start gap-3 p-2.5 rounded-lg border transition-all cursor-pointer ${
                              isChecked
                                ? 'border-primary/60 bg-card shadow-sm'
                                : 'border-border/60 bg-card/60 opacity-70 hover:opacity-100'
                            }`}
                          >
                            <Checkbox
                              id={`custom-rule-${rule.id}`}
                              checked={isChecked}
                              onCheckedChange={() => toggleCustomRule(rule.id)}
                              className="mt-0.5"
                              onClick={(e) => e.stopPropagation()}
                            />
                            <div className="flex-1 min-w-0 space-y-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <label
                                  htmlFor={`custom-rule-${rule.id}`}
                                  className="text-xs font-semibold text-foreground cursor-pointer"
                                >
                                  {rule.name}
                                </label>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] h-4 px-1.5 border-primary/40 text-primary bg-primary/10"
                                  >
                                    {rule.affectedRows > 0 ? (
                                      `${rule.affectedRows.toLocaleString()} affected records`
                                    ) : (
                                      '0 affected records'
                                    )}
                                  </Badge>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      deleteCustomRule(rule.id);
                                    }}
                                    className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                                    title="Delete rule"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                              <p className="text-[11px] text-muted-foreground">{rule.description}</p>
                              {rule.targetColumns && rule.targetColumns.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                  <span className="text-[10px] text-muted-foreground">Columns:</span>
                                  {rule.targetColumns.map((c) => (
                                    <span
                                      key={c}
                                      className="text-[10px] bg-muted px-1.5 py-0.5 rounded text-foreground/80 font-mono"
                                    >
                                      {c}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Proposed Changes Preview */
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Sample of rows modified by selected core & custom rules:</span>
                <span className="font-medium text-foreground">
                  {previewSamples.length} preview sample{previewSamples.length !== 1 ? 's' : ''}
                </span>
              </div>

              {previewSamples.length === 0 ? (
                <div className="p-8 text-center border border-dashed border-border rounded-lg text-muted-foreground text-xs">
                  No sample changes detected for current selection. Make sure at least one operation or custom rule with issues is selected.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[320px] overflow-y-auto pr-1">
                  {previewSamples.map((sample, idx) => (
                    <div
                      key={idx}
                      className="border border-border/70 rounded-lg p-3 bg-background/50 space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-foreground">
                          Row #{sample.row_index + 1}
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {sample.changes.map((ch, chIdx) => (
                            <Badge
                              key={chIdx}
                              variant="outline"
                              className="text-[10px] h-4 px-1.5 border-primary/30 text-primary"
                            >
                              {ch}
                            </Badge>
                          ))}
                        </div>
                      </div>

                      {/* Before vs After comparison */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 font-mono text-[11px]">
                        <div className="bg-destructive/5 border border-destructive/20 rounded p-2">
                          <span className="text-[10px] uppercase font-bold text-destructive block mb-1">
                            Before (Original)
                          </span>
                          <div className="space-y-0.5 text-muted-foreground max-h-24 overflow-y-auto">
                            {Object.entries(sample.before).slice(0, 4).map(([k, v]) => (
                              <div key={k} className="truncate">
                                <span className="text-foreground/70">{k}:</span>{' '}
                                {v === null || v === undefined || v === '' ? (
                                  <span className="text-destructive italic">null</span>
                                ) : (
                                  String(v)
                                )}
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="bg-success/5 border border-success/20 rounded p-2">
                          <span className="text-[10px] uppercase font-bold text-success block mb-1">
                            After (Cleaned)
                          </span>
                          <div className="space-y-0.5 text-foreground max-h-24 overflow-y-auto">
                            {Object.entries(sample.after).slice(0, 4).map(([k, v]) => (
                              <div key={k} className="truncate">
                                <span className="text-foreground/70">{k}:</span>{' '}
                                <span className="text-success font-semibold">
                                  {v === null || v === undefined || v === '' ? 'null' : String(v)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Non-Destructive Baseline Guarantee Notice */}
          <div className="flex items-start gap-2.5 p-3 rounded-lg border border-border/80 bg-muted/20 text-xs text-muted-foreground">
            <ShieldCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <span className="font-semibold text-foreground">Non-Destructive Guarantee:</span>
              <p className="leading-relaxed">
                Original dataset is automatically preserved as an immutable baseline snapshot in Supabase before any transformation is applied. Full undo/redo is available in the spreadsheet grid.
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <DialogFooter className="p-4 border-t border-border/80 bg-muted/20 flex flex-row items-center justify-between">
          <div className="text-xs text-muted-foreground">
            {currentAffectedCount > 0 ? (
              <span>
                <strong className="text-foreground">{currentAffectedCount.toLocaleString()}</strong> record(s) will be remediated
              </span>
            ) : (
              <span>No modifications queued</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={cleaning}
              className="h-8 text-xs"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleApplyClean}
              disabled={cleaning || (selectedOperations.length === 0 && activeCustomRules.length === 0)}
              className="h-8 text-xs gap-1.5 shadow-md"
            >
              {cleaning ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Applying Remediation...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Confirm & Apply</span>
                </>
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
