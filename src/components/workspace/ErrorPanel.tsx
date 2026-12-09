import React, { useState, useMemo } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  ArrowRight,
  Wrench,
  Trash2,
  Sparkles,
  Info,
  CornerDownRight,
  Check,
  RotateCcw,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { useWorkspace } from '@/contexts/WorkspaceContext';
import { detectErrors } from '@/lib/errorDetector';
import { createManualLog } from '@/lib/cleaningEngine';
import { cn } from '@/lib/utils';
import type { DataError, ErrorType } from '@/types';
import { toast } from 'sonner';

const ERROR_TYPE_LABELS: Record<ErrorType, string> = {
  missing_value: 'Missing Value',
  invalid_type: 'Invalid Type',
  wrong_date_format: 'Wrong Date Format',
  duplicate_row: 'Duplicate Row',
  mixed_types: 'Mixed Types',
  empty_column: 'Empty Column',
  formatting: 'Formatting',
  encoding: 'Encoding Issue',
  extra_whitespace: 'Extra Whitespace',
  inconsistent_value: 'Inconsistent Value',
};

const ERROR_SEVERITY: Record<ErrorType, 'high' | 'medium' | 'low'> = {
  missing_value: 'high',
  invalid_type: 'high',
  wrong_date_format: 'medium',
  duplicate_row: 'medium',
  mixed_types: 'medium',
  empty_column: 'medium',
  formatting: 'low',
  encoding: 'high',
  extra_whitespace: 'low',
  inconsistent_value: 'low',
};

const SEVERITY_STYLES = {
  high: 'text-destructive bg-destructive/10 border-destructive/30',
  medium: 'text-warning bg-warning/10 border-warning/30',
  low: 'text-info bg-info/10 border-info/30',
};

const SEVERITY_DOT = {
  high: 'bg-destructive',
  medium: 'bg-warning',
  low: 'bg-info',
};

/** Error inspector content — rendered inside the BottomDock "Errors" tab. */
export default function ErrorPanel() {
  const { state, dispatch } = useWorkspace();
  const { errors, rows, columns, dataset, isLoading } = state;
  const [filterType, setFilterType] = useState<ErrorType | 'all'>('all');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [customFillValue, setCustomFillValue] = useState<Record<string, string>>({});

  const unfixedErrors = errors.filter((e) => !e.is_fixed);
  const fixedErrors = errors.filter((e) => e.is_fixed);

  const filteredErrors = useMemo(() => {
    if (filterType === 'all') return unfixedErrors;
    return unfixedErrors.filter((e) => e.error_type === filterType);
  }, [unfixedErrors, filterType]);

  const typeCounts = useMemo(() => {
    const counts: Partial<Record<ErrorType, number>> = {};
    for (const e of unfixedErrors) {
      counts[e.error_type] = (counts[e.error_type] ?? 0) + 1;
    }
    return counts;
  }, [unfixedErrors]);

  const sortedTypes = Object.entries(typeCounts).sort(([, a], [, b]) => b - a);

  const handleNavigateToError = (error: DataError) => {
    if (error.row_index !== null && error.column_name) {
      dispatch({ type: 'SELECT_CELL', rowIndex: error.row_index, columnName: error.column_name });
    }
  };

  /* ─── 1-Click Remediation Handlers ─── */
  const handleApplyCellFix = (error: DataError, newValue: string | number | null) => {
    if (error.row_index === null || !error.column_name) return;
    const { row_index, column_name } = error;
    if (row_index < 0 || row_index >= rows.length) return;

    const updatedRows = [...rows];
    updatedRows[row_index] = {
      ...updatedRows[row_index],
      [column_name]: newValue,
    };

    dispatch({ type: 'SET_ROWS', rows: updatedRows, pushUndo: true });

    // Mark error fixed in error list
    const updatedErrors = errors.map((e) => (e.id === error.id ? { ...e, is_fixed: true } : e));
    dispatch({ type: 'SET_ERRORS', errors: updatedErrors });

    if (dataset) {
      const log = createManualLog(
        dataset.id,
        'Quick Fix Error',
        `Remediated [${column_name}] at row ${row_index + 1} with "${newValue ?? 'null'}"`,
        1,
        [column_name]
      );
      dispatch({ type: 'ADD_LOG', log });
    }

    toast.success(`Fixed issue in "${column_name}" at row ${row_index + 1}`);
  };

  const handleDeleteRow = (error: DataError) => {
    if (error.row_index === null) return;
    const { row_index } = error;
    if (row_index < 0 || row_index >= rows.length) return;

    const updatedRows = rows.filter((_, idx) => idx !== row_index);
    dispatch({ type: 'SET_ROWS', rows: updatedRows, pushUndo: true });

    // Re-detect errors for clean integrity
    const { errors: newErrors } = detectErrors(updatedRows, columns, dataset?.id ?? 'local');
    dispatch({ type: 'SET_ERRORS', errors: newErrors });

    if (dataset) {
      const log = createManualLog(
        dataset.id,
        'Delete Error Row',
        `Deleted row ${row_index + 1} containing ${error.error_type} in "${error.column_name ?? 'row'}"`,
        1,
        error.column_name ? [error.column_name] : []
      );
      dispatch({ type: 'ADD_LOG', log });
    }

    setExpanded(null);
    toast.success(`Deleted row ${row_index + 1}`);
  };

  const handleDismissError = (errorId: string) => {
    const updatedErrors = errors.map((e) => (e.id === errorId ? { ...e, is_fixed: true } : e));
    dispatch({ type: 'SET_ERRORS', errors: updatedErrors });
    setExpanded(null);
    toast.info('Marked issue as resolved / ignored');
  };

  /* Helper to find column mode (most frequent non-empty value) */
  const getColumnMode = (colName: string): string | null => {
    const counts = new Map<string, number>();
    for (const r of rows) {
      const v = r[colName];
      if (v !== null && v !== undefined && String(v).trim() !== '') {
        const s = String(v).trim();
        counts.set(s, (counts.get(s) ?? 0) + 1);
      }
    }
    let maxCount = 0;
    let mode: string | null = null;
    counts.forEach((cnt, val) => {
      if (cnt > maxCount) {
        maxCount = cnt;
        mode = val;
      }
    });
    return mode;
  };

  /* Helper to get forward-fill value from the row above */
  const getPreviousRowValue = (rowIndex: number, colName: string): string | null => {
    for (let i = rowIndex - 1; i >= 0; i--) {
      const v = rows[i]?.[colName];
      if (v !== null && v !== undefined && String(v).trim() !== '') {
        return String(v);
      }
    }
    return null;
  };

  const isScanning = isLoading && errors.length === 0 && !!state.dataset;

  if (isScanning) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-2 text-muted-foreground">
        <div className="relative w-10 h-10">
          <div className="absolute inset-0 rounded-full border-2 border-primary/25 animate-ping" />
          <div className="absolute inset-1.5 rounded-full border-2 border-primary border-t-transparent animate-spin" />
          <AlertTriangle className="absolute inset-0 m-auto text-primary w-4 h-4" />
        </div>
        <span className="text-xs">Scanning dataset for issues…</span>
      </div>
    );
  }

  return (
    <div className="flex flex-1 min-w-0">
      {/* Summary sidebar */}
      <div className="w-44 shrink-0 border-r border-border overflow-y-auto bg-muted/20">
        <div className="px-2 pt-2 pb-1">
          <button
            onClick={() => setFilterType('all')}
            className={cn(
              'w-full flex items-center justify-between px-2 py-1.5 rounded text-xs transition-colors',
              filterType === 'all' ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground hover:bg-accent'
            )}
          >
            <span>All Issues</span>
            <span className="font-semibold">{unfixedErrors.length}</span>
          </button>
          {fixedErrors.length > 0 && (
            <div className="flex items-center gap-1 px-2 py-1 text-[10px] text-success">
              <CheckCircle2 className="w-3 h-3" />
              {fixedErrors.length} already fixed
            </div>
          )}
        </div>
        <div className="px-2 pb-2 space-y-0.5">
          {sortedTypes.map(([type, count]) => {
            const errType = type as ErrorType;
            const severity = ERROR_SEVERITY[errType];
            return (
              <button
                key={type}
                onClick={() => setFilterType(errType)}
                className={cn(
                  'w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs transition-colors text-left',
                  filterType === errType ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground hover:bg-accent'
                )}
              >
                <div className={cn('w-1.5 h-1.5 rounded-full shrink-0', SEVERITY_DOT[severity])} />
                <span className="flex-1 truncate">{ERROR_TYPE_LABELS[errType]}</span>
                <span className="font-semibold shrink-0">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Error list */}
      <div className="flex-1 min-w-0 overflow-auto">
        {filteredErrors.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full gap-2 text-muted-foreground">
            <CheckCircle2 className="w-6 h-6 text-success" />
            <span className="text-xs">
              {unfixedErrors.length === 0 ? 'No issues detected — dataset is clean' : 'No issues in this category'}
            </span>
          </div>
        ) : (
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-card z-10">
              <tr className="border-b border-border">
                <th className="px-3 py-2 text-left font-medium text-muted-foreground whitespace-nowrap w-16">Row</th>
                <th className="px-3 py-2 text-left font-medium text-muted-foreground whitespace-nowrap w-32">Column</th>
                <th className="px-3 py-2 text-left font-medium text-muted-foreground whitespace-nowrap w-36">Type</th>
                <th className="px-3 py-2 text-left font-medium text-muted-foreground">Description</th>
                <th className="px-3 py-2 text-left font-medium text-muted-foreground w-48">Suggested Fix</th>
                <th className="px-3 py-2 w-16"></th>
              </tr>
            </thead>
            <tbody>
              {filteredErrors.map((error) => {
                const severity = ERROR_SEVERITY[error.error_type];
                const isExpanded = expanded === error.id;
                const currentRow = error.row_index !== null ? rows[error.row_index] : null;
                const rawVal =
                  currentRow && error.column_name !== null && error.column_name !== undefined
                    ? currentRow[error.column_name]
                    : undefined;
                const colMeta = error.column_name ? columns.find((c) => c.name === error.column_name) : null;
                const colMode = error.column_name ? getColumnMode(error.column_name) : null;
                const prevVal =
                  error.row_index !== null && error.column_name
                    ? getPreviousRowValue(error.row_index, error.column_name)
                    : null;
                const fillInputVal = customFillValue[error.id] ?? '';

                return (
                  <React.Fragment key={error.id}>
                    <tr
                      className={cn(
                        'border-b border-border hover:bg-accent/30 cursor-pointer transition-colors',
                        isExpanded && 'bg-accent/25 border-b-0'
                      )}
                      onClick={() => setExpanded(isExpanded ? null : error.id)}
                    >
                      <td className="px-3 py-1.5">
                        <span className="font-data text-muted-foreground">
                          {error.row_index !== null ? error.row_index + 1 : '—'}
                        </span>
                      </td>
                      <td className="px-3 py-1.5">
                        <span className="font-data font-medium truncate block max-w-28 text-foreground" title={error.column_name ?? ''}>
                          {error.column_name || '—'}
                        </span>
                      </td>
                      <td className="px-3 py-1.5">
                        <span className={cn('px-1.5 py-0.5 rounded text-[10px] font-medium border', SEVERITY_STYLES[severity])}>
                          {ERROR_TYPE_LABELS[error.error_type]}
                        </span>
                      </td>
                      <td className="px-3 py-1.5">
                        <span className="text-foreground truncate block max-w-64" title={error.error_description}>
                          {error.error_description}
                        </span>
                      </td>
                      <td className="px-3 py-1.5">
                        {error.suggested_fix && (
                          <span className="flex items-center gap-1 text-muted-foreground">
                            <Wrench className="w-3 h-3 shrink-0" />
                            <span className="truncate">{error.suggested_fix}</span>
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-1.5">
                        <div className="flex items-center gap-1">
                          {error.row_index !== null && error.column_name && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-5 w-5 text-primary hover:text-primary"
                              title="Jump to cell in spreadsheet"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleNavigateToError(error);
                              }}
                            >
                              <ArrowRight className="w-3 h-3" />
                            </Button>
                          )}
                          <button
                            type="button"
                            className="p-1 rounded hover:bg-muted text-muted-foreground"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpanded(isExpanded ? null : error.id);
                            }}
                            title={isExpanded ? 'Collapse error details' : 'Show error details & possible solutions'}
                          >
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5 text-primary" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* Expanded Detail Panel with Error Information & Actionable Remediation Solutions */}
                    {isExpanded && (
                      <tr className="border-b border-border/80 bg-accent/15">
                        <td colSpan={6} className="p-3 pl-8">
                          <div className="rounded-lg border border-border/70 bg-card p-3 shadow-sm space-y-3">
                            {/* Top row: Root cause diagnostics & column context */}
                            <div className="flex flex-wrap items-start justify-between gap-3 pb-2.5 border-b border-border/60">
                              <div className="space-y-1 max-w-xl">
                                <div className="flex items-center gap-2">
                                  <Info className="w-4 h-4 text-primary shrink-0" />
                                  <span className="text-xs font-semibold text-foreground">
                                    Error Diagnostics: {error.error_description}
                                  </span>
                                  <Badge variant="outline" className="text-[10px] h-4 px-1.5 border-destructive/30 text-destructive">
                                    Severity: {severity.toUpperCase()}
                                  </Badge>
                                </div>
                                <p className="text-[11px] text-muted-foreground leading-relaxed">
                                  {error.error_type === 'missing_value' && (
                                    <>
                                      This record has an empty, null, or blank string in column{' '}
                                      <strong className="text-foreground">"{error.column_name}"</strong> at row{' '}
                                      <strong className="text-foreground">{error.row_index !== null ? error.row_index + 1 : '—'}</strong>.
                                      Missing data causes biased aggregates and may break downstream queries.
                                    </>
                                  )}
                                  {error.error_type === 'invalid_type' && (
                                    <>
                                      Value format does not conform to the expected{' '}
                                      <strong className="text-foreground">{colMeta?.type ?? 'target'}</strong> type.
                                      Conversion or string sanitation is required to prevent runtime calculation exceptions.
                                    </>
                                  )}
                                  {error.error_type === 'duplicate_row' && (
                                    <>
                                      Exact duplicate record detected. Redundant rows inflate count aggregations and skew machine learning models.
                                    </>
                                  )}
                                  {error.error_type === 'wrong_date_format' && (
                                    <>
                                      Date string does not match standard ISO 8601 (<code className="text-foreground">YYYY-MM-DD</code>).
                                      Standardization ensures consistent sorting and temporal analysis.
                                    </>
                                  )}
                                  {error.error_type !== 'missing_value' &&
                                    error.error_type !== 'invalid_type' &&
                                    error.error_type !== 'duplicate_row' &&
                                    error.error_type !== 'wrong_date_format' && (
                                      <>
                                        Anomaly identified in field <strong className="text-foreground">"{error.column_name}"</strong>.
                                        Remediate using one of the automated solutions below.
                                      </>
                                    )}
                                </p>
                              </div>

                              {/* Target context chips */}
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] bg-muted/40 p-2 rounded border border-border/50">
                                <span className="text-muted-foreground">Current value:</span>
                                <span className="font-mono font-semibold px-1.5 py-0.5 rounded bg-background border border-border text-foreground">
                                  {rawVal === null || rawVal === undefined || String(rawVal).trim() === '' ? (
                                    <em className="text-destructive font-normal">null / empty</em>
                                  ) : (
                                    String(rawVal)
                                  )}
                                </span>
                                {colMeta && (
                                  <>
                                    <span className="text-muted-foreground ml-1">Col type:</span>
                                    <Badge variant="outline" className="text-[10px] h-4 px-1 font-mono">
                                      {colMeta.type}
                                    </Badge>
                                  </>
                                )}
                              </div>
                            </div>

                            {/* Bottom row: Possible Solutions & 1-Click Fix Actions */}
                            <div className="space-y-2">
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                                <Sparkles className="w-3.5 h-3.5 text-primary" />
                                <span>Possible Solutions & Quick Actions:</span>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                                {/* Solution 1: Fill with Column Mode / Most Frequent */}
                                {colMode && (
                                  <div className="flex flex-col justify-between p-2 rounded border border-border/80 bg-background/50 hover:border-primary/40 transition-colors gap-1.5">
                                    <div>
                                      <span className="text-[11px] font-semibold text-foreground block">
                                        Fill with Most Frequent (Mode)
                                      </span>
                                      <span className="text-[10px] text-muted-foreground">
                                        Imputes using the highest frequency value in "{error.column_name}" (
                                        <strong className="text-foreground">{colMode}</strong>).
                                      </span>
                                    </div>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-6 text-[11px] gap-1 border-primary/30 text-primary hover:bg-primary/10 w-full"
                                      onClick={() => handleApplyCellFix(error, colMode)}
                                    >
                                      <Check className="w-3 h-3" />
                                      Apply Mode ("{colMode}")
                                    </Button>
                                  </div>
                                )}

                                {/* Solution 2: Forward Fill from Previous Row */}
                                {prevVal && (
                                  <div className="flex flex-col justify-between p-2 rounded border border-border/80 bg-background/50 hover:border-primary/40 transition-colors gap-1.5">
                                    <div>
                                      <span className="text-[11px] font-semibold text-foreground block">
                                        Forward Fill (Row Above)
                                      </span>
                                      <span className="text-[10px] text-muted-foreground">
                                        Copies the previous valid value from earlier record (
                                        <strong className="text-foreground">{prevVal}</strong>).
                                      </span>
                                    </div>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-6 text-[11px] gap-1 border-primary/30 text-primary hover:bg-primary/10 w-full"
                                      onClick={() => handleApplyCellFix(error, prevVal)}
                                    >
                                      <CornerDownRight className="w-3 h-3" />
                                      Apply ("{prevVal}")
                                    </Button>
                                  </div>
                                )}

                                {/* Solution 3: Custom Value Imputation */}
                                <div className="flex flex-col justify-between p-2 rounded border border-border/80 bg-background/50 gap-1.5">
                                  <div>
                                    <span className="text-[11px] font-semibold text-foreground block">
                                      Fill with Custom Value
                                    </span>
                                    <span className="text-[10px] text-muted-foreground">
                                      Specify a constant fallback, e.g. "Not Specified", "N/A", or "0".
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <Input
                                      placeholder="e.g. Not Specified"
                                      value={fillInputVal}
                                      onChange={(e) =>
                                        setCustomFillValue((prev) => ({ ...prev, [error.id]: e.target.value }))
                                      }
                                      className="h-6 text-[11px] px-2 bg-card"
                                    />
                                    <Button
                                      size="sm"
                                      className="h-6 text-[11px] px-2 shrink-0 shadow-sm"
                                      onClick={() =>
                                        handleApplyCellFix(error, fillInputVal.trim() || 'Not Specified')
                                      }
                                    >
                                      Apply
                                    </Button>
                                  </div>
                                </div>

                                {/* Solution 4: Delete Entire Row */}
                                {error.row_index !== null && (
                                  <div className="flex flex-col justify-between p-2 rounded border border-destructive/20 bg-destructive/5 gap-1.5">
                                    <div>
                                      <span className="text-[11px] font-semibold text-destructive block">
                                        Delete Entire Row #{error.row_index + 1}
                                      </span>
                                      <span className="text-[10px] text-muted-foreground">
                                        Remove this row from the dataset if corrupted or unrecoverable.
                                      </span>
                                    </div>
                                    <Button
                                      size="sm"
                                      variant="destructive"
                                      className="h-6 text-[11px] gap-1 w-full"
                                      onClick={() => handleDeleteRow(error)}
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      Delete Row #{error.row_index + 1}
                                    </Button>
                                  </div>
                                )}

                                {/* Solution 5: Dismiss / Mark as Fixed */}
                                <div className="flex flex-col justify-between p-2 rounded border border-border/80 bg-background/50 gap-1.5">
                                  <div>
                                    <span className="text-[11px] font-semibold text-foreground block">
                                      Dismiss / Ignore Issue
                                    </span>
                                    <span className="text-[10px] text-muted-foreground">
                                      Acknowledge this record as intentional or acceptable.
                                    </span>
                                  </div>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-6 text-[11px] border border-border text-muted-foreground hover:text-foreground w-full"
                                    onClick={() => handleDismissError(error.id)}
                                  >
                                    <CheckCircle2 className="w-3 h-3 mr-1 text-success" />
                                    Mark as Resolved
                                  </Button>
                                </div>

                                {/* Solution 6: Jump to Cell in Grid */}
                                {error.row_index !== null && error.column_name && (
                                  <div className="flex flex-col justify-between p-2 rounded border border-border/80 bg-background/50 gap-1.5">
                                    <div>
                                      <span className="text-[11px] font-semibold text-foreground block">
                                        Manual Edit in Grid
                                      </span>
                                      <span className="text-[10px] text-muted-foreground">
                                        Jump directly to cell R{error.row_index + 1} · {error.column_name} to edit manually.
                                      </span>
                                    </div>
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      className="h-6 text-[11px] gap-1 w-full"
                                      onClick={() => handleNavigateToError(error)}
                                    >
                                      <ArrowRight className="w-3 h-3" />
                                      Focus Cell in Grid
                                    </Button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
