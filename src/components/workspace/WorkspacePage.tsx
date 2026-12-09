import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import TornadoLogo from '@/components/TornadoLogo';
import { useWorkspace } from '@/contexts/WorkspaceContext';
import { detectErrors } from '@/lib/errorDetector';
import { createManualLog } from '@/lib/cleaningEngine';
import { consumePendingDatasets } from '@/lib/datasetBridge';
import { databaseService, type DbDataset } from '@/services/databaseService';
import type { Dataset } from '@/types';
import TopNav from './TopNav';
import LeftSidebar from './LeftSidebar';
import RightSidebar from './RightSidebar';
import SpreadsheetGrid from './SpreadsheetGrid';
import BottomDock from './BottomDock';
import type { DockTab } from './BottomDock';
import BottomStatusBar from './BottomStatusBar';
import SmartCleanDialog from './SmartCleanDialog';
import { toast } from 'sonner';

export default function WorkspacePage() {
  const navigate = useNavigate();
  const { state, dispatch } = useWorkspace();
  const [dockTab, setDockTab] = useState<DockTab>('errors');
  const [bridgeConsumed, setBridgeConsumed] = useState(false);
  const [isRestoringFromDb, setIsRestoringFromDb] = useState(false);

  /* ── Load dataset(s) from in-memory bridge or restore from Supabase database on refresh ── */
  useEffect(() => {
    if (state.dataset || bridgeConsumed) return;
    setBridgeConsumed(true);

    const pendingList = consumePendingDatasets();
    if (pendingList && pendingList.length > 0) {
      const datasetsToLoad = pendingList.map((pending, idx) => {
        const dataset: Dataset = {
          id: pending.id || ('local-' + Date.now() + '-' + idx),
          name: pending.name,
          original_filename: pending.name,
          file_format: pending.format,
          row_count: pending.rowCount,
          column_count: pending.columnCount,
          schema_info: pending.columns,
          status: 'ready',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        return {
          dataset,
          rows: pending.rows,
          columns: pending.columns,
          errors: [],
        };
      });

      // 1. Load immediately so the IDE renders without blocking
      dispatch({
        type: 'LOAD_DATASETS',
        datasets: datasetsToLoad,
      });

      const primary = datasetsToLoad[0];
      localStorage.setItem('adcp_active_dataset_id', primary.dataset.id);

      // Save initial baseline snapshot to Supabase database for persistent refresh retrieval
      datasetsToLoad.forEach((item) => {
        databaseService.saveDataset(item.dataset, item.rows, item.columns, false, 1);
        databaseService.saveSnapshot(
          item.dataset.id,
          'Original Baseline',
          `Ingested ${item.rows.length.toLocaleString()} records from ${item.dataset.name}`,
          item.rows,
          item.columns
        );
      });

      dispatch({
        type: 'ADD_LOG',
        log: createManualLog(
          primary.dataset.id,
          'Load Dataset',
          `Loaded ${primary.rows.length.toLocaleString()} rows from ${primary.dataset.file_format.toUpperCase()}`,
          primary.rows.length,
          []
        ),
      });

      // 2. Scan for errors asynchronously for active dataset so UI stays fast
      setTimeout(() => {
        try {
          dispatch({ type: 'SET_LOADING', loading: true });
          const { errors } = detectErrors(primary.rows, primary.columns, primary.dataset.id);
          dispatch({ type: 'SET_ERRORS', errors });
        } catch (e) {
          console.error('[ADCP] Error detection failed:', e);
        } finally {
          dispatch({ type: 'SET_LOADING', loading: false });
        }
      }, 80);

      return;
    }

    // If pendingList is empty, this is a page refresh or direct visit:
    // Automatically retrieve datasets from Supabase database!
    const restoreFromDatabase = async () => {
      try {
        setIsRestoringFromDb(true);
        const dbDatasets = await databaseService.getDatasets();
        const validWithRows = (dbDatasets || []).filter(
          (d: DbDataset) => d.raw_data && Array.isArray(d.raw_data) && d.raw_data.length > 0
        );

        if (validWithRows.length > 0) {
          const toRestore = validWithRows.slice(0, 4);
          const datasetsToLoad = toRestore.map((db: DbDataset) => {
            const dataset: Dataset = {
              id: db.id,
              name: db.name,
              original_filename: db.original_filename || db.name,
              file_format: (db.file_format as any) || 'csv',
              row_count: db.row_count || db.raw_data!.length,
              column_count: db.column_count || (db.schema_info ? db.schema_info.length : 0),
              schema_info: db.schema_info || [],
              status: (db.status as any) || (db.is_cleaned ? 'cleaned' : 'ready'),
              created_at: db.created_at,
              updated_at: db.updated_at,
            };
            return {
              dataset,
              rows: db.raw_data || [],
              columns: db.schema_info || [],
              errors: [],
            };
          });

          dispatch({
            type: 'LOAD_DATASETS',
            datasets: datasetsToLoad,
          });

          const savedActiveId = localStorage.getItem('adcp_active_dataset_id');
          const activeItem =
            datasetsToLoad.find((d) => d.dataset.id === savedActiveId) || datasetsToLoad[0];

          if (savedActiveId && activeItem.dataset.id !== datasetsToLoad[0].dataset.id) {
            dispatch({ type: 'SWITCH_DATASET', datasetId: activeItem.dataset.id });
          }

          toast.success(`Retrieved "${activeItem.dataset.name}" from Supabase database`);

          // Asynchronously scan errors and fetch logs
          setTimeout(async () => {
            try {
              dispatch({ type: 'SET_LOADING', loading: true });
              const { errors } = detectErrors(activeItem.rows, activeItem.columns, activeItem.dataset.id);
              dispatch({ type: 'SET_ERRORS', errors });
              const logs = await databaseService.getCleaningLogs(activeItem.dataset.id);
              if (logs && logs.length > 0) {
                dispatch({ type: 'ADD_LOGS', logs });
              }
            } catch (err) {
              console.error('[ADCP] Error detection during restore:', err);
            } finally {
              dispatch({ type: 'SET_LOADING', loading: false });
            }
          }, 80);
        }
      } catch (err) {
        console.warn('[ADCP] Failed to restore dataset from Supabase:', err);
      } finally {
        setIsRestoringFromDb(false);
      }
    };

    restoreFromDatabase();
  }, [state.dataset, bridgeConsumed, dispatch]);

  /* ── Row operations ── */
  const handleAddRow = useCallback(() => {
    const { columns, rows, dataset } = state;
    const emptyRow = columns.reduce<Record<string, string>>((acc, col) => {
      acc[col.name] = '';
      return acc;
    }, {});

    dispatch({ type: 'SET_ROWS', rows: [...rows, emptyRow], pushUndo: true });

    if (dataset) {
      const log = createManualLog(dataset.id, 'Add Row', `Added empty row at position ${rows.length + 1}`, 1, []);
      dispatch({ type: 'ADD_LOG', log });
    }
    toast.success('Added new row');
  }, [state, dispatch]);

  const handleDeleteSelectedRow = useCallback(() => {
    const { selectedCell, rows, dataset, columns } = state;
    if (!selectedCell) return;

    const { rowIndex } = selectedCell;
    if (rowIndex < 0 || rowIndex >= rows.length) return;

    const newRows = rows.filter((_, i) => i !== rowIndex);
    dispatch({ type: 'SET_ROWS', rows: newRows, pushUndo: true });

    const { errors: newErrors } = detectErrors(newRows, columns, dataset?.id ?? 'local');
    dispatch({ type: 'SET_ERRORS', errors: newErrors });

    if (dataset) {
      const log = createManualLog(dataset.id, 'Delete Row', `Deleted row ${rowIndex + 1}`, 1, []);
      dispatch({ type: 'ADD_LOG', log });
    }
    dispatch({ type: 'CLEAR_SELECTION' });
    toast.success(`Deleted row ${rowIndex + 1}`);
  }, [state, dispatch]);

  /* ── Empty state: no dataset loaded ── */
  if (!state.dataset) {
    return (
      <div className="h-screen flex flex-col overflow-hidden bg-background">
        <TopNav />
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-5">
          <TornadoLogo size={72} animated />
          {isRestoringFromDb ? (
            <div className="text-center">
              <h1 className="text-lg font-semibold text-foreground mb-1">Retrieving workspace from database…</h1>
              <p className="text-sm text-muted-foreground">Checking Supabase for saved datasets, versions, and logs.</p>
            </div>
          ) : (
            <div className="text-center">
              <h1 className="text-lg font-semibold text-foreground mb-1">No dataset loaded</h1>
              <p className="text-sm text-muted-foreground">Upload a CSV, XLSX, JSON or TXT file to start cleaning.</p>
            </div>
          )}
          {!isRestoringFromDb && (
            <div className="flex items-center gap-3">
              <Button className="gap-2 shadow-glow" onClick={() => navigate('/')}>
                <Upload className="w-4 h-4" />
                Upload Dataset
              </Button>
              <Button
                variant="outline"
                className="gap-2"
                onClick={async () => {
                  setIsRestoringFromDb(true);
                  const dbDatasets = await databaseService.getDatasets();
                  const valid = (dbDatasets || []).filter(
                    (d: DbDataset) => d.raw_data && Array.isArray(d.raw_data) && d.raw_data.length > 0
                  );
                  if (valid.length > 0) {
                    const toRestore = valid.slice(0, 4);
                    const datasetsToLoad = toRestore.map((db: DbDataset) => ({
                      dataset: {
                        id: db.id,
                        name: db.name,
                        original_filename: db.original_filename || db.name,
                        file_format: (db.file_format as any) || 'csv',
                        row_count: db.row_count || db.raw_data!.length,
                        column_count: db.column_count || (db.schema_info ? db.schema_info.length : 0),
                        schema_info: db.schema_info || [],
                        status: (db.status as any) || 'ready',
                        created_at: db.created_at,
                        updated_at: db.updated_at,
                      },
                      rows: db.raw_data || [],
                      columns: db.schema_info || [],
                      errors: [],
                    }));
                    dispatch({ type: 'LOAD_DATASETS', datasets: datasetsToLoad });
                    toast.success(`Retrieved ${datasetsToLoad[0].dataset.name} from Supabase`);
                  } else {
                    toast.info('No saved datasets found in database. Please upload one.');
                  }
                  setIsRestoringFromDb(false);
                }}
              >
                Check Saved in Database
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  /* ── IDE workspace: viewport-locked, grid at back, dock at front ── */
  return (
    <div className="h-screen flex flex-col overflow-hidden bg-background">
      <TopNav />

      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left sidebar — in-sidebar edge toggle, desktop only */}
        <div className="hidden md:flex">
          <LeftSidebar onAddRow={handleAddRow} onDeleteSelectedRow={handleDeleteSelectedRow} />
        </div>

        {/* Middle column: grid (back) + dock (front) + status bar */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          <SpreadsheetGrid />
          <BottomDock activeTab={dockTab} onTabChange={setDockTab} />
          <BottomStatusBar
            onOpenLogs={() => {
              setDockTab('logs');
              if (!state.errorPanelOpen) dispatch({ type: 'TOGGLE_ERROR_PANEL' });
            }}
          />
        </div>

        {/* Right sidebar — in-sidebar edge toggle, desktop only */}
        <div className="hidden md:flex">
          <RightSidebar />
        </div>
      </div>

      {/* Smart Clean Centered Dialog Modal */}
      <SmartCleanDialog
        open={state.smartCleanOpen}
        onOpenChange={(open) => dispatch({ type: 'SET_SMART_CLEAN_OPEN', open })}
      />
    </div>
  );
}
