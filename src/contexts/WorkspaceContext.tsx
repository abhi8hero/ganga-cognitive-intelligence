import React, {
  createContext,
  useCallback,
  useContext,
  useReducer,
  useRef,
  useEffect,
} from 'react';
import type {
  CleaningLog,
  CleaningMode,
  ColumnSchema,
  DataError,
  Dataset,
  FilterConfig,
  RowData,
  SortConfig,
} from '@/types';
import { databaseService } from '@/services/databaseService';

// ─── State ───────────────────────────────────────────────────────────
export interface Snapshot {
  rows: RowData[];
  columns: ColumnSchema[];
}

export interface WorkspaceDatasetEntry {
  dataset: Dataset;
  rows: RowData[];
  originalRows: RowData[];
  columns: ColumnSchema[];
  errors: DataError[];
  logs: CleaningLog[];
  undoStack: Snapshot[];
  redoStack: Snapshot[];
  isDirty: boolean;
}

interface State {
  datasets: WorkspaceDatasetEntry[];
  activeDatasetId: string | null;
  dataset: Dataset | null;
  rows: RowData[];
  originalRows: RowData[];
  columns: ColumnSchema[];
  errors: DataError[];
  logs: CleaningLog[];
  selectedCell: { rowIndex: number; columnName: string } | null;
  sortConfig: SortConfig | null;
  filters: FilterConfig[];
  undoStack: Snapshot[];
  redoStack: Snapshot[];
  isDirty: boolean;
  isLoading: boolean;
  cleaningMode: CleaningMode;
  activeToolPanel: 'manual' | 'rules' | null;
  errorPanelOpen: boolean;
  logPanelOpen: boolean;
  rightSidebarOpen: boolean;
  leftSidebarOpen: boolean;
  smartCleanOpen: boolean;
  syncStatus: 'synced' | 'syncing' | 'idle';
}

const initialState: State = {
  datasets: [],
  activeDatasetId: null,
  dataset: null,
  rows: [],
  originalRows: [],
  columns: [],
  errors: [],
  logs: [],
  selectedCell: null,
  sortConfig: null,
  filters: [],
  undoStack: [],
  redoStack: [],
  isDirty: false,
  isLoading: false,
  cleaningMode: 'basic',
  activeToolPanel: null,
  errorPanelOpen: true,
  logPanelOpen: false,
  rightSidebarOpen: true,
  leftSidebarOpen: true,
  smartCleanOpen: false,
  syncStatus: 'synced',
};

// ─── Actions ─────────────────────────────────────────────────────────
type Action =
  | { type: 'LOAD_DATASET'; dataset: Dataset; rows: RowData[]; columns: ColumnSchema[]; errors: DataError[] }
  | { type: 'LOAD_DATASETS'; datasets: { dataset: Dataset; rows: RowData[]; columns: ColumnSchema[]; errors: DataError[] }[] }
  | { type: 'ADD_DATASET'; dataset: Dataset; rows: RowData[]; columns: ColumnSchema[]; errors: DataError[] }
  | { type: 'SWITCH_DATASET'; datasetId: string }
  | { type: 'REMOVE_DATASET'; datasetId: string }
  | { type: 'SET_ROWS'; rows: RowData[]; pushUndo?: boolean }
  | { type: 'SET_COLUMNS'; columns: ColumnSchema[] }
  | { type: 'SET_ERRORS'; errors: DataError[] }
  | { type: 'SET_DATASET_STATUS'; status: Dataset['status'] }
  | { type: 'ADD_LOG'; log: CleaningLog }
  | { type: 'ADD_LOGS'; logs: CleaningLog[] }
  | { type: 'SELECT_CELL'; rowIndex: number; columnName: string }
  | { type: 'CLEAR_SELECTION' }
  | { type: 'SET_SORT'; config: SortConfig | null }
  | { type: 'SET_FILTERS'; filters: FilterConfig[] }
  | { type: 'SET_CLEANING_MODE'; mode: CleaningMode }
  | { type: 'SET_ACTIVE_TOOL_PANEL'; panel: 'manual' | 'rules' | null }
  | { type: 'SET_SMART_CLEAN_OPEN'; open: boolean }
  | { type: 'SET_SYNC_STATUS'; status: 'synced' | 'syncing' | 'idle' }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'SET_LOADING'; loading: boolean }
  | { type: 'MARK_DIRTY'; dirty: boolean }
  | { type: 'TOGGLE_ERROR_PANEL' }
  | { type: 'TOGGLE_LOG_PANEL' }
  | { type: 'TOGGLE_RIGHT_SIDEBAR' }
  | { type: 'TOGGLE_LEFT_SIDEBAR' }
  | { type: 'RESET' };

function updateActiveEntryInDatasets(state: State, updates: Partial<WorkspaceDatasetEntry>): WorkspaceDatasetEntry[] {
  if (!state.activeDatasetId) return state.datasets;
  return state.datasets.map((entry) => {
    if (entry.dataset.id === state.activeDatasetId) {
      return {
        ...entry,
        ...updates,
      };
    }
    return entry;
  });
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'LOAD_DATASET': {
      const newEntry: WorkspaceDatasetEntry = {
        dataset: action.dataset,
        rows: action.rows,
        originalRows: action.rows,
        columns: action.columns,
        errors: action.errors,
        logs: [],
        undoStack: [],
        redoStack: [],
        isDirty: false,
      };
      // Keep up to 4 datasets
      const existing = state.datasets.filter((d) => d.dataset.id !== action.dataset.id);
      const updatedDatasets = [newEntry, ...existing].slice(0, 4);

      return {
        ...state,
        datasets: updatedDatasets,
        activeDatasetId: action.dataset.id,
        dataset: action.dataset,
        rows: action.rows,
        originalRows: action.rows,
        columns: action.columns,
        errors: action.errors,
        logs: [],
        undoStack: [],
        redoStack: [],
        isDirty: false,
        errorPanelOpen: action.errors.length > 0,
        leftSidebarOpen: true,
        rightSidebarOpen: true,
      };
    }

    case 'LOAD_DATASETS': {
      if (action.datasets.length === 0) return state;
      const entries: WorkspaceDatasetEntry[] = action.datasets.slice(0, 4).map((d) => ({
        dataset: d.dataset,
        rows: d.rows,
        originalRows: d.rows,
        columns: d.columns,
        errors: d.errors,
        logs: [],
        undoStack: [],
        redoStack: [],
        isDirty: false,
      }));

      const first = entries[0];
      return {
        ...state,
        datasets: entries,
        activeDatasetId: first.dataset.id,
        dataset: first.dataset,
        rows: first.rows,
        originalRows: first.rows,
        columns: first.columns,
        errors: first.errors,
        logs: [],
        undoStack: [],
        redoStack: [],
        isDirty: false,
        errorPanelOpen: first.errors.length > 0,
      };
    }

    case 'ADD_DATASET': {
      const newEntry: WorkspaceDatasetEntry = {
        dataset: action.dataset,
        rows: action.rows,
        originalRows: action.rows,
        columns: action.columns,
        errors: action.errors,
        logs: [],
        undoStack: [],
        redoStack: [],
        isDirty: false,
      };

      // Sync currently active fields first
      const syncedDatasets = state.activeDatasetId
        ? state.datasets.map((d) =>
            d.dataset.id === state.activeDatasetId
              ? {
                  ...d,
                  rows: state.rows,
                  columns: state.columns,
                  errors: state.errors,
                  logs: state.logs,
                  undoStack: state.undoStack,
                  redoStack: state.redoStack,
                  isDirty: state.isDirty,
                }
              : d
          )
        : state.datasets;

      const remaining = syncedDatasets.filter((d) => d.dataset.id !== action.dataset.id);
      const combined = [newEntry, ...remaining].slice(0, 4);

      return {
        ...state,
        datasets: combined,
        activeDatasetId: action.dataset.id,
        dataset: action.dataset,
        rows: action.rows,
        originalRows: action.rows,
        columns: action.columns,
        errors: action.errors,
        logs: [],
        undoStack: [],
        redoStack: [],
        isDirty: false,
        selectedCell: null,
        errorPanelOpen: action.errors.length > 0,
      };
    }

    case 'SWITCH_DATASET': {
      if (action.datasetId === state.activeDatasetId) return state;

      // 1. Sync current active dataset in datasets array
      const currentSynced = state.datasets.map((d) => {
        if (d.dataset.id === state.activeDatasetId) {
          return {
            ...d,
            dataset: state.dataset ?? d.dataset,
            rows: state.rows,
            columns: state.columns,
            errors: state.errors,
            logs: state.logs,
            undoStack: state.undoStack,
            redoStack: state.redoStack,
            isDirty: state.isDirty,
          };
        }
        return d;
      });

      // 2. Find target dataset
      const target = currentSynced.find((d) => d.dataset.id === action.datasetId);
      if (!target) return state;

      try {
        localStorage.setItem('adcp_active_dataset_id', target.dataset.id);
      } catch {}

      return {
        ...state,
        datasets: currentSynced,
        activeDatasetId: target.dataset.id,
        dataset: target.dataset,
        rows: target.rows,
        originalRows: target.originalRows,
        columns: target.columns,
        errors: target.errors,
        logs: target.logs,
        undoStack: target.undoStack,
        redoStack: target.redoStack,
        isDirty: target.isDirty,
        selectedCell: null,
        filters: [],
        sortConfig: null,
        errorPanelOpen: target.errors.length > 0,
      };
    }

    case 'REMOVE_DATASET': {
      const remaining = state.datasets.filter((d) => d.dataset.id !== action.datasetId);
      if (remaining.length === 0) {
        return {
          ...initialState,
          datasets: [],
        };
      }

      if (action.datasetId === state.activeDatasetId) {
        const next = remaining[0];
        return {
          ...state,
          datasets: remaining,
          activeDatasetId: next.dataset.id,
          dataset: next.dataset,
          rows: next.rows,
          originalRows: next.originalRows,
          columns: next.columns,
          errors: next.errors,
          logs: next.logs,
          undoStack: next.undoStack,
          redoStack: next.redoStack,
          isDirty: next.isDirty,
          selectedCell: null,
          filters: [],
          sortConfig: null,
        };
      }

      return {
        ...state,
        datasets: remaining,
      };
    }

    case 'SET_ROWS': {
      const maxDepth = state.rows.length > 100_000 ? 9 : 49;
      const newUndo = action.pushUndo
        ? [...state.undoStack.slice(-maxDepth), { rows: state.rows, columns: state.columns }]
        : state.undoStack;

      const updatedDatasets = updateActiveEntryInDatasets(state, {
        rows: action.rows,
        undoStack: newUndo,
        redoStack: action.pushUndo ? [] : state.redoStack,
        isDirty: true,
      });

      return {
        ...state,
        rows: action.rows,
        undoStack: newUndo,
        redoStack: action.pushUndo ? [] : state.redoStack,
        isDirty: true,
        datasets: updatedDatasets,
      };
    }

    case 'SET_COLUMNS': {
      const updatedDatasets = updateActiveEntryInDatasets(state, { columns: action.columns });
      return { ...state, columns: action.columns, datasets: updatedDatasets };
    }

    case 'SET_ERRORS': {
      const updatedDatasets = updateActiveEntryInDatasets(state, { errors: action.errors });
      return {
        ...state,
        errors: action.errors,
        errorPanelOpen: action.errors.length > 0 ? true : state.errorPanelOpen,
        datasets: updatedDatasets,
      };
    }

    case 'SET_DATASET_STATUS': {
      const updatedDataset = state.dataset ? { ...state.dataset, status: action.status } : null;
      const updatedDatasets = updateActiveEntryInDatasets(state, { dataset: updatedDataset ?? undefined });
      return {
        ...state,
        dataset: updatedDataset,
        datasets: updatedDatasets,
      };
    }

    case 'ADD_LOG': {
      const newLogs = [action.log, ...state.logs];
      const updatedDatasets = updateActiveEntryInDatasets(state, { logs: newLogs });
      return { ...state, logs: newLogs, datasets: updatedDatasets };
    }

    case 'ADD_LOGS': {
      const newLogs = [...action.logs, ...state.logs];
      const updatedDatasets = updateActiveEntryInDatasets(state, { logs: newLogs });
      return { ...state, logs: newLogs, datasets: updatedDatasets };
    }

    case 'SELECT_CELL':
      return { ...state, selectedCell: { rowIndex: action.rowIndex, columnName: action.columnName } };

    case 'CLEAR_SELECTION':
      return { ...state, selectedCell: null };

    case 'SET_SORT':
      return { ...state, sortConfig: action.config };

    case 'SET_FILTERS':
      return { ...state, filters: action.filters };

    case 'SET_CLEANING_MODE':
      return { ...state, cleaningMode: action.mode };

    case 'SET_ACTIVE_TOOL_PANEL':
      return {
        ...state,
        activeToolPanel: action.panel,
        rightSidebarOpen: action.panel !== null ? true : state.rightSidebarOpen,
      };

    case 'SET_SMART_CLEAN_OPEN':
      return { ...state, smartCleanOpen: action.open };

    case 'SET_SYNC_STATUS':
      return { ...state, syncStatus: action.status };

    case 'UNDO': {
      if (state.undoStack.length === 0) return state;
      const prev = state.undoStack[state.undoStack.length - 1];
      const maxDepth = state.rows.length > 100_000 ? 9 : 49;
      const newUndo = state.undoStack.slice(0, -1);
      const newRedo = [{ rows: state.rows, columns: state.columns }, ...state.redoStack.slice(0, maxDepth)];
      const updatedDatasets = updateActiveEntryInDatasets(state, {
        rows: prev.rows,
        columns: prev.columns,
        undoStack: newUndo,
        redoStack: newRedo,
        isDirty: true,
      });

      return {
        ...state,
        rows: prev.rows,
        columns: prev.columns,
        undoStack: newUndo,
        redoStack: newRedo,
        isDirty: true,
        datasets: updatedDatasets,
      };
    }

    case 'REDO': {
      if (state.redoStack.length === 0) return state;
      const next = state.redoStack[0];
      const maxDepth = state.rows.length > 100_000 ? 9 : 49;
      const newUndo = [...state.undoStack.slice(-maxDepth), { rows: state.rows, columns: state.columns }];
      const newRedo = state.redoStack.slice(1);
      const updatedDatasets = updateActiveEntryInDatasets(state, {
        rows: next.rows,
        columns: next.columns,
        undoStack: newUndo,
        redoStack: newRedo,
        isDirty: true,
      });

      return {
        ...state,
        rows: next.rows,
        columns: next.columns,
        undoStack: newUndo,
        redoStack: newRedo,
        isDirty: true,
        datasets: updatedDatasets,
      };
    }

    case 'SET_LOADING':
      return { ...state, isLoading: action.loading };

    case 'MARK_DIRTY':
      return { ...state, isDirty: action.dirty };

    case 'TOGGLE_ERROR_PANEL':
      return { ...state, errorPanelOpen: !state.errorPanelOpen };

    case 'TOGGLE_LOG_PANEL':
      return { ...state, logPanelOpen: !state.logPanelOpen };

    case 'TOGGLE_RIGHT_SIDEBAR':
      return { ...state, rightSidebarOpen: !state.rightSidebarOpen };

    case 'TOGGLE_LEFT_SIDEBAR':
      return { ...state, leftSidebarOpen: !state.leftSidebarOpen };

    case 'RESET':
      return initialState;

    default:
      return state;
  }
}

// ─── Context ─────────────────────────────────────────────────────────
interface WorkspaceContextValue {
  state: State;
  dispatch: React.Dispatch<Action>;
  switchDataset: (datasetId: string) => void;
  addDataset: (dataset: Dataset, rows: RowData[], columns: ColumnSchema[], errors?: DataError[]) => void;
  removeDataset: (datasetId: string) => void;
  openSmartClean: () => void;
  closeSmartClean: () => void;
  getFilteredSortedRows: () => RowData[];
  getErrorCellMap: () => Map<string, string[]>;
  getDuplicateRows: () => Set<number>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const errorCellMapRef = useRef<Map<string, string[]>>(new Map());
  const duplicateRowsRef = useRef<Set<number>>(new Set());

  // Background persistence sync to Supabase when active dataset is loaded/modified
  useEffect(() => {
    if (!state.dataset || state.rows.length === 0) return;
    const timer = setTimeout(() => {
      databaseService.saveDataset(
        state.dataset!,
        state.rows,
        state.columns,
        state.dataset!.status === 'cleaned',
        (state.dataset as any).version ?? 1
      ).then((saved) => {
        if (saved) {
          dispatch({ type: 'SET_SYNC_STATUS', status: 'synced' });
        }
      });
    }, 1200);

    return () => clearTimeout(timer);
  }, [state.dataset?.id, state.rows.length, state.columns.length, state.isDirty]);

  const switchDataset = useCallback((datasetId: string) => {
    dispatch({ type: 'SWITCH_DATASET', datasetId });
  }, []);

  const addDataset = useCallback((dataset: Dataset, rows: RowData[], columns: ColumnSchema[], errors: DataError[] = []) => {
    dispatch({ type: 'ADD_DATASET', dataset, rows, columns, errors });
    databaseService.saveDataset(dataset, rows, columns, false, 1);
  }, []);

  const removeDataset = useCallback((datasetId: string) => {
    dispatch({ type: 'REMOVE_DATASET', datasetId });
  }, []);

  const openSmartClean = useCallback(() => {
    dispatch({ type: 'SET_SMART_CLEAN_OPEN', open: true });
  }, []);

  const closeSmartClean = useCallback(() => {
    dispatch({ type: 'SET_SMART_CLEAN_OPEN', open: false });
  }, []);

  const getErrorCellMap = useCallback(() => {
    const map = new Map<string, string[]>();
    for (const err of state.errors) {
      if (err.row_index !== null && err.column_name) {
        const key = `${err.row_index}::${err.column_name}`;
        const existing = map.get(key) ?? [];
        map.set(key, [...existing, err.error_type]);
      }
    }
    errorCellMapRef.current = map;
    return map;
  }, [state.errors]);

  const getDuplicateRows = useCallback(() => {
    const dupes = new Set<number>();
    for (const err of state.errors) {
      if (err.error_type === 'duplicate_row' && err.row_index !== null) {
        dupes.add(err.row_index);
      }
    }
    duplicateRowsRef.current = dupes;
    return dupes;
  }, [state.errors]);

  const getFilteredSortedRows = useCallback(() => {
    let rows = [...state.rows];

    // Apply filters
    for (const filter of state.filters) {
      rows = rows.filter((row) => {
        const val = String(row[filter.column] ?? '').toLowerCase();
        const fval = filter.value.toLowerCase();
        switch (filter.operator) {
          case 'contains': return val.includes(fval);
          case 'equals': return val === fval;
          case 'starts_with': return val.startsWith(fval);
          case 'ends_with': return val.endsWith(fval);
          case 'is_empty': return val.trim() === '';
          case 'is_not_empty': return val.trim() !== '';
          default: return true;
        }
      });
    }

    // Apply sort
    if (state.sortConfig) {
      const { column, direction } = state.sortConfig;
      rows.sort((a, b) => {
        const av = String(a[column] ?? '');
        const bv = String(b[column] ?? '');
        const cmp = av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' });
        return direction === 'asc' ? cmp : -cmp;
      });
    }

    return rows;
  }, [state.rows, state.filters, state.sortConfig]);

  return (
    <WorkspaceContext.Provider
      value={{
        state,
        dispatch,
        switchDataset,
        addDataset,
        removeDataset,
        openSmartClean,
        closeSmartClean,
        getFilteredSortedRows,
        getErrorCellMap,
        getDuplicateRows,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used within WorkspaceProvider');
  return ctx;
}
