import { supabase } from '@/db/supabase';
import type { DataModel, ModelVersion } from '@/types/modeling';

/**
 * Persistence for data models and their version history.
 * Models are stored as a single JSONB document so table positions, relationship
 * configuration and settings round-trip exactly.
 */

interface DbModelRow {
  id: string;
  name: string;
  description: string | null;
  model_data: DataModel;
  version: number;
  created_at: string;
  updated_at: string;
}

interface DbVersionRow {
  id: string;
  model_id: string;
  version: number;
  label: string;
  snapshot: DataModel;
  created_at: string;
}

function toModel(row: DbModelRow): DataModel {
  const data = row.model_data;
  return {
    ...data,
    id: row.id,
    name: row.name,
    description: row.description ?? data.description ?? '',
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const modelService = {
  async listModels(): Promise<DataModel[]> {
    try {
      const { data, error } = await supabase
        .from('data_models')
        .select('*')
        .order('updated_at', { ascending: false });
      if (error) {
        console.warn('[ModelService] listModels failed:', error.message);
        return [];
      }
      return (data as DbModelRow[]).map(toModel);
    } catch (err) {
      console.warn('[ModelService] listModels error:', err);
      return [];
    }
  },

  async saveModel(model: DataModel): Promise<boolean> {
    try {
      const payload = {
        id: model.id,
        name: model.name,
        description: model.description,
        model_data: { ...model, updatedAt: new Date().toISOString() },
        version: model.version,
        updated_at: new Date().toISOString(),
      };
      const { error } = await supabase.from('data_models').upsert(payload, { onConflict: 'id' });
      if (error) {
        console.warn('[ModelService] saveModel failed:', error.message);
        return false;
      }
      return true;
    } catch (err) {
      console.warn('[ModelService] saveModel error:', err);
      return false;
    }
  },

  async deleteModel(id: string): Promise<boolean> {
    try {
      const { error } = await supabase.from('data_models').delete().eq('id', id);
      if (error) {
        console.warn('[ModelService] deleteModel failed:', error.message);
        return false;
      }
      return true;
    } catch (err) {
      console.warn('[ModelService] deleteModel error:', err);
      return false;
    }
  },

  async saveVersion(model: DataModel, label: string): Promise<ModelVersion | null> {
    try {
      const payload = {
        id: `ver-${model.id}-${Date.now()}`,
        model_id: model.id,
        version: model.version,
        label,
        snapshot: model,
      };
      const { data, error } = await supabase
        .from('data_model_versions')
        .insert(payload)
        .select()
        .single();
      if (error) {
        console.warn('[ModelService] saveVersion failed:', error.message);
        return null;
      }
      const row = data as DbVersionRow;
      return {
        id: row.id,
        modelId: row.model_id,
        version: row.version,
        label: row.label,
        snapshot: row.snapshot,
        createdAt: row.created_at,
      };
    } catch (err) {
      console.warn('[ModelService] saveVersion error:', err);
      return null;
    }
  },

  async listVersions(modelId: string): Promise<ModelVersion[]> {
    try {
      const { data, error } = await supabase
        .from('data_model_versions')
        .select('*')
        .eq('model_id', modelId)
        .order('created_at', { ascending: false })
        .limit(30);
      if (error) {
        console.warn('[ModelService] listVersions failed:', error.message);
        return [];
      }
      return (data as DbVersionRow[]).map((row) => ({
        id: row.id,
        modelId: row.model_id,
        version: row.version,
        label: row.label,
        snapshot: row.snapshot,
        createdAt: row.created_at,
      }));
    } catch (err) {
      console.warn('[ModelService] listVersions error:', err);
      return [];
    }
  },
};
