import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { useWorkspace } from '@/contexts/WorkspaceContext';
import { useTheme } from '@/contexts/ThemeContext';
import { databaseService } from '@/services/databaseService';
import { modelService } from '@/services/modelService';
import type { ColumnSchema, Dataset, DatasetStatus, FileFormat, RowData } from '@/types';
import type {
  AssistantInsight,
  ColumnStats,
  DataModel,
  KeyRole,
  ModelRelationship,
  ModelTable,
  ModelVersion,
  RelationshipSuggestion,
  ValidationIssue,
} from '@/types/modeling';
import { DEFAULT_MODEL_SETTINGS } from '@/types/modeling';
import {
  analyzeDatasets,
  refreshModelSemantics,
  type TableProfileInput,
} from '@/lib/relationshipDetector';
import { validateModel } from '@/lib/modelValidator';
import { generateStarSchema } from '@/lib/starSchemaGenerator';
import { runAssistant, type AssistantRequest } from '@/lib/modelingAssistant';
import { autoArrange } from '@/lib/modelLayout';
import { exportModelFile, exportModelPng } from '@/lib/modelExport';
import ModelToolbar from '@/components/modeling/ModelToolbar';
import ModelSidebar from '@/components/modeling/ModelSidebar';
import ModelCanvas, { type ModelCanvasHandle } from '@/components/modeling/ModelCanvas';
import PropertiesPanel from '@/components/modeling/PropertiesPanel';
import RelationshipDialog from '@/components/modeling/RelationshipDialog';
import ModelManagerDialog from '@/components/modeling/ModelManagerDialog';

interface DatasetEntry {
  dataset: Dataset;
  rows: RowData[];
  columns: ColumnSchema[];
}

function createEmptyModel(name = 'Untitled Model'): DataModel {
  const now = new Date().toISOString();
  return {
    id: `model-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    description: '',
    tables: [],
    relationships: [],
    settings: { ...DEFAULT_MODEL_SETTINGS },
    createdAt: now,
    updatedAt: now,
    version: 1,
  };
}

function inferCardinality(fromTable: ModelTable, fromColumn: string, toTable: ModelTable, toColumn: string) {
  const fromUnique = fromTable.columns.find((c) => c.name === fromColumn)?.isUnique ?? false;
  const toUnique = toTable.columns.find((c) => c.name === toColumn)?.isUnique ?? false;
  if (fromUnique && toUnique) return '1:1' as const;
  if (fromUnique) return '1:N' as const;
  if (toUnique) return 'N:1' as const;
  return 'N:M' as const;
}

export default function ModelViewPage() {
  const navigate = useNavigate();
  const { state } = useWorkspace();
  const { isDark } = useTheme();
  const canvasRef = useRef<ModelCanvasHandle>(null);

  const [model, setModel] = useState<DataModel>(() => createEmptyModel());
  const [stats, setStats] = useState<Map<string, ColumnStats>>(new Map());
  const statsRef = useRef(stats);
  statsRef.current = stats;

  const [suggestions, setSuggestions] = useState<RelationshipSuggestion[]>([]);
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [insights, setInsights] = useState<AssistantInsight[]>([]);
  const [remoteDatasets, setRemoteDatasets] = useState<DatasetEntry[]>([]);

  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [selectedColumn, setSelectedColumn] = useState<string | null>(null);
  const [selectedRelationshipId, setSelectedRelationshipId] = useState<string | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isAssistantBusy, setIsAssistantBusy] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);

  const [relationshipDialogOpen, setRelationshipDialogOpen] = useState(false);
  const [relationshipInitial, setRelationshipInitial] = useState<{
    fromTableId: string;
    fromColumn: string;
    toTableId: string;
    toColumn: string;
  } | null>(null);
  const [managerOpen, setManagerOpen] = useState(false);
  const [savedModels, setSavedModels] = useState<DataModel[]>([]);
  const [versions, setVersions] = useState<ModelVersion[]>([]);
  const [isLoadingVersions, setIsLoadingVersions] = useState(false);

  const undoRef = useRef<DataModel[]>([]);
  const redoRef = useRef<DataModel[]>([]);

  // ── Dataset pool ───────────────────────────────────────────────────
  const pool = useMemo(() => {
    const map = new Map<string, DatasetEntry>();
    for (const entry of state.datasets) {
      map.set(entry.dataset.id, { dataset: entry.dataset, rows: entry.rows, columns: entry.columns });
    }
    for (const entry of remoteDatasets) {
      if (!map.has(entry.dataset.id)) map.set(entry.dataset.id, entry);
    }
    return map;
  }, [state.datasets, remoteDatasets]);

  const availableDatasets = useMemo(
    () => Array.from(pool.values()).map((e) => e.dataset),
    [pool]
  );

  // Fall back to persisted datasets when the workspace is empty.
  useEffect(() => {
    if (state.datasets.length > 0) return;
    let cancelled = false;
    (async () => {
      const rows = await databaseService.getDatasets();
      if (cancelled) return;
      setRemoteDatasets(
        rows.map((r) => ({
          dataset: {
            id: r.id,
            name: r.name,
            original_filename: r.original_filename,
            file_format: r.file_format as FileFormat,
            row_count: r.row_count,
            column_count: r.column_count,
            schema_info: r.schema_info,
            status: r.status as DatasetStatus,
            created_at: r.created_at,
            updated_at: r.updated_at,
          },
          rows: r.raw_data ?? [],
          columns: r.schema_info,
        }))
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [state.datasets.length]);

  // Load saved models once.
  useEffect(() => {
    modelService.listModels().then(setSavedModels);
  }, []);

  // ── Mutation helpers ───────────────────────────────────────────────
  const modelRef = useRef(model);
  modelRef.current = model;

  const commit = useCallback((updater: (current: DataModel) => DataModel) => {
    const prev = modelRef.current;
    undoRef.current.push(prev);
    if (undoRef.current.length > 60) undoRef.current.shift();
    redoRef.current = [];
    const next = { ...updater(prev), updatedAt: new Date().toISOString() };
    modelRef.current = next;
    setModel(next);
    setIssues(validateModel(next.tables, next.relationships, statsRef.current));
    setHistoryVersion((v) => v + 1);
    setIsDirty(true);
  }, []);

  const undo = useCallback(() => {
    const prev = undoRef.current.pop();
    if (!prev) return;
    redoRef.current.push(modelRef.current);
    modelRef.current = prev;
    setModel(prev);
    setIssues(validateModel(prev.tables, prev.relationships, statsRef.current));
    setHistoryVersion((v) => v + 1);
    setIsDirty(true);
  }, []);

  const redo = useCallback(() => {
    const next = redoRef.current.pop();
    if (!next) return;
    undoRef.current.push(modelRef.current);
    modelRef.current = next;
    setModel(next);
    setIssues(validateModel(next.tables, next.relationships, statsRef.current));
    setHistoryVersion((v) => v + 1);
    setIsDirty(true);
  }, []);

  // ── Table management ───────────────────────────────────────────────
  const addTable = useCallback(
    async (datasetId: string, position?: { x: number; y: number }) => {
      if (model.tables.some((t) => t.id === datasetId)) {
        toast.info('That dataset is already in the model.');
        canvasRef.current?.centerOnTable(datasetId);
        return;
      }
      const entry = pool.get(datasetId);
      if (!entry) {
        toast.error('Dataset rows are not available. Re-upload the file in the workspace.');
        return;
      }
      setIsAnalyzing(true);
      try {
        const result = await analyzeDatasets(
          [{ dataset: entry.dataset, rows: entry.rows, columns: entry.columns }],
          model.relationships
        );
        const profiled = result.tables[0];
        if (!profiled) return;
        const index = model.tables.length;
        const table: ModelTable = {
          ...profiled,
          x: position?.x ?? 80 + (index % 3) * 340,
          y: position?.y ?? 80 + Math.floor(index / 3) * 300,
        };
        setStats((prev) => new Map([...prev, ...result.stats]));
        commit((current) => ({ ...current, tables: [...current.tables, table] }));
        setSelectedTableId(table.id);
        setSelectedColumn(null);
        toast.success(`Added "${table.name}" (${table.rowCount.toLocaleString()} rows)`);
      } catch (err) {
        console.error('[ModelView] addTable failed', err);
        toast.error('Unable to profile that dataset.');
      } finally {
        setIsAnalyzing(false);
      }
    },
    [model.tables, model.relationships, pool, commit]
  );

  const removeTable = useCallback(
    (tableId: string) => {
      commit((current) => {
        const relationships = current.relationships.filter(
          (r) => r.fromTableId !== tableId && r.toTableId !== tableId
        );
        const tables = refreshModelSemantics(
          current.tables.filter((t) => t.id !== tableId),
          relationships
        );
        return { ...current, tables, relationships };
      });
      setSelectedTableId((id) => (id === tableId ? null : id));
      setSelectedColumn(null);
      setSelectedRelationshipId(null);
    },
    [commit]
  );

  const moveTable = useCallback((tableId: string, x: number, y: number) => {
    setModel((prev) => ({
      ...prev,
      tables: prev.tables.map((t) => (t.id === tableId ? { ...t, x, y } : t)),
    }));
    setIsDirty(true);
  }, []);

  const toggleCollapse = useCallback(
    (tableId: string) => {
      commit((current) => ({
        ...current,
        tables: current.tables.map((t) => (t.id === tableId ? { ...t, collapsed: !t.collapsed } : t)),
      }));
    },
    [commit]
  );

  const updateColumnRole = useCallback(
    (tableId: string, column: string, role: KeyRole) => {
      commit((current) => ({
        ...current,
        tables: current.tables.map((t) =>
          t.id === tableId
            ? {
                ...t,
                columns: t.columns.map((c) =>
                  c.name === column ? { ...c, keyRole: role, manuallySet: true } : c
                ),
              }
            : t
        ),
      }));
      toast.success(`Key classification updated to ${role}.`);
    },
    [commit]
  );

  // ── Relationship management ────────────────────────────────────────
  const createRelationship = useCallback(
    (fromTableId: string, fromColumn: string, toTableId: string, toColumn: string) => {
      const fromTable = model.tables.find((t) => t.id === fromTableId);
      const toTable = model.tables.find((t) => t.id === toTableId);
      if (!fromTable || !toTable) return;
      if (fromTableId === toTableId && fromColumn === toColumn) {
        toast.error('A column cannot be related to itself.');
        return;
      }
      const duplicate = model.relationships.some(
        (r) =>
          (r.fromTableId === fromTableId && r.fromColumn === fromColumn && r.toTableId === toTableId && r.toColumn === toColumn) ||
          (r.fromTableId === toTableId && r.fromColumn === toColumn && r.toTableId === fromTableId && r.toColumn === fromColumn)
      );
      if (duplicate) {
        toast.warning('A relationship between these columns already exists.');
        return;
      }

      const relationship: ModelRelationship = {
        id: `rel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fromTableId,
        fromColumn,
        toTableId,
        toColumn,
        cardinality: inferCardinality(fromTable, fromColumn, toTable, toColumn),
        crossFilterDirection: 'single',
        isActive: true,
        confidence: 100,
        matchPct: 0,
        method: 'manual',
        explanation: `Manually connected ${fromTable.name}.${fromColumn} to ${toTable.name}.${toColumn}.`,
        createdAt: new Date().toISOString(),
      };

      commit((current) => {
        const relationships = [...current.relationships, relationship];
        return {
          ...current,
          relationships,
          tables: refreshModelSemantics(current.tables, relationships),
        };
      });
      setSelectedRelationshipId(relationship.id);
      toast.success(`Relationship created: ${fromTable.name}.${fromColumn} → ${toTable.name}.${toColumn}`);
    },
    [model.tables, model.relationships, commit]
  );

  const updateRelationship = useCallback(
    (id: string, patch: Partial<ModelRelationship>) => {
      commit((current) => {
        const relationships = current.relationships.map((r) => (r.id === id ? { ...r, ...patch } : r));
        return { ...current, relationships, tables: refreshModelSemantics(current.tables, relationships) };
      });
    },
    [commit]
  );

  const deleteRelationship = useCallback(
    (id: string) => {
      commit((current) => {
        const relationships = current.relationships.filter((r) => r.id !== id);
        return { ...current, relationships, tables: refreshModelSemantics(current.tables, relationships) };
      });
      setSelectedRelationshipId(null);
      toast.success('Relationship deleted.');
    },
    [commit]
  );

  // ── Detection ──────────────────────────────────────────────────────
  const runDetection = useCallback(
    async (tables: ModelTable[], relationships: ModelRelationship[], autoCreate = false) => {
      if (tables.length < 2) {
        toast.info('Add at least two tables before detecting relationships.');
        return;
      }
      setIsAnalyzing(true);
      try {
        const inputs: TableProfileInput[] = [];
        for (const table of tables) {
          const entry = pool.get(table.datasetId);
          if (entry) inputs.push({ dataset: entry.dataset, rows: entry.rows, columns: entry.columns });
        }
        if (inputs.length < 2) {
          toast.error('Dataset rows are unavailable for one or more tables.');
          return;
        }
        const result = await analyzeDatasets(inputs, relationships);
        setStats((prev) => new Map([...prev, ...result.stats]));
        setSuggestions(result.suggestions);

        if (autoCreate && model.settings.autoCreateEnabled) {
          const threshold = model.settings.autoCreateThreshold;
          const high = result.suggestions.filter((s) => s.confidence >= threshold);
          if (high.length > 0) {
            const created: ModelRelationship[] = high.map((s) => ({
              id: `rel-${s.id}`,
              fromTableId: s.fromTableId,
              fromColumn: s.fromColumn,
              toTableId: s.toTableId,
              toColumn: s.toColumn,
              cardinality: s.cardinality,
              crossFilterDirection: 'single',
              isActive: true,
              confidence: s.confidence,
              matchPct: s.matchPct,
              method: 'auto',
              explanation: s.explanation,
              createdAt: new Date().toISOString(),
            }));
            commit((current) => {
              const merged = [...current.relationships, ...created];
              return {
                ...current,
                relationships: merged,
                tables: refreshModelSemantics(current.tables, merged),
              };
            });
            setSuggestions((prev) =>
              prev.map((s) => (s.confidence >= threshold ? { ...s, status: 'accepted' } : s))
            );
            toast.success(`Auto-created ${created.length} high-confidence relationship(s).`);
          }
        }

        toast.success(
          `Analysed ${inputs.length} tables in ${result.durationMs} ms — ${result.suggestions.length} candidate relationship(s).`
        );
      } catch (err) {
        console.error('[ModelView] detection failed', err);
        toast.error('Relationship detection failed.');
      } finally {
        setIsAnalyzing(false);
      }
    },
    [pool, model.settings, commit]
  );

  const handleDetect = useCallback(() => {
    runDetection(model.tables, model.relationships, true);
  }, [runDetection, model.tables, model.relationships]);

  const acceptSuggestion = useCallback(
    (id: string) => {
      const suggestion = suggestions.find((s) => s.id === id);
      if (!suggestion) return;
      const relationship: ModelRelationship = {
        id: `rel-${suggestion.id}`,
        fromTableId: suggestion.fromTableId,
        fromColumn: suggestion.fromColumn,
        toTableId: suggestion.toTableId,
        toColumn: suggestion.toColumn,
        cardinality: suggestion.cardinality,
        crossFilterDirection: 'single',
        isActive: true,
        confidence: suggestion.confidence,
        matchPct: suggestion.matchPct,
        method: 'auto',
        explanation: suggestion.explanation,
        createdAt: new Date().toISOString(),
      };
      commit((current) => {
        const relationships = [...current.relationships, relationship];
        return { ...current, relationships, tables: refreshModelSemantics(current.tables, relationships) };
      });
      setSuggestions((prev) => prev.map((s) => (s.id === id ? { ...s, status: 'accepted' } : s)));
      setSelectedRelationshipId(relationship.id);
      toast.success('Relationship accepted.');
    },
    [suggestions, commit]
  );

  const rejectSuggestion = useCallback((id: string) => {
    setSuggestions((prev) => prev.map((s) => (s.id === id ? { ...s, status: 'rejected' } : s)));
  }, []);

  const reviewSuggestion = useCallback(
    (id: string) => {
      const s = suggestions.find((x) => x.id === id);
      if (!s) return;
      setRelationshipInitial({
        fromTableId: s.fromTableId,
        fromColumn: s.fromColumn,
        toTableId: s.toTableId,
        toColumn: s.toColumn,
      });
      setRelationshipDialogOpen(true);
    },
    [suggestions]
  );

  const acceptAllHighConfidence = useCallback(() => {
    const pending = suggestions.filter((s) => s.status === 'pending' && s.confidence >= 80);
    if (pending.length === 0) {
      toast.info('No pending suggestions at 80% confidence or above.');
      return;
    }
    const created: ModelRelationship[] = pending.map((s) => ({
      id: `rel-${s.id}`,
      fromTableId: s.fromTableId,
      fromColumn: s.fromColumn,
      toTableId: s.toTableId,
      toColumn: s.toColumn,
      cardinality: s.cardinality,
      crossFilterDirection: 'single',
      isActive: true,
      confidence: s.confidence,
      matchPct: s.matchPct,
      method: 'auto',
      explanation: s.explanation,
      createdAt: new Date().toISOString(),
    }));
    commit((current) => {
      const relationships = [...current.relationships, ...created];
      return { ...current, relationships, tables: refreshModelSemantics(current.tables, relationships) };
    });
    setSuggestions((prev) =>
      prev.map((s) => (s.status === 'pending' && s.confidence >= 80 ? { ...s, status: 'accepted' } : s))
    );
    toast.success(`Accepted ${created.length} high-confidence relationship(s).`);
  }, [suggestions, commit]);

  // ── Star schema ────────────────────────────────────────────────────
  const handleGenerateModel = useCallback(() => {
    if (model.tables.length === 0) {
      toast.info('Add datasets before generating a model.');
      return;
    }
    const plan = generateStarSchema(model.tables, model.relationships, statsRef.current);
    commit((current) => ({
      ...current,
      tables: plan.tables,
      relationships: plan.relationships,
    }));
    setInsights(
      plan.notes.map((note, i) => ({
        id: `star-note-${i}`,
        category: 'schema' as const,
        title: i === 0 ? 'Star schema generated' : 'Model note',
        detail: note,
        severity: 'info' as const,
      }))
    );
    toast.success(
      `Star schema generated: fact "${plan.factTableName}", ${plan.dimensionTableIds.length} dimension(s).`
    );
    setTimeout(() => canvasRef.current?.fitToScreen(), 80);
  }, [model.tables, model.relationships, commit]);

  // ── Validation ─────────────────────────────────────────────────────
  const handleValidate = useCallback(() => {
    const result = validateModel(model.tables, model.relationships, statsRef.current);
    setIssues(result);
    const errors = result.filter((i) => i.severity === 'error').length;
    const warnings = result.filter((i) => i.severity === 'warning').length;
    if (result.length === 0) toast.success('Model validation passed — no problems detected.');
    else toast.warning(`Validation found ${errors} error(s) and ${warnings} warning(s).`);
  }, [model.tables, model.relationships]);

  // ── Assistant ──────────────────────────────────────────────────────
  const handleRunAssistant = useCallback(
    async (request: AssistantRequest) => {
      setIsAssistantBusy(true);
      await new Promise((r) => setTimeout(r, 220));
      try {
        const result = runAssistant(request, {
          tables: model.tables,
          relationships: model.relationships,
          suggestions,
          issues,
          stats: statsRef.current,
        });
        setInsights(result);
      } finally {
        setIsAssistantBusy(false);
      }
    },
    [model.tables, model.relationships, suggestions, issues]
  );

  const handleInsightAction = useCallback(
    (action: string) => {
      if (action === 'accept-all') acceptAllHighConfidence();
      else if (action === 'generate-star') handleGenerateModel();
      else if (action === 'detect') handleDetect();
    },
    [acceptAllHighConfidence, handleGenerateModel, handleDetect]
  );

  // ── Persistence ────────────────────────────────────────────────────
  const handleSave = useCallback(async () => {
    setIsSaving(true);
    try {
      const ok = await modelService.saveModel(model);
      if (ok) {
        setIsDirty(false);
        toast.success(`Model "${model.name}" saved.`);
        const list = await modelService.listModels();
        setSavedModels(list);
      } else {
        toast.error('Unable to save the model. Check your connection and try again.');
      }
    } finally {
      setIsSaving(false);
    }
  }, [model]);

  const handleOpenModel = useCallback((next: DataModel) => {
    setModel(next);
    setIssues(validateModel(next.tables, next.relationships, statsRef.current));
    setSuggestions([]);
    setInsights([]);
    undoRef.current = [];
    redoRef.current = [];
    setIsDirty(false);
    setManagerOpen(false);
    setTimeout(() => canvasRef.current?.fitToScreen(), 120);
    toast.success(`Opened model "${next.name}".`);
  }, []);

  const handleCreateModel = useCallback(() => {
    const next = createEmptyModel(`Model ${savedModels.length + 1}`);
    setModel(next);
    setIssues([]);
    setSuggestions([]);
    setInsights([]);
    undoRef.current = [];
    redoRef.current = [];
    setIsDirty(true);
    setManagerOpen(false);
    toast.success('New empty model created.');
  }, [savedModels.length]);

  const handleRenameModel = useCallback(
    async (target: DataModel, name: string) => {
      if (target.id === model.id) {
        setModel((prev) => ({ ...prev, name }));
        setIsDirty(true);
      }
      const updated = { ...target, name };
      await modelService.saveModel(updated);
      setSavedModels((prev) => prev.map((m) => (m.id === target.id ? updated : m)));
      toast.success('Model renamed.');
    },
    [model.id]
  );

  const handleDuplicateModel = useCallback(async (target: DataModel) => {
    const copy: DataModel = {
      ...target,
      id: `model-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: `${target.name} (copy)`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      version: 1,
    };
    const ok = await modelService.saveModel(copy);
    if (ok) {
      setSavedModels((prev) => [copy, ...prev]);
      toast.success('Model duplicated.');
    } else {
      toast.error('Unable to duplicate the model.');
    }
  }, []);

  const handleDeleteModel = useCallback(
    async (target: DataModel) => {
      const ok = await modelService.deleteModel(target.id);
      if (ok) {
        setSavedModels((prev) => prev.filter((m) => m.id !== target.id));
        if (target.id === model.id) {
          setModel(createEmptyModel());
          setIssues([]);
        }
        toast.success('Model deleted.');
      } else {
        toast.error('Unable to delete the model.');
      }
    },
    [model.id]
  );

  const handleLoadVersions = useCallback(async (modelId: string) => {
    setIsLoadingVersions(true);
    try {
      const list = await modelService.listVersions(modelId);
      setVersions(list);
    } finally {
      setIsLoadingVersions(false);
    }
  }, []);

  const handleSaveVersion = useCallback(async () => {
    const version = await modelService.saveVersion(model, `Snapshot ${new Date().toLocaleString()}`);
    if (version) {
      setVersions((prev) => [version, ...prev]);
      toast.success('Version snapshot saved.');
    } else {
      toast.error('Unable to save a version snapshot.');
    }
  }, [model]);

  const handleRestoreVersion = useCallback(
    (version: ModelVersion) => {
      const restored: DataModel = {
        ...version.snapshot,
        id: model.id,
        name: model.name,
        version: model.version + 1,
        updatedAt: new Date().toISOString(),
      };
      setModel(restored);
      setIssues(validateModel(restored.tables, restored.relationships, statsRef.current));
      setIsDirty(true);
      setManagerOpen(false);
      setTimeout(() => canvasRef.current?.fitToScreen(), 120);
      toast.success(`Restored version from ${new Date(version.createdAt).toLocaleString()}.`);
    },
    [model.id, model.name, model.version]
  );

  // ── Export ─────────────────────────────────────────────────────────
  const handleExport = useCallback(
    async (format: 'json' | 'sql' | 'csv' | 'svg' | 'png') => {
      if (model.tables.length === 0) {
        toast.info('Add tables to the model before exporting.');
        return;
      }
      try {
        if (format === 'png') {
          await exportModelPng(model, isDark);
          toast.success('PNG diagram exported.');
        } else {
          exportModelFile(model, format);
          toast.success(`${format.toUpperCase()} export downloaded.`);
        }
      } catch (err) {
        console.error('[ModelView] export failed', err);
        toast.error('Export failed. Please try again.');
      }
    },
    [model, isDark]
  );

  const handleAutoArrange = useCallback(() => {
    commit((current) => ({ ...current, tables: autoArrange(current.tables) }));
    setTimeout(() => canvasRef.current?.fitToScreen(), 80);
    toast.success('Tables arranged.');
  }, [commit]);

  const handleFocusIssue = useCallback((issue: ValidationIssue) => {
    if (issue.tableId) {
      setSelectedTableId(issue.tableId);
      setSelectedColumn(issue.column ?? null);
      canvasRef.current?.centerOnTable(issue.tableId);
    }
    if (issue.relationshipId) setSelectedRelationshipId(issue.relationshipId);
  }, []);

  const handleDropDataset = useCallback(
    (datasetId: string, x: number, y: number) => {
      addTable(datasetId, { x, y });
    },
    [addTable]
  );

  const handleContextMenu = useCallback(
    (e: React.MouseEvent, tableId: string, column?: string) => {
      e.preventDefault();
      setSelectedTableId(tableId);
      setSelectedColumn(column ?? null);
      if (column) {
        setRelationshipInitial({ fromTableId: tableId, fromColumn: column, toTableId: '', toColumn: '' });
        setRelationshipDialogOpen(true);
      }
    },
    []
  );

  const canUndo = undoRef.current.length > 0;
  const canRedo = redoRef.current.length > 0;
  void historyVersion;

  return (
    <div className="flex flex-col h-screen w-full bg-background overflow-hidden">
      <ModelToolbar
        modelName={model.name}
        onRenameModel={(name) => {
          setModel((prev) => ({ ...prev, name }));
          setIsDirty(true);
        }}
        datasets={availableDatasets}
        tableCount={model.tables.length}
        relationshipCount={model.relationships.length}
        issueCount={issues.length}
        isAnalyzing={isAnalyzing}
        isSaving={isSaving}
        isDirty={isDirty}
        canUndo={canUndo}
        canRedo={canRedo}
        onBack={() => navigate('/workspace')}
        onDetect={handleDetect}
        onGenerateModel={handleGenerateModel}
        onAddTable={(id) => addTable(id)}
        onAutoArrange={handleAutoArrange}
        onValidate={handleValidate}
        onUndo={undo}
        onRedo={redo}
        onSave={handleSave}
        onOpenModels={() => {
          setManagerOpen(true);
          modelService.listModels().then(setSavedModels);
          if (model.id) handleLoadVersions(model.id);
        }}
        onExport={handleExport}
      />

      <div className="flex flex-1 min-h-0 min-w-0">
        <ModelSidebar
          datasets={availableDatasets}
          tables={model.tables}
          suggestions={suggestions}
          insights={insights}
          isAnalyzing={isAnalyzing}
          isAssistantBusy={isAssistantBusy}
          onAddTable={(id) => addTable(id)}
          onFocusTable={(id) => {
            setSelectedTableId(id);
            canvasRef.current?.centerOnTable(id);
          }}
          onAcceptSuggestion={acceptSuggestion}
          onRejectSuggestion={rejectSuggestion}
          onReviewSuggestion={reviewSuggestion}
          onAcceptAllHighConfidence={acceptAllHighConfidence}
          onRunAssistant={handleRunAssistant}
          onInsightAction={handleInsightAction}
        />

        <div className="flex-1 min-w-0 flex flex-col relative">
          <ModelCanvas
            ref={canvasRef}
            tables={model.tables}
            relationships={model.relationships}
            selectedTableId={selectedTableId}
            selectedColumn={selectedColumn}
            selectedRelationshipId={selectedRelationshipId}
            onSelectTable={(id) => {
              setSelectedTableId(id);
              if (!id) {
                setSelectedColumn(null);
                setSelectedRelationshipId(null);
              }
            }}
            onSelectColumn={(tableId, column) => {
              setSelectedTableId(tableId);
              setSelectedColumn(column);
              setSelectedRelationshipId(null);
            }}
            onSelectRelationship={(id) => {
              setSelectedRelationshipId(id);
              setSelectedTableId(null);
              setSelectedColumn(null);
            }}
            onMoveTable={moveTable}
            onCreateRelationship={createRelationship}
            onToggleCollapse={toggleCollapse}
            onRemoveTable={removeTable}
            onContextMenu={handleContextMenu}
            onDropDataset={handleDropDataset}
          />
          {isAnalyzing && (
            <div className="absolute top-3 right-3 flex items-center gap-2 rounded-md border border-border bg-card/95 backdrop-blur px-2.5 py-1.5 shadow-lg">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
              <span className="text-[10px] text-muted-foreground">Analysing value domains…</span>
            </div>
          )}
        </div>

        <PropertiesPanel
          tables={model.tables}
          relationships={model.relationships}
          issues={issues}
          selectedTableId={selectedTableId}
          selectedColumn={selectedColumn}
          selectedRelationshipId={selectedRelationshipId}
          onUpdateRelationship={updateRelationship}
          onDeleteRelationship={deleteRelationship}
          onUpdateColumnRole={updateColumnRole}
          onRemoveTable={removeTable}
          onFocusIssue={handleFocusIssue}
          onOpenManualRelationship={() => {
            setRelationshipInitial(null);
            setRelationshipDialogOpen(true);
          }}
        />
      </div>

      <RelationshipDialog
        open={relationshipDialogOpen}
        onOpenChange={setRelationshipDialogOpen}
        tables={model.tables}
        relationships={model.relationships}
        initial={relationshipInitial}
        onSave={(rel) => {
          const relationship: ModelRelationship = {
            ...rel,
            id: `rel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            createdAt: new Date().toISOString(),
          };
          commit((current) => {
            const relationships = [...current.relationships, relationship];
            return { ...current, relationships, tables: refreshModelSemantics(current.tables, relationships) };
          });
          setSelectedRelationshipId(relationship.id);
          toast.success('Relationship created.');
        }}
      />

      <ModelManagerDialog
        open={managerOpen}
        onOpenChange={setManagerOpen}
        models={savedModels}
        currentModelId={model.id}
        versions={versions}
        isLoadingVersions={isLoadingVersions}
        onOpenModel={handleOpenModel}
        onCreateModel={handleCreateModel}
        onRenameModel={handleRenameModel}
        onDuplicateModel={handleDuplicateModel}
        onDeleteModel={handleDeleteModel}
        onLoadVersions={handleLoadVersions}
        onSaveVersion={handleSaveVersion}
        onRestoreVersion={handleRestoreVersion}
      />
    </div>
  );
}
