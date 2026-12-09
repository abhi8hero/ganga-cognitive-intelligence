import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  FunctionSquare,
  Check,
  X,
  HelpCircle,
  Plus,
  Sparkles,
  ChevronDown,
  Info,
  Code2,
  Table,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useWorkspace } from '@/contexts/WorkspaceContext';
import {
  DAX_FUNCTION_LIBRARY,
  evaluateDaxFormula,
  type DaxFunctionDef,
} from '@/lib/daxEngine';
import { createManualLog } from '@/lib/cleaningEngine';
import { detectErrors } from '@/lib/errorDetector';
import { toast } from 'sonner';

export default function DaxFormulaBar() {
  const { state, dispatch } = useWorkspace();
  const { columns, rows, selectedCell, dataset } = state;

  // Selected column fallback
  const activeColName = useMemo(() => {
    if (selectedCell?.columnName) return selectedCell.columnName;
    return columns[0]?.name ?? '';
  }, [selectedCell, columns]);

  const [formulaInput, setFormulaInput] = useState('');
  const [isCreatingNewCol, setIsCreatingNewCol] = useState(false);
  const [newColName, setNewColName] = useState('');
  const [activeFnDef, setActiveFnDef] = useState<DaxFunctionDef | null>(null);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Active cell coordinate label (e.g. "B4" or "[ColumnName]")
  const activeCellCoord = useMemo(() => {
    if (!selectedCell) return activeColName ? `[${activeColName}]` : 'A1';
    const colIdx = columns.findIndex((c) => c.name === selectedCell.columnName);
    const colLetter = colIdx >= 0 ? String.fromCharCode(65 + (colIdx % 26)) : 'A';
    return `${colLetter}${selectedCell.rowIndex + 1} (${selectedCell.columnName})`;
  }, [selectedCell, columns, activeColName]);

  // Detect which function the user is typing to show syntax helper
  useEffect(() => {
    const trimmed = formulaInput.trim().replace(/^=/, '');
    const fnMatch = trimmed.match(/^([A-Z_]+)/i);
    if (fnMatch) {
      const name = fnMatch[1].toUpperCase();
      const found = DAX_FUNCTION_LIBRARY.find((f) => f.name === name);
      setActiveFnDef(found ?? null);
    } else {
      setActiveFnDef(null);
    }
  }, [formulaInput]);

  // Live preview on the active row
  const livePreview = useMemo(() => {
    if (!formulaInput.trim() || rows.length === 0 || !activeColName) return null;
    try {
      const sampleRows = rows.slice(0, 3);
      const res = evaluateDaxFormula(
        formulaInput,
        sampleRows,
        columns,
        activeColName,
        isCreatingNewCol ? newColName : undefined
      );
      if (res.success && res.previewSample.length > 0) {
        return {
          success: true,
          before: res.previewSample[0].before,
          after: res.previewSample[0].after,
        };
      }
      return { success: false, error: res.errorMessage };
    } catch {
      return null;
    }
  }, [formulaInput, rows, columns, activeColName, isCreatingNewCol, newColName]);

  // Insert a function template into formula input
  const handleSelectFunction = (fn: DaxFunctionDef) => {
    const colToken = activeColName ? `[${activeColName}]` : '[Column]';
    let template = `=${fn.name}(${colToken})`;
    if (fn.name === 'IF') {
      template = `=${fn.name}(${colToken} > 0, "Valid", "Invalid")`;
    } else if (fn.name === 'CONCAT') {
      const col2 = columns.length > 1 ? `[${columns[1].name}]` : '""';
      template = `=${fn.name}(${colToken}, " ", ${col2})`;
    } else if (fn.name === 'ROUND') {
      template = `=${fn.name}(${colToken}, 2)`;
    } else if (fn.name === 'SUBSTITUTE' || fn.name === 'REPLACE') {
      template = `=${fn.name}(${colToken}, "old", "new")`;
    } else if (fn.name === 'COALESCE') {
      template = `=${fn.name}(${colToken}, "N/A")`;
    }

    setFormulaInput(template);
    inputRef.current?.focus();
  };

  // Execute formula across dataset
  const handleCommitFormula = useCallback(() => {
    if (!formulaInput.trim()) return;
    if (rows.length === 0) {
      toast.error('No rows available to transform');
      return;
    }

    setIsEvaluating(true);
    const toastId = toast.loading('Evaluating formula across dataset...');

    // Yield to browser thread so loading toast renders cleanly on large datasets (100k+ rows)
    setTimeout(() => {
      try {
        const result = evaluateDaxFormula(
          formulaInput,
          rows,
          columns,
          activeColName,
          isCreatingNewCol ? newColName : undefined
        );

        if (!result.success) {
          toast.dismiss(toastId);
          toast.error(result.errorMessage || 'Formula evaluation failed');
          setIsEvaluating(false);
          return;
        }

        // Apply new rows and columns with undo history
        dispatch({
          type: 'SET_ROWS',
          rows: result.updatedRows,
          pushUndo: true,
        });

        if (result.isNewColumn) {
          dispatch({
            type: 'SET_COLUMNS',
            columns: result.updatedColumns,
          });
        }

        // Add cleaning log
        if (dataset) {
          const log = createManualLog(
            dataset.id,
            'DAX / Excel Formula',
            `Applied formula "${formulaInput.trim()}" on ${result.targetColumn} (${result.affectedCount.toLocaleString()} rows modified)`,
            result.affectedCount,
            [result.targetColumn]
          );
          dispatch({ type: 'ADD_LOG', log });
        }

        // Re-scan errors (fast non-blocking)
        const { errors: newErrors } = detectErrors(
          result.updatedRows,
          result.updatedColumns,
          dataset?.id ?? 'local'
        );
        dispatch({ type: 'SET_ERRORS', errors: newErrors });

        toast.dismiss(toastId);
        toast.success(
          `Formula applied! ${result.affectedCount.toLocaleString()} row(s) updated in ${result.targetColumn}`
        );

        // Reset input state
        setFormulaInput('');
        setIsCreatingNewCol(false);
        setNewColName('');
      } catch (err: unknown) {
        toast.dismiss(toastId);
        const msg = err instanceof Error ? err.message : String(err);
        toast.error(`Execution error: ${msg}`);
      } finally {
        setIsEvaluating(false);
      }
    }, 10);
  }, [formulaInput, rows, columns, activeColName, isCreatingNewCol, newColName, dataset, dispatch]);

  const handleCancelFormula = () => {
    setFormulaInput('');
    setIsCreatingNewCol(false);
    setNewColName('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleCommitFormula();
    } else if (e.key === 'Escape') {
      handleCancelFormula();
    }
  };

  return (
    <div className="flex flex-col border-b border-border bg-card/90 shrink-0 text-xs shadow-xs">
      {/* Top Formula Bar Row */}
      <div className="flex items-center gap-1.5 px-3 py-1.5 h-10">
        {/* Name / Coordinate Box */}
        <div className="flex items-center gap-1 shrink-0">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-2 font-mono text-[11px] gap-1 border-border hover:bg-muted font-medium"
                title="Active Cell / Target Column"
              >
                <Table className="w-3 h-3 text-primary shrink-0" />
                <span className="max-w-28 truncate">{isCreatingNewCol ? '+ New Column' : activeCellCoord}</span>
                <ChevronDown className="w-3 h-3 text-muted-foreground shrink-0" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56 text-xs">
              <DropdownMenuLabel className="text-[11px] text-muted-foreground">
                Formula Target Scope
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => {
                  setIsCreatingNewCol(false);
                  setNewColName('');
                }}
                className="flex items-center justify-between cursor-pointer"
              >
                <span>Transform Active Column</span>
                <Badge variant="outline" className="text-[9px] font-mono">
                  {activeColName || 'Active'}
                </Badge>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  setIsCreatingNewCol(true);
                  if (!newColName) setNewColName(`Calc_${activeColName || 'Field'}`);
                }}
                className="flex items-center justify-between cursor-pointer"
              >
                <span>+ Create Calculated Column</span>
                <Plus className="w-3 h-3 text-primary" />
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* New Column Name Input if enabled */}
          {isCreatingNewCol && (
            <div className="flex items-center gap-1">
              <Input
                placeholder="New Column Name"
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                className="h-7 w-32 text-xs px-2 font-mono"
              />
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setIsCreatingNewCol(false)}
                className="h-6 w-6 text-muted-foreground hover:text-foreground"
                title="Cancel New Column"
              >
                <X className="w-3 h-3" />
              </Button>
            </div>
          )}
        </div>

        {/* fx Function Library Dropdown Trigger */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="secondary"
              size="sm"
              className="h-7 px-2 font-mono font-bold text-xs gap-1 bg-primary/10 text-primary hover:bg-primary/20 border border-primary/20"
              title="Insert DAX / Excel Formula Function"
            >
              <FunctionSquare className="w-3.5 h-3.5" />
              <span>fx</span>
              <ChevronDown className="w-2.5 h-2.5 opacity-60" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-72 max-h-80 overflow-y-auto">
            <div className="px-2 py-1.5 text-xs font-semibold text-foreground flex items-center justify-between">
              <span>DAX & Excel Cleaning Functions</span>
              <Badge variant="secondary" className="text-[9px]">
                {DAX_FUNCTION_LIBRARY.length} fns
              </Badge>
            </div>
            <DropdownMenuSeparator />

            {(['Text', 'Logical', 'Math', 'Date', 'Cleaning'] as const).map((cat) => {
              const fns = DAX_FUNCTION_LIBRARY.filter((f) => f.category === cat);
              return (
                <div key={cat} className="mb-1">
                  <div className="px-2 py-1 text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                    {cat} Functions
                  </div>
                  {fns.map((fn) => (
                    <DropdownMenuItem
                      key={fn.name}
                      onClick={() => handleSelectFunction(fn)}
                      className="flex flex-col items-start gap-0.5 py-1.5 px-2 cursor-pointer"
                    >
                      <div className="flex items-center justify-between w-full">
                        <span className="font-mono font-bold text-primary text-xs">{fn.name}</span>
                        <span className="text-[10px] text-muted-foreground font-mono">{fn.syntax}</span>
                      </div>
                      <span className="text-[10px] text-muted-foreground line-clamp-1">
                        {fn.description}
                      </span>
                    </DropdownMenuItem>
                  ))}
                </div>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Action icons (Commit & Cancel) */}
        <div className="flex items-center gap-0.5 shrink-0">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                disabled={!formulaInput.trim() || isEvaluating}
                onClick={handleCommitFormula}
                className="h-7 w-7 text-success hover:text-success hover:bg-success/10 disabled:opacity-30"
              >
                <Check className="w-3.5 h-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="text-[11px]">
              Apply Formula (Enter)
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                disabled={!formulaInput.trim()}
                onClick={handleCancelFormula}
                className="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10 disabled:opacity-30"
              >
                <X className="w-3.5 h-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="text-[11px]">
              Cancel (Esc)
            </TooltipContent>
          </Tooltip>
        </div>

        {/* Formula Input Box */}
        <div className="flex-1 min-w-0 relative">
          <Input
            ref={inputRef}
            value={formulaInput}
            onChange={(e) => setFormulaInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              activeColName
                ? `=TRIM([${activeColName}]) or =IF([${activeColName}] > 0, "Valid", "Invalid")`
                : '=TRIM([ColumnName])'
            }
            className="h-7 text-xs font-mono px-2.5 bg-background border-border/80 focus-visible:ring-1 focus-visible:ring-primary w-full text-foreground"
          />
        </div>

        {/* Quick Examples Helper */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground gap-1 hidden md:flex shrink-0"
            >
              <Sparkles className="w-3 h-3 text-primary" />
              <span>Examples</span>
              <ChevronDown className="w-2.5 h-2.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64 text-xs">
            <DropdownMenuLabel className="text-[11px]">Quick Formula Templates</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                setFormulaInput(`=TRIM([${activeColName || 'Column'}])`);
                inputRef.current?.focus();
              }}
              className="cursor-pointer font-mono text-[11px]"
            >
              =TRIM([{activeColName || 'Column'}])
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                setFormulaInput(`=UPPER([${activeColName || 'Column'}])`);
                inputRef.current?.focus();
              }}
              className="cursor-pointer font-mono text-[11px]"
            >
              =UPPER([{activeColName || 'Column'}])
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                setFormulaInput(`=COALESCE([${activeColName || 'Column'}], "Not Provided")`);
                inputRef.current?.focus();
              }}
              className="cursor-pointer font-mono text-[11px]"
            >
              =COALESCE([{activeColName || 'Column'}], "Not Provided")
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                setFormulaInput(`=ROUND([${activeColName || 'Column'}], 2)`);
                inputRef.current?.focus();
              }}
              className="cursor-pointer font-mono text-[11px]"
            >
              =ROUND([{activeColName || 'Column'}], 2)
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Real-time Syntax Help & Live Preview Bar (shown when typing formula) */}
      {(activeFnDef || livePreview) && (
        <div className="flex items-center justify-between px-3 py-1 bg-muted/40 border-t border-border/50 text-[11px] text-muted-foreground gap-3">
          {/* Syntax tip */}
          <div className="flex items-center gap-1.5 truncate">
            {activeFnDef ? (
              <>
                <Badge variant="outline" className="text-[9px] h-4 px-1 font-mono text-primary border-primary/30">
                  {activeFnDef.name}
                </Badge>
                <span className="font-mono text-foreground font-medium">{activeFnDef.syntax}</span>
                <span className="hidden sm:inline text-muted-foreground">— {activeFnDef.description}</span>
              </>
            ) : (
              <span className="flex items-center gap-1">
                <Code2 className="w-3 h-3 text-primary" />
                <span>Press Enter to evaluate across {rows.length.toLocaleString()} rows</span>
              </span>
            )}
          </div>

          {/* Live Preview Sample */}
          {livePreview && (
            <div className="flex items-center gap-2 shrink-0 font-mono text-[10px]">
              {livePreview.success ? (
                <div className="flex items-center gap-1.5 bg-background/80 px-2 py-0.5 rounded border border-border/60">
                  <span className="text-muted-foreground">Preview:</span>
                  <span className="text-muted-foreground line-through max-w-20 truncate">
                    {String(livePreview.before ?? 'null')}
                  </span>
                  <span>→</span>
                  <span className="text-success font-semibold max-w-28 truncate">
                    {String(livePreview.after ?? '')}
                  </span>
                </div>
              ) : (
                <span className="text-destructive font-sans">{livePreview.error}</span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
