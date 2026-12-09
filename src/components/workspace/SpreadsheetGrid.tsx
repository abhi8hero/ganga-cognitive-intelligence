import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWorkspace } from '@/contexts/WorkspaceContext';
import { cn } from '@/lib/utils';
import { profileColumn } from '@/lib/dataProfiler';
import type { RowData, ColumnSchema } from '@/types';
import {
  ArrowUp, ArrowDown, Search, X, ChevronDown, Filter, Wrench, SlidersHorizontal, Wand2,
  FunctionSquare, Cpu, Plus, Minus, Trash2, Copy, Scissors, ClipboardPaste, ArrowDownAZ,
  ArrowUpZA, MoreHorizontal
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { createManualLog } from '@/lib/cleaningEngine';
import { detectErrors } from '@/lib/errorDetector';
import { toast } from 'sonner';
import DaxFormulaBar from './DaxFormulaBar';

const ROW_HEIGHT = 28;
const COL_MIN_WIDTH = 120;
const COL_MAX_WIDTH = 340;
const ROW_NUM_WIDTH = 58;
const OVERSCAN = 10;

interface EditingCell {
  rowIndex: number;
  columnName: string;
  value: string;
}

interface ContextMenuState {
  x: number;
  y: number;
  rowIndex: number;
  columnName: string;
}

export default function SpreadsheetGrid() {
  const { state, dispatch, getFilteredSortedRows, getErrorCellMap, getDuplicateRows } = useWorkspace();
  const { columns, selectedCell, sortConfig, isLoading, dataset } = state;

  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [containerHeight, setContainerHeight] = useState(400);
  const [editingCell, setEditingCell] = useState<EditingCell | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [showFormulaBar, setShowFormulaBar] = useState(true);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [customColWidths, setCustomColWidths] = useState<Record<string, number>>({});
  const editInputRef = useRef<HTMLInputElement>(null);

  const displayRows = getFilteredSortedRows();
  const errorCellMap = getErrorCellMap();
  const duplicateRows = getDuplicateRows();

  // Close context menu on outside click
  useEffect(() => {
    const handleOutsideClick = () => setContextMenu(null);
    window.addEventListener('click', handleOutsideClick);
    return () => window.removeEventListener('click', handleOutsideClick);
  }, []);

  // Column quality profiles for header indicators (fast sampling for huge datasets up to 100k+ rows)
  const columnProfiles = useMemo(() => {
    const sample = state.rows.length > 5_000 ? state.rows.slice(0, 5_000) : state.rows;
    const map = new Map<string, ReturnType<typeof profileColumn>>();
    for (const col of columns) {
      map.set(col.name, profileColumn(sample, col));
    }
    return map;
  }, [state.rows, columns]);

  // Apply search highlight filter
  const filteredRows = searchQuery.trim()
    ? displayRows.filter((row) =>
        Object.values(row).some((v) =>
          String(v ?? '').toLowerCase().includes(searchQuery.toLowerCase())
        )
      )
    : displayRows;

  // Virtual rendering
  const totalHeight = filteredRows.length * ROW_HEIGHT;
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(containerHeight / ROW_HEIGHT) + OVERSCAN * 2;
  const endIndex = Math.min(filteredRows.length, startIndex + visibleCount);
  const visibleRows = filteredRows.slice(startIndex, endIndex);
  const topPad = startIndex * ROW_HEIGHT;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setContainerHeight(el.clientHeight));
    ro.observe(el);
    setContainerHeight(el.clientHeight);
    return () => ro.disconnect();
  }, []);

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  // Column width: auto-calculate from sample values or custom user override
  const getColWidth = useCallback((colName: string) => {
    if (customColWidths[colName]) {
      return customColWidths[colName];
    }
    const headerLen = colName.length;
    const col = columns.find((c) => c.name === colName);
    const maxSample = Math.max(...(col?.sampleValues ?? []).map((s) => s.length), 0);
    const raw = Math.max(headerLen, maxSample) * 8 + 32;
    return Math.min(COL_MAX_WIDTH, Math.max(COL_MIN_WIDTH, raw));
  }, [columns, customColWidths]);

  const handleAutoFitColumn = useCallback((colName: string) => {
    let maxLen = colName.length;
    const sample = state.rows.slice(0, 100);
    for (const r of sample) {
      const val = String((r as RowData)[colName] ?? '');
      if (val.length > maxLen) maxLen = val.length;
    }
    const computed = Math.min(COL_MAX_WIDTH, Math.max(COL_MIN_WIDTH, maxLen * 8 + 40));
    setCustomColWidths((prev) => ({ ...prev, [colName]: computed }));
    toast.info(`Auto-fitted width for "${colName}"`);
  }, [state.rows]);

  const handleCellClick = useCallback((rowIndex: number, columnName: string) => {
    dispatch({ type: 'SELECT_CELL', rowIndex, columnName });
    setEditingCell(null);
  }, [dispatch]);

  const handleCellDoubleClick = useCallback((rowIndex: number, columnName: string, value: string) => {
    dispatch({ type: 'SELECT_CELL', rowIndex, columnName });
    setEditingCell({ rowIndex, columnName, value: value ?? '' });
    setTimeout(() => editInputRef.current?.focus(), 50);
  }, [dispatch]);

  const commitEditAndNavigate = useCallback((moveDirection?: 'down' | 'right' | 'left' | 'up') => {
    if (!editingCell) return;
    const { rowIndex, columnName, value } = editingCell;
    const actualRow = filteredRows[rowIndex];
    if (!actualRow) return;

    const actualIndex = state.rows.indexOf(actualRow);
    if (actualIndex === -1) return;

    const newRows = state.rows.map((r, i) =>
      i === actualIndex ? { ...r, [columnName]: value } : r
    );
    dispatch({ type: 'SET_ROWS', rows: newRows, pushUndo: true });

    if (dataset) {
      const log = createManualLog(dataset.id, 'Cell Edit', `Edited cell [Row ${rowIndex + 1}, ${columnName}]`, 1, [columnName]);
      dispatch({ type: 'ADD_LOG', log });
    }

    const { errors: newErrors } = detectErrors(newRows, state.columns, dataset?.id ?? 'local');
    dispatch({ type: 'SET_ERRORS', errors: newErrors });

    setEditingCell(null);

    // Navigate to next cell if requested
    if (moveDirection) {
      const colIdx = columns.findIndex((c) => c.name === columnName);
      if (moveDirection === 'down' && rowIndex < filteredRows.length - 1) {
        dispatch({ type: 'SELECT_CELL', rowIndex: rowIndex + 1, columnName });
      } else if (moveDirection === 'right') {
        if (colIdx < columns.length - 1) {
          dispatch({ type: 'SELECT_CELL', rowIndex, columnName: columns[colIdx + 1].name });
        } else if (rowIndex < filteredRows.length - 1) {
          dispatch({ type: 'SELECT_CELL', rowIndex: rowIndex + 1, columnName: columns[0].name });
        }
      } else if (moveDirection === 'left') {
        if (colIdx > 0) {
          dispatch({ type: 'SELECT_CELL', rowIndex, columnName: columns[colIdx - 1].name });
        }
      } else if (moveDirection === 'up' && rowIndex > 0) {
        dispatch({ type: 'SELECT_CELL', rowIndex: rowIndex - 1, columnName });
      }
    }
  }, [editingCell, filteredRows, state.rows, state.columns, columns, dispatch, dataset]);

  const commitEdit = useCallback(() => {
    commitEditAndNavigate();
  }, [commitEditAndNavigate]);

  const cancelEdit = useCallback(() => setEditingCell(null), []);

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitEditAndNavigate('down');
    } else if (e.key === 'Tab') {
      e.preventDefault();
      commitEditAndNavigate(e.shiftKey ? 'left' : 'right');
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelEdit();
    }
    e.stopPropagation();
  }, [commitEditAndNavigate, cancelEdit]);

  // Excel-style Add Row
  const handleAddRow = useCallback((targetIndex?: number) => {
    const blankRow: RowData = { _row_index: state.rows.length };
    for (const c of columns) {
      blankRow[c.name] = '';
    }

    const insertAt = targetIndex !== undefined ? targetIndex : state.rows.length;
    const newRows = [...state.rows];
    newRows.splice(insertAt, 0, blankRow);

    // Reindex
    const reindexed = newRows.map((r, i) => ({ ...r, _row_index: i }));
    dispatch({ type: 'SET_ROWS', rows: reindexed, pushUndo: true });

    if (dataset) {
      const log = createManualLog(dataset.id, 'Add Row', `Inserted new row at index ${insertAt + 1}`, 1, []);
      dispatch({ type: 'ADD_LOG', log });
    }

    dispatch({ type: 'SELECT_CELL', rowIndex: insertAt, columnName: columns[0]?.name ?? '' });
    toast.success(`Row added at #${insertAt + 1}`);
  }, [state.rows, columns, dispatch, dataset]);

  // Excel-style Delete Row
  const handleDeleteRow = useCallback((rowIndex: number) => {
    if (state.rows.length <= 1) {
      toast.warning('A dataset must have at least one row.');
      return;
    }
    const newRows = state.rows.filter((_, i) => i !== rowIndex).map((r, i) => ({ ...r, _row_index: i }));
    dispatch({ type: 'SET_ROWS', rows: newRows, pushUndo: true });

    if (dataset) {
      const log = createManualLog(dataset.id, 'Delete Row', `Deleted row #${rowIndex + 1}`, 1, []);
      dispatch({ type: 'ADD_LOG', log });
    }

    const { errors: newErrors } = detectErrors(newRows, state.columns, dataset?.id ?? 'local');
    dispatch({ type: 'SET_ERRORS', errors: newErrors });

    toast.success(`Deleted row #${rowIndex + 1}`);
  }, [state.rows, state.columns, dispatch, dataset]);

  // Excel-style Add Column
  const handleAddColumn = useCallback((afterColName?: string) => {
    // Generate next default column letter
    const existingNames = new Set(columns.map((c) => c.name));
    let nextLetter = 'A';
    for (let code = 65; code <= 90; code++) {
      const char = String.fromCharCode(code);
      if (!existingNames.has(char)) {
        nextLetter = char;
        break;
      }
    }
    if (existingNames.has(nextLetter)) {
      nextLetter = `Col_${columns.length + 1}`;
    }

    const colNameInput = window.prompt('Enter new column name:', nextLetter);
    if (!colNameInput || !colNameInput.trim()) return;
    const colName = colNameInput.trim();

    if (existingNames.has(colName)) {
      toast.error(`Column "${colName}" already exists.`);
      return;
    }

    const newCol: ColumnSchema = {
      name: colName,
      originalName: colName,
      type: 'string',
      uniqueCount: 0,
      nullCount: state.rows.length,
      sampleValues: [],
    };

    let newCols = [...columns];
    if (afterColName) {
      const idx = columns.findIndex((c) => c.name === afterColName);
      if (idx !== -1) {
        newCols.splice(idx + 1, 0, newCol);
      } else {
        newCols.push(newCol);
      }
    } else {
      newCols.push(newCol);
    }

    const newRows = state.rows.map((r) => ({ ...r, [colName]: '' }));
    dispatch({ type: 'SET_COLUMNS', columns: newCols });
    dispatch({ type: 'SET_ROWS', rows: newRows, pushUndo: true });

    if (dataset) {
      const log = createManualLog(dataset.id, 'Add Column', `Created column "${colName}"`, state.rows.length, [colName]);
      dispatch({ type: 'ADD_LOG', log });
    }

    dispatch({ type: 'SELECT_CELL', rowIndex: selectedCell?.rowIndex ?? 0, columnName: colName });
    toast.success(`Created column "${colName}"`);
  }, [columns, state.rows, selectedCell, dispatch, dataset]);

  // Clipboard Copy (TSV / plain text)
  const handleClipboardCopy = useCallback(() => {
    if (!selectedCell) return;
    const { rowIndex, columnName } = selectedCell;
    const row = filteredRows[rowIndex];
    if (!row) return;
    const val = String((row as RowData)[columnName] ?? '');
    navigator.clipboard.writeText(val);
    toast.info(`Copied cell [${columnName}${rowIndex + 1}]: "${val}"`);
  }, [selectedCell, filteredRows]);

  // Clipboard Cut
  const handleClipboardCut = useCallback(() => {
    if (!selectedCell) return;
    const { rowIndex, columnName } = selectedCell;
    const actualRow = filteredRows[rowIndex];
    if (!actualRow) return;
    const actualIndex = state.rows.indexOf(actualRow);
    if (actualIndex === -1) return;

    const val = String((actualRow as RowData)[columnName] ?? '');
    navigator.clipboard.writeText(val);

    const newRows = state.rows.map((r, i) =>
      i === actualIndex ? { ...r, [columnName]: '' } : r
    );
    dispatch({ type: 'SET_ROWS', rows: newRows, pushUndo: true });
    toast.info(`Cut cell [${columnName}${rowIndex + 1}]`);
  }, [selectedCell, filteredRows, state.rows, dispatch]);

  // Clipboard Paste (multi-cell TSV / Excel paste support)
  const handleClipboardPaste = useCallback(async () => {
    if (!selectedCell) return;
    try {
      const text = await navigator.clipboard.readText();
      if (!text) return;

      const { rowIndex: startRow, columnName: startCol } = selectedCell;
      const startColIdx = columns.findIndex((c) => c.name === startCol);
      if (startColIdx === -1) return;

      // Parse lines and tab-separated values
      const lines = text.split(/\r?\n/).filter((l, idx, arr) => idx < arr.length - 1 || l.trim().length > 0);
      if (lines.length === 0) return;

      let currentRows = [...state.rows];
      let currentCols = [...columns];

      // Auto-expand rows if needed
      const neededRows = startRow + lines.length;
      while (currentRows.length < neededRows) {
        const blankRow: RowData = { _row_index: currentRows.length };
        for (const c of currentCols) blankRow[c.name] = '';
        currentRows.push(blankRow);
      }

      // Check max cols needed
      let maxColsNeeded = 0;
      for (const line of lines) {
        const cells = line.split('\t');
        if (cells.length > maxColsNeeded) maxColsNeeded = cells.length;
      }

      // Auto-expand cols if needed
      const neededCols = startColIdx + maxColsNeeded;
      while (currentCols.length < neededCols) {
        const nextLetter = String.fromCharCode(65 + currentCols.length);
        const newColName = currentCols.some((c) => c.name === nextLetter) ? `Col_${currentCols.length + 1}` : nextLetter;
        const newCol: ColumnSchema = {
          name: newColName,
          originalName: newColName,
          type: 'string',
          uniqueCount: 0,
          nullCount: currentRows.length,
          sampleValues: [],
        };
        currentCols.push(newCol);
        currentRows = currentRows.map((r) => ({ ...r, [newColName]: '' }));
      }

      // Apply pasted values
      for (let r = 0; r < lines.length; r++) {
        const cells = lines[r].split('\t');
        const targetRowIdx = startRow + r;
        for (let c = 0; c < cells.length; c++) {
          const targetColName = currentCols[startColIdx + c]?.name;
          if (targetColName && currentRows[targetRowIdx]) {
            currentRows[targetRowIdx] = {
              ...currentRows[targetRowIdx],
              [targetColName]: cells[c].trim(),
            };
          }
        }
      }

      dispatch({ type: 'SET_COLUMNS', columns: currentCols });
      dispatch({ type: 'SET_ROWS', rows: currentRows, pushUndo: true });

      if (dataset) {
        const log = createManualLog(dataset.id, 'Paste Data', `Pasted ${lines.length} rows starting at [${startCol}${startRow + 1}]`, lines.length, []);
        dispatch({ type: 'ADD_LOG', log });
      }

      toast.success(`Pasted ${lines.length} row(s) × ${maxColsNeeded} col(s)`);
    } catch {
      toast.error('Unable to read clipboard. Please grant clipboard permissions.');
    }
  }, [selectedCell, columns, state.rows, dispatch, dataset]);

  // Global Grid Container KeyDown (Arrows, Tab, Enter, Delete, Typing)
  const handleGridKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    // If already editing, let edit input handle it
    if (editingCell) return;
    if (!selectedCell) return;

    const { rowIndex, columnName } = selectedCell;
    const colIdx = columns.findIndex((c) => c.name === columnName);

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (rowIndex < filteredRows.length - 1) {
        dispatch({ type: 'SELECT_CELL', rowIndex: rowIndex + 1, columnName });
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (rowIndex > 0) {
        dispatch({ type: 'SELECT_CELL', rowIndex: rowIndex - 1, columnName });
      }
    } else if (e.key === 'ArrowRight' || (e.key === 'Tab' && !e.shiftKey)) {
      e.preventDefault();
      if (colIdx < columns.length - 1) {
        dispatch({ type: 'SELECT_CELL', rowIndex, columnName: columns[colIdx + 1].name });
      } else if (rowIndex < filteredRows.length - 1) {
        dispatch({ type: 'SELECT_CELL', rowIndex: rowIndex + 1, columnName: columns[0].name });
      }
    } else if (e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey)) {
      e.preventDefault();
      if (colIdx > 0) {
        dispatch({ type: 'SELECT_CELL', rowIndex, columnName: columns[colIdx - 1].name });
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const currentVal = String((filteredRows[rowIndex] as RowData)?.[columnName] ?? '');
      setEditingCell({ rowIndex, columnName, value: currentVal });
      setTimeout(() => editInputRef.current?.focus(), 50);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      const actualRow = filteredRows[rowIndex];
      if (!actualRow) return;
      const actualIndex = state.rows.indexOf(actualRow);
      if (actualIndex === -1) return;

      const newRows = state.rows.map((r, i) =>
        i === actualIndex ? { ...r, [columnName]: '' } : r
      );
      dispatch({ type: 'SET_ROWS', rows: newRows, pushUndo: true });
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      handleClipboardCopy();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
      e.preventDefault();
      handleClipboardPaste();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x') {
      e.preventDefault();
      handleClipboardCut();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // Direct typing starts cell edit with that typed character (Excel behavior)
      e.preventDefault();
      setEditingCell({ rowIndex, columnName, value: e.key });
      setTimeout(() => editInputRef.current?.focus(), 50);
    }
  }, [editingCell, selectedCell, columns, filteredRows, state.rows, dispatch, handleClipboardCopy, handleClipboardPaste, handleClipboardCut]);

  // Context Menu Handler
  const handleCellContextMenu = useCallback((e: React.MouseEvent, rowIndex: number, columnName: string) => {
    e.preventDefault();
    dispatch({ type: 'SELECT_CELL', rowIndex, columnName });
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      rowIndex,
      columnName,
    });
  }, [dispatch]);

  const handleSort = (colName: string) => {
    if (sortConfig?.column === colName) {
      if (sortConfig.direction === 'asc') {
        dispatch({ type: 'SET_SORT', config: { column: colName, direction: 'desc' } });
      } else {
        dispatch({ type: 'SET_SORT', config: null });
      }
    } else {
      dispatch({ type: 'SET_SORT', config: { column: colName, direction: 'asc' } });
    }
  };

  const handleFilterColumn = (colName: string, op: 'is_empty' | 'is_not_empty') => {
    const existing = state.filters.filter((f) => f.column !== colName);
    dispatch({
      type: 'SET_FILTERS',
      filters: [...existing, { column: colName, value: '', operator: op }],
    });
    toast.info(`Filter applied: ${colName} ${op.replace('_', ' ')}`);
  };

  const handleRenameColumn = (oldName: string) => {
    const newName = window.prompt(`Rename column "${oldName}" to:`, oldName);
    if (!newName || newName === oldName || !newName.trim()) return;

    const newColumns = columns.map((c) => c.name === oldName ? { ...c, name: newName.trim() } : c);
    const newRows = state.rows.map((r) => {
      const nr = { ...r };
      nr[newName.trim()] = r[oldName];
      delete nr[oldName];
      return nr;
    });
    dispatch({ type: 'SET_COLUMNS', columns: newColumns });
    dispatch({ type: 'SET_ROWS', rows: newRows, pushUndo: true });
    if (dataset) {
      const log = createManualLog(dataset.id, 'Rename Column', `Renamed "${oldName}" to "${newName.trim()}"`, 0, [newName.trim()]);
      dispatch({ type: 'ADD_LOG', log });
    }
    toast.success(`Renamed "${oldName}" to "${newName.trim()}"`);
  };

  const handleDeleteColumn = (colName: string) => {
    if (!window.confirm(`Delete column "${colName}"? This cannot be undone.`)) return;
    const newCols = columns.filter((c) => c.name !== colName);
    const newRows = state.rows.map((r) => {
      const nr = { ...r };
      delete nr[colName];
      return nr;
    });
    dispatch({ type: 'SET_COLUMNS', columns: newCols });
    dispatch({ type: 'SET_ROWS', rows: newRows, pushUndo: true });
    if (dataset) {
      const log = createManualLog(dataset.id, 'Delete Column', `Deleted column "${colName}"`, newRows.length, [colName]);
      dispatch({ type: 'ADD_LOG', log });
    }
    toast.success(`Deleted column "${colName}"`);
  };

  const getCellClassName = (rowIndex: number, colName: string, isDuplicate: boolean, value: string | number | boolean | null) => {
    const key = `${rowIndex}::${colName}`;
    const errs = errorCellMap.get(key) ?? [];
    const hasError = errs.length > 0;
    const isEmpty = value === null || value === undefined || String(value).trim() === '';

    return cn(
      'adcp-cell border-r border-b border-border',
      hasError && 'error',
      isDuplicate && !hasError && 'duplicate',
      isEmpty && !hasError && 'null-cell',
      selectedCell?.rowIndex === rowIndex && selectedCell?.columnName === colName && 'selected'
    );
  };

  if (!dataset) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted-foreground text-sm">
        Upload a dataset to get started
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 min-w-0">
      {/* Power BI / Excel Style DAX Formula Bar */}
      {showFormulaBar && <DaxFormulaBar />}

      {/* Grid toolbar */}
      <div className="flex items-center gap-2 px-3 h-9 border-b border-border bg-card shrink-0">
        <span className="text-xs text-muted-foreground flex items-center gap-1.5">
          <span>{filteredRows.length.toLocaleString()} of {state.rows.length.toLocaleString()} rows</span>
          {searchQuery && ' (filtered)'}
          {state.rows.length >= 10_000 && (
            <Badge variant="outline" className="text-[9px] h-4 px-1 gap-1 border-primary/30 text-primary font-mono hidden sm:inline-flex">
              <Cpu className="w-2.5 h-2.5" />
              <span>Virtualized 60fps</span>
            </Badge>
          )}
        </span>
        <div className="flex-1" />

        {/* Formula Bar Toggle */}
        <Button
          variant="ghost"
          size="sm"
          className={cn(
            'h-7 px-2 text-xs gap-1 font-mono text-muted-foreground hover:text-foreground',
            showFormulaBar && 'text-primary bg-primary/10'
          )}
          onClick={() => setShowFormulaBar((v) => !v)}
          title="Toggle DAX / Excel Formula Bar"
        >
          <FunctionSquare className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">fx Formula</span>
        </Button>

        {/* Excel-style Data Entry Quick Action Buttons */}
        <div className="flex items-center gap-1 border-l border-border/70 pl-2">
          <Button
            variant="outline"
            size="sm"
            className="h-7 px-2 text-xs gap-1 border-border/70 hover:bg-muted font-medium"
            onClick={() => handleAddRow()}
            title="Add new row to table (+ Row)"
          >
            <Plus className="w-3 h-3 text-primary" />
            <span>Row</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-7 px-2 text-xs gap-1 border-border/70 hover:bg-muted font-medium"
            onClick={() => handleAddColumn()}
            title="Add new column to table (+ Col)"
          >
            <Plus className="w-3 h-3 text-primary" />
            <span>Col</span>
          </Button>
        </div>
        {showSearch && (
          <div className="relative w-48">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-muted-foreground" />
            <Input
              className="h-6 pl-6 pr-6 text-xs"
              placeholder="Search..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
            />
            {searchQuery && (
              <button className="absolute right-2 top-1/2 -translate-y-1/2" onClick={() => setSearchQuery('')}>
                <X className="w-3 h-3 text-muted-foreground" />
              </button>
            )}
          </div>
        )}
        <Button
          variant="ghost"
          size="icon"
          className={cn('h-6 w-6', showSearch && 'text-primary')}
          onClick={() => { setShowSearch((v) => !v); if (showSearch) setSearchQuery(''); }}
          title="Search"
        >
          <Search className="w-3.5 h-3.5" />
        </Button>
        {state.filters.length > 0 && (
          <Button variant="ghost" size="icon" className="h-6 w-6 text-warning" onClick={() => dispatch({ type: 'SET_FILTERS', filters: [] })} title="Clear filters">
            <Filter className="w-3.5 h-3.5" />
          </Button>
        )}

        {/* Smart Clean & Manual Cleaning & Rule Transforms buttons */}
        <div className="flex items-center gap-1.5 border-l border-border/70 pl-2 ml-1">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2.5 text-xs gap-1.5 font-medium transition-colors border border-primary/50 text-primary bg-primary/10 hover:bg-primary/20 shadow-glow"
            onClick={() => dispatch({ type: 'SET_SMART_CLEAN_OPEN', open: true })}
            title="Open Smart Clean & Quality Remediation modal"
          >
            <Wand2 className="w-3.5 h-3.5 shrink-0 text-primary" />
            <span>Smart Clean</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className={cn(
              'h-7 px-2.5 text-xs gap-1.5 font-medium transition-colors border',
              state.activeToolPanel === 'manual'
                ? 'bg-primary text-primary-foreground border-primary shadow-sm hover:bg-primary/90 hover:text-primary-foreground'
                : 'border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted'
            )}
            onClick={() =>
              dispatch({
                type: 'SET_ACTIVE_TOOL_PANEL',
                panel: state.activeToolPanel === 'manual' ? null : 'manual',
              })
            }
            title="Toggle Manual Cleaning panel"
          >
            <Wrench className="w-3.5 h-3.5 shrink-0" />
            <span>Manual Cleaning</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className={cn(
              'h-7 px-2.5 text-xs gap-1.5 font-medium transition-colors border',
              state.activeToolPanel === 'rules'
                ? 'bg-primary text-primary-foreground border-primary shadow-sm hover:bg-primary/90 hover:text-primary-foreground'
                : 'border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted'
            )}
            onClick={() =>
              dispatch({
                type: 'SET_ACTIVE_TOOL_PANEL',
                panel: state.activeToolPanel === 'rules' ? null : 'rules',
              })
            }
            title="Toggle Rule Transforms panel"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>Rule Transforms</span>
          </Button>
        </div>
      </div>

      {/* Loading indicator */}
      {isLoading && (
        <div className="relative overflow-hidden h-0.5 shrink-0">
          <div className="absolute inset-0 bg-muted" />
          <div className="adcp-loading-bar absolute inset-y-0 left-0 right-0" />
        </div>
      )}

      {/* Scrollable grid */}
      <div
        ref={containerRef}
        tabIndex={0}
        onKeyDown={handleGridKeyDown}
        className="flex-1 overflow-auto min-h-0 min-w-0 outline-none focus:ring-1 focus:ring-primary/20"
        onScroll={handleScroll}
      >
        <div className="inline-block min-w-full">
          {/* Header row */}
          <div className="flex sticky top-0 z-20">
            {/* Row number header */}
            <div
              className="adcp-header-cell sticky left-0 z-30 bg-muted border-r border-b border-border"
              style={{ width: ROW_NUM_WIDTH, minWidth: ROW_NUM_WIDTH }}
            >
              #
            </div>
            {/* Column headers */}
            {columns.map((col) => {
              const isSorted = sortConfig?.column === col.name;
              const width = getColWidth(col.name);
              const profile = columnProfiles.get(col.name);
              return (
                <div
                  key={col.name}
                  className="adcp-header-cell group relative flex flex-col justify-center gap-0.5 cursor-pointer select-none"
                  style={{ width, minWidth: COL_MIN_WIDTH }}
                  onClick={() => handleSort(col.name)}
                >
                  <div className="flex items-center gap-1 w-full min-w-0">
                    <span className="truncate flex-1 text-xs">{col.name}</span>
                    {isSorted ? (
                      sortConfig?.direction === 'asc'
                        ? <ArrowUp className="w-3 h-3 shrink-0 text-primary" />
                        : <ArrowDown className="w-3 h-3 shrink-0 text-primary" />
                    ) : (
                      <ArrowUp className="w-3 h-3 shrink-0 opacity-0 group-hover:opacity-30" />
                    )}
                    {/* Column menu */}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          className="opacity-0 group-hover:opacity-100 h-5 w-5 flex items-center justify-center rounded hover:bg-muted-foreground/20 transition-opacity shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <ChevronDown className="w-3 h-3" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent className="w-44">
                        <DropdownMenuItem className="text-xs gap-2" onClick={() => handleSort(col.name)}>
                          <ArrowUp className="w-3 h-3" /> Sort Ascending
                        </DropdownMenuItem>
                        <DropdownMenuItem className="text-xs gap-2" onClick={() => { dispatch({ type: 'SET_SORT', config: { column: col.name, direction: 'desc' } }); }}>
                          <ArrowDown className="w-3 h-3" /> Sort Descending
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="text-xs gap-2" onClick={() => handleFilterColumn(col.name, 'is_empty')}>
                          <Filter className="w-3 h-3" /> Filter: Empty only
                        </DropdownMenuItem>
                        <DropdownMenuItem className="text-xs gap-2" onClick={() => handleFilterColumn(col.name, 'is_not_empty')}>
                          <Filter className="w-3 h-3" /> Filter: Non-empty only
                        </DropdownMenuItem>
                        <DropdownMenuItem className="text-xs gap-2" onClick={() => handleAutoFitColumn(col.name)}>
                          Auto-fit Column Width
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="text-xs" onClick={() => handleRenameColumn(col.name)}>
                          Rename Column
                        </DropdownMenuItem>
                        <DropdownMenuItem className="text-xs text-destructive" onClick={() => handleDeleteColumn(col.name)}>
                          Delete Column
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  {profile && (
                    <div className="flex items-center gap-1.5 w-full min-w-0">
                      <span className="adcp-type-badge shrink-0">{profile.displayType}</span>
                      <span className="text-[9px] text-muted-foreground shrink-0 font-data" title={`${profile.distinctCount.toLocaleString()} distinct values`}>
                        {profile.distinctCount >= 1000 ? `${Math.round(profile.distinctCount / 1000)}k` : profile.distinctCount} uniq
                      </span>
                      <div className="flex-1 min-w-0" title={`Valid ${profile.validPct}% · Empty ${profile.emptyPct}% · Invalid ${profile.invalidPct}%`}>
                        <div className="adcp-quality-bar">
                          {profile.validPct > 0 && <div className="adcp-quality-bar-seg bg-success" style={{ width: `${profile.validPct}%` }} />}
                          {profile.emptyPct > 0 && <div className="adcp-quality-bar-seg bg-warning" style={{ width: `${profile.emptyPct}%` }} />}
                          {profile.invalidPct > 0 && <div className="adcp-quality-bar-seg bg-destructive" style={{ width: `${profile.invalidPct}%` }} />}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Quick Add Column Header Button */}
            <div
              className="adcp-header-cell flex items-center justify-center cursor-pointer hover:bg-primary/20 text-muted-foreground hover:text-primary transition-colors border-r border-b border-border font-medium text-xs gap-1 select-none shrink-0"
              style={{ width: 68, minWidth: 68 }}
              onClick={() => handleAddColumn()}
              title="Add new column (+)"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Col</span>
            </div>
          </div>

          {/* Virtual rows */}
          <div style={{ height: totalHeight, position: 'relative' }}>
            <div style={{ transform: `translateY(${topPad}px)` }}>
              {visibleRows.map((row, vi) => {
                const rowIndex = startIndex + vi;
                const isDuplicate = duplicateRows.has(rowIndex);

                return (
                  <div key={rowIndex} className={cn('flex group/row', isDuplicate && 'bg-error-highlight-bg/20')}>
                    {/* Row number with + and - structural controls (Excel style) */}
                    <div
                      className="adcp-row-number sticky left-0 z-10 flex items-center justify-between px-1 select-none"
                      style={{ width: ROW_NUM_WIDTH, minWidth: ROW_NUM_WIDTH, height: ROW_HEIGHT }}
                      onContextMenu={(e) => handleCellContextMenu(e, rowIndex, columns[0]?.name ?? '')}
                    >
                      <span className="text-[11px] font-mono text-muted-foreground truncate group-hover/row:hidden">
                        {rowIndex + 1}
                      </span>
                      {/* Hover controls: delete row (-) and insert row (+) */}
                      <div className="hidden group-hover/row:flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); handleDeleteRow(rowIndex); }}
                          className="w-4 h-4 rounded hover:bg-destructive/20 text-muted-foreground hover:text-destructive flex items-center justify-center transition-colors"
                          title={`Delete row #${rowIndex + 1}`}
                        >
                          <Minus className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); handleAddRow(rowIndex + 1); }}
                          className="w-4 h-4 rounded hover:bg-primary/20 text-muted-foreground hover:text-primary flex items-center justify-center transition-colors"
                          title={`Insert row below #${rowIndex + 1}`}
                        >
                          <Plus className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    </div>

                    {/* Data cells */}
                    {columns.map((col) => {
                      const value = (row as RowData)[col.name];
                      const displayVal = value === null || value === undefined ? '' : String(value);
                      const isEditing = editingCell?.rowIndex === rowIndex && editingCell?.columnName === col.name;
                      const width = getColWidth(col.name);

                      return (
                        <div
                          key={col.name}
                          className={getCellClassName(rowIndex, col.name, isDuplicate, value ?? null)}
                          style={{ width, minWidth: COL_MIN_WIDTH, height: ROW_HEIGHT }}
                          onClick={() => handleCellClick(rowIndex, col.name)}
                          onDoubleClick={() => handleCellDoubleClick(rowIndex, col.name, displayVal)}
                          onContextMenu={(e) => handleCellContextMenu(e, rowIndex, col.name)}
                          title={displayVal || undefined}
                        >
                          {isEditing ? (
                            <input
                              ref={editInputRef}
                              className="w-full h-full px-1 bg-card text-foreground text-xs font-data outline-none border-2 border-primary rounded-none shadow-sm"
                              value={editingCell.value}
                              onChange={(e) => setEditingCell((prev) => prev ? { ...prev, value: e.target.value } : null)}
                              onKeyDown={handleKeyDown}
                              onBlur={commitEdit}
                            />
                          ) : (
                            <span className={cn(
                              'block truncate text-xs font-data',
                              (!displayVal) ? 'text-muted-foreground/40 italic' : ''
                            )}>
                              {displayVal || '(empty)'}
                            </span>
                          )}
                        </div>
                      );
                    })}

                    {/* Spacer matching + Col header */}
                    <div className="border-r border-b border-border/50 shrink-0" style={{ width: 68, minWidth: 68, height: ROW_HEIGHT }} />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Quick Add Row bottom strip (Excel style) */}
          <div
            className="flex border-b border-border bg-card/60 hover:bg-primary/5 cursor-pointer select-none transition-colors"
            onClick={() => handleAddRow()}
            title="Click to add a new row (+)"
          >
            <div
              className="flex items-center justify-center text-primary font-bold text-xs border-r border-border"
              style={{ width: ROW_NUM_WIDTH, height: ROW_HEIGHT }}
            >
              <Plus className="w-3.5 h-3.5" />
            </div>
            <div className="flex items-center px-3 text-xs text-muted-foreground font-medium gap-1.5" style={{ height: ROW_HEIGHT }}>
              <span className="text-primary font-medium">+ Add Row</span>
              <span className="text-[10px] text-muted-foreground/60">(Row {state.rows.length + 1})</span>
            </div>
          </div>

          {/* Empty state */}
          {filteredRows.length === 0 && (
            <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
              {searchQuery ? `No rows match "${searchQuery}"` : 'No data to display. Click "+ Add Row" above to start typing!'}
            </div>
          )}
        </div>
      </div>

      {/* Excel / Power BI Style Right-Click Context Menu (Image 2) */}
      {contextMenu && (
        <div
          className="fixed z-50 min-w-48 bg-popover text-popover-foreground border border-border shadow-xl rounded-md py-1 text-xs select-none animate-in fade-in zoom-in-95"
          style={{
            left: Math.min(contextMenu.x, window.innerWidth - 200),
            top: Math.min(contextMenu.y, window.innerHeight - 340),
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-muted text-left"
            onClick={() => { handleClipboardCut(); setContextMenu(null); }}
          >
            <span className="flex items-center gap-2"><Scissors className="w-3.5 h-3.5" /> Cut</span>
            <span className="text-[10px] text-muted-foreground font-mono">Ctrl+X</span>
          </button>
          <button
            type="button"
            className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-muted text-left"
            onClick={() => { handleClipboardCopy(); setContextMenu(null); }}
          >
            <span className="flex items-center gap-2"><Copy className="w-3.5 h-3.5" /> Copy</span>
            <span className="text-[10px] text-muted-foreground font-mono">Ctrl+C</span>
          </button>
          <button
            type="button"
            className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-muted text-left"
            onClick={() => { handleClipboardPaste(); setContextMenu(null); }}
          >
            <span className="flex items-center gap-2"><ClipboardPaste className="w-3.5 h-3.5" /> Paste</span>
            <span className="text-[10px] text-muted-foreground font-mono">Ctrl+V</span>
          </button>

          <div className="h-px bg-border my-1" />

          <button
            type="button"
            className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-muted text-left"
            onClick={() => { handleAddRow(contextMenu.rowIndex); setContextMenu(null); }}
          >
            <Plus className="w-3.5 h-3.5 text-primary" /> Insert Row Above
          </button>
          <button
            type="button"
            className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-muted text-left"
            onClick={() => { handleAddRow(contextMenu.rowIndex + 1); setContextMenu(null); }}
          >
            <Plus className="w-3.5 h-3.5 text-primary" /> Insert Row Below
          </button>
          <button
            type="button"
            className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-destructive/10 text-destructive text-left"
            onClick={() => { handleDeleteRow(contextMenu.rowIndex); setContextMenu(null); }}
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete Row(s)
          </button>

          <div className="h-px bg-border my-1" />

          <button
            type="button"
            className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-muted text-left"
            onClick={() => { handleAddColumn(contextMenu.columnName); setContextMenu(null); }}
          >
            <Plus className="w-3.5 h-3.5 text-primary" /> Insert Column Right
          </button>
          <button
            type="button"
            className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-muted text-left"
            onClick={() => { handleAutoFitColumn(contextMenu.columnName); setContextMenu(null); }}
          >
            <MoreHorizontal className="w-3.5 h-3.5" /> Auto-fit Column Width
          </button>
          <button
            type="button"
            className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-muted text-left"
            onClick={() => { handleRenameColumn(contextMenu.columnName); setContextMenu(null); }}
          >
            Rename Column
          </button>
          <button
            type="button"
            className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-destructive/10 text-destructive text-left"
            onClick={() => { handleDeleteColumn(contextMenu.columnName); setContextMenu(null); }}
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete Column(s)
          </button>

          <div className="h-px bg-border my-1" />

          <button
            type="button"
            className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-muted text-left"
            onClick={() => { handleSort(contextMenu.columnName); setContextMenu(null); }}
          >
            <ArrowDownAZ className="w-3.5 h-3.5" /> Sort A to Z
          </button>
          <button
            type="button"
            className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-muted text-left"
            onClick={() => { dispatch({ type: 'SET_SORT', config: { column: contextMenu.columnName, direction: 'desc' } }); setContextMenu(null); }}
          >
            <ArrowUpZA className="w-3.5 h-3.5" /> Sort Z to A
          </button>
        </div>
      )}
    </div>
  );
}
