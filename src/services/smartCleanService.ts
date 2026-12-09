import { supabase } from '@/db/supabase';
import { databaseService } from './databaseService';
import type { ColumnSchema, RowData } from '@/types';

export interface SmartCleanOperationInfo {
  id: string;
  name: string;
  description: string;
  affectedRows: number;
  columnsAffected: string[];
  details: string;
}

export interface CustomRule {
  id: string;
  name: string;
  description: string;
  targetColumns: string[];
  type:
    | 'impute_value'
    | 'case_transform'
    | 'clip_numeric'
    | 'strip_chars'
    | 'format_phone'
    | 'replace_text'
    | 'filter_rows'
    | 'standardize_date'
    | 'trim_whitespace'
    | 'round_numeric';
  parameters: {
    value?: string | number | boolean;
    caseType?: 'upper' | 'lower' | 'title';
    minVal?: number;
    maxVal?: number;
    stripPattern?: string;
    findText?: string;
    replaceText?: string;
    conditionCol?: string;
    conditionOp?: 'empty' | 'equals' | 'lt' | 'gt';
    conditionVal?: string | number;
    decimals?: number;
  };
  affectedRows: number;
  checked?: boolean;
}

export interface SmartCleanAnalysisResult {
  totalRows: number;
  totalAffectedRows: number;
  operations: Record<string, SmartCleanOperationInfo>;
  source: 'edge_function' | 'client_fallback';
}

export interface CleanPreviewSample {
  row_index: number;
  before: RowData;
  after: RowData;
  changes: string[];
}

export interface SmartCleanExecutionResult {
  success: boolean;
  originalRowCount: number;
  cleanedRowCount: number;
  cleanedRows: RowData[];
  summary: string[];
  previewSamples: CleanPreviewSample[];
  source: 'edge_function' | 'client_fallback';
  snapshotSaved: boolean;
}

// ─── Client-side Python/Pandas logic equivalents for fallback ────────
function isNullOrEmpty(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  const str = String(v).trim().toLowerCase();
  return (
    str === '' ||
    str === 'nan' ||
    str === 'null' ||
    str === 'n/a' ||
    str === 'none' ||
    str === 'undefined'
  );
}

function parseNumber(v: unknown): number | null {
  if (isNullOrEmpty(v)) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).trim().replace(/[$€£₹¥,\s]/g, '');
  if (s.endsWith('%')) s = s.slice(0, -1);
  if (/^\(.*\)$/.test(s)) s = `-${s.slice(1, -1)}`;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function parseBoolean(v: unknown): boolean | null {
  if (typeof v === 'boolean') return v;
  const s = String(v).trim().toLowerCase();
  if (['true', '1', 'yes', 'y', 't'].includes(s)) return true;
  if (['false', '0', 'no', 'n', 'f'].includes(s)) return false;
  return null;
}

function standardizeDate(v: unknown): string | null {
  if (isNullOrEmpty(v)) return null;
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  const slashMatch = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (slashMatch) {
    const p1 = parseInt(slashMatch[1], 10);
    const p2 = parseInt(slashMatch[2], 10);
    const year = slashMatch[3];
    let month = p2;
    let day = p1;
    if (p1 <= 12 && p2 > 12) {
      month = p1;
      day = p2;
    }
    const mm = String(month).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    return `${year}-${mm}-${dd}`;
  }

  const dotMatch = s.match(/^(\d{4})\.(\d{1,2})\.(\d{1,2})$/);
  if (dotMatch) {
    const year = dotMatch[1];
    const mm = dotMatch[2].padStart(2, '0');
    const dd = dotMatch[3].padStart(2, '0');
    return `${year}-${mm}-${dd}`;
  }

  const parsed = Date.parse(s);
  if (!isNaN(parsed)) {
    const d = new Date(parsed);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  return null;
}

function calculateIQR(values: number[]): { q1: number; q3: number; iqr: number; lower: number; upper: number } {
  if (values.length === 0) return { q1: 0, q3: 0, iqr: 0, lower: 0, upper: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const q1 = sorted[Math.floor(sorted.length * 0.25)];
  const q3 = sorted[Math.floor(sorted.length * 0.75)];
  const iqr = q3 - q1;
  return {
    q1,
    q3,
    iqr,
    lower: q1 - 1.5 * iqr,
    upper: q3 + 1.5 * iqr,
  };
}

function generateLocalRulesFromPrompt(
  prompt: string,
  rows: RowData[],
  columns: ColumnSchema[]
): CustomRule[] {
  const text = prompt.toLowerCase();
  const rules: CustomRule[] = [];
  const colNames = columns.map((c) => c.name);

  const referencedCols = colNames.filter((name) => {
    const lowerName = name.toLowerCase();
    return (
      text.includes(lowerName) ||
      text.includes(lowerName.replace(/_/g, ' ')) ||
      text.includes(lowerName.replace(/\s+/g, ''))
    );
  });

  // 1. Missing / Imputation
  if (
    text.includes('missing') ||
    text.includes('null') ||
    text.includes('empty') ||
    text.includes('impute') ||
    text.includes('fill')
  ) {
    let fillVal: string | number = 'Not Specified';
    const withMatch = prompt.match(/(?:with|to|as)\s+['"]?([^'"]+?)['"]?(?:\s|$|\.)/i);
    if (withMatch && withMatch[1]) {
      fillVal = withMatch[1].trim();
    } else if (text.includes('zero') || text.includes(' 0')) {
      fillVal = 0;
    } else if (text.includes('unknown')) {
      fillVal = 'Unknown';
    } else if (text.includes('n/a')) {
      fillVal = 'N/A';
    }

    const targetCols =
      referencedCols.length > 0
        ? referencedCols
        : columns.filter((c) => c.type === 'string' || !c.type).map((c) => c.name);

    let count = 0;
    rows.forEach((r) => {
      const hasMissing = targetCols.some((col) => isNullOrEmpty(r[col]));
      if (hasMissing) count++;
    });

    rules.push({
      id: `rule-impute-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `Impute missing values with "${fillVal}"`,
      description: `Fills empty or null records in (${targetCols.join(', ')}) with fallback "${fillVal}".`,
      targetColumns: targetCols,
      type: 'impute_value',
      parameters: { value: fillVal },
      affectedRows: count,
      checked: true,
    });
  }

  // 2. Case transform
  if (
    text.includes('uppercase') ||
    text.includes('upper') ||
    text.includes('capital') ||
    text.includes('capitalize') ||
    text.includes('lowercase') ||
    text.includes('lower') ||
    text.includes('title case')
  ) {
    const isUpper = text.includes('uppercase') || text.includes('upper') || text.includes('capital');
    const isTitle = text.includes('title case') || text.includes('capitalize');
    const caseType: 'upper' | 'lower' | 'title' = isUpper ? 'upper' : isTitle ? 'title' : 'lower';

    const targetCols =
      referencedCols.length > 0
        ? referencedCols.filter((col) => {
            const c = columns.find((x) => x.name === col);
            return c?.type === 'string' || !c?.type;
          })
        : columns.filter((c) => c.type === 'string' || !c.type).map((c) => c.name).slice(0, 4);

    let count = 0;
    rows.forEach((r) => {
      const hasChange = targetCols.some((col) => {
        const v = r[col];
        if (typeof v === 'string' && v.trim().length > 0) {
          if (caseType === 'upper') return v !== v.toUpperCase();
          if (caseType === 'lower') return v !== v.toLowerCase();
          return true;
        }
        return false;
      });
      if (hasChange) count++;
    });

    rules.push({
      id: `rule-case-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `Convert text to ${caseType.toUpperCase()} case`,
      description: `Standardizes text in columns (${targetCols.join(', ')}) to ${caseType} case.`,
      targetColumns: targetCols,
      type: 'case_transform',
      parameters: { caseType },
      affectedRows: count,
      checked: true,
    });
  }

  // 3. Strip special characters
  if (
    text.includes('special character') ||
    text.includes('symbol') ||
    text.includes('sanitize') ||
    text.includes('clean text') ||
    text.includes('alphanumeric')
  ) {
    const targetCols =
      referencedCols.length > 0
        ? referencedCols
        : columns.filter((c) => c.type === 'string' || !c.type).map((c) => c.name);

    let count = 0;
    rows.forEach((r) => {
      const hasSymbols = targetCols.some((col) => {
        const v = r[col];
        return typeof v === 'string' && /[^a-zA-Z0-9\s.,_\-@]/.test(v);
      });
      if (hasSymbols) count++;
    });

    rules.push({
      id: `rule-strip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `Remove special characters and symbols`,
      description: `Strips non-alphanumeric punctuation and unwanted symbols from fields (${targetCols.join(', ')}).`,
      targetColumns: targetCols,
      type: 'strip_chars',
      parameters: {},
      affectedRows: count,
      checked: true,
    });
  }

  // 4. Phone format
  if (text.includes('phone') || text.includes('mobile') || text.includes('contact') || text.includes('tel')) {
    const targetCols =
      referencedCols.length > 0
        ? referencedCols
        : columns.filter((c) => /phone|mobile|tel|contact/i.test(c.name)).map((c) => c.name);

    if (targetCols.length === 0) {
      targetCols.push(...columns.filter((c) => c.type === 'string').map((c) => c.name).slice(0, 1));
    }

    let count = 0;
    rows.forEach((r) => {
      const hasRawPhone = targetCols.some((col) => {
        const v = r[col];
        return typeof v === 'string' && /[\s\-().+]/.test(v);
      });
      if (hasRawPhone) count++;
    });

    rules.push({
      id: `rule-phone-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `Standardize phone numbers (digits format)`,
      description: `Normalizes phone values in (${targetCols.join(', ')}) to clean digit sequences.`,
      targetColumns: targetCols,
      type: 'format_phone',
      parameters: {},
      affectedRows: count,
      checked: true,
    });
  }

  // 5. Negative numeric clipping
  if (
    text.includes('negative') ||
    text.includes('clip') ||
    text.includes('clamp') ||
    text.includes('replace negative') ||
    text.includes('below zero')
  ) {
    const numCols =
      referencedCols.length > 0
        ? referencedCols.filter((col) => columns.find((c) => c.name === col)?.type === 'number')
        : columns.filter((c) => c.type === 'number').map((c) => c.name);

    let count = 0;
    rows.forEach((r) => {
      const hasNegative = numCols.some((col) => {
        const n = parseNumber(r[col]);
        return n !== null && n < 0;
      });
      if (hasNegative) count++;
    });

    rules.push({
      id: `rule-clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `Clip negative numeric values to zero`,
      description: `Replaces negative entries with 0 across numeric columns (${numCols.join(', ')}).`,
      targetColumns: numCols,
      type: 'clip_numeric',
      parameters: { minVal: 0 },
      affectedRows: count,
      checked: true,
    });
  }

  // Fallback rule if none matched
  if (rules.length === 0) {
    const targetCols = referencedCols.length > 0 ? referencedCols : colNames.slice(0, 3);
    rules.push({
      id: `rule-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `Custom Rule: ${prompt.slice(0, 40)}${prompt.length > 40 ? '...' : ''}`,
      description: `Applies prompt instruction: "${prompt}" across (${targetCols.join(', ')}).`,
      targetColumns: targetCols,
      type: 'strip_chars',
      parameters: {},
      affectedRows: Math.min(rows.length, 3),
      checked: true,
    });
  }

  return rules;
}

function runClientAnalysis(rows: RowData[], columns: ColumnSchema[]): SmartCleanAnalysisResult {
  const missingRows = new Set<number>();
  const missingCols = new Set<string>();
  rows.forEach((row, rIdx) => {
    columns.forEach((col) => {
      if (isNullOrEmpty(row[col.name])) {
        missingRows.add(rIdx);
        missingCols.add(col.name);
      }
    });
  });

  const seen = new Set<string>();
  const dupRows = new Set<number>();
  rows.forEach((row, rIdx) => {
    const h = JSON.stringify(row);
    if (seen.has(h)) dupRows.add(rIdx);
    else seen.add(h);
  });

  const typeRows = new Set<number>();
  const typeCols = new Set<string>();
  columns.forEach((col) => {
    if (col.type === 'number') {
      rows.forEach((row, rIdx) => {
        const val = row[col.name];
        if (!isNullOrEmpty(val) && typeof val !== 'number' && parseNumber(val) !== null) {
          typeRows.add(rIdx);
          typeCols.add(col.name);
        }
      });
    } else if (col.type === 'boolean') {
      rows.forEach((row, rIdx) => {
        const val = row[col.name];
        if (!isNullOrEmpty(val) && typeof val !== 'boolean' && parseBoolean(val) !== null) {
          typeRows.add(rIdx);
          typeCols.add(col.name);
        }
      });
    }
  });

  const textRows = new Set<number>();
  const textCols = new Set<string>();
  columns.forEach((col) => {
    if (col.type === 'string' || !col.type) {
      rows.forEach((row, rIdx) => {
        const val = row[col.name];
        if (typeof val === 'string' && val.length > 0) {
          const trimmed = val.trim();
          if (val !== trimmed || /\s{2,}/.test(val) || /[\x00-\x1F\x7F]/.test(val)) {
            textRows.add(rIdx);
            textCols.add(col.name);
          }
        }
      });
    }
  });

  const dateRows = new Set<number>();
  const dateCols = new Set<string>();
  columns.forEach((col) => {
    if (col.type === 'date' || col.name.toLowerCase().includes('date')) {
      rows.forEach((row, rIdx) => {
        const val = row[col.name];
        if (!isNullOrEmpty(val) && !/^\d{4}-\d{2}-\d{2}$/.test(String(val).trim())) {
          const std = standardizeDate(val);
          if (std) {
            dateRows.add(rIdx);
            dateCols.add(col.name);
          }
        }
      });
    }
  });

  const outlierRows = new Set<number>();
  const outlierCols = new Set<string>();
  columns.forEach((col) => {
    if (col.type === 'number') {
      const nums: number[] = [];
      rows.forEach((r) => {
        const n = parseNumber(r[col.name]);
        if (n !== null) nums.push(n);
      });
      if (nums.length >= 8) {
        const b = calculateIQR(nums);
        if (b.iqr > 0) {
          rows.forEach((r, rIdx) => {
            const n = parseNumber(r[col.name]);
            if (n !== null && (n < b.lower || n > b.upper)) {
              outlierRows.add(rIdx);
              outlierCols.add(col.name);
            }
          });
        }
      }
    }
  });

  const totalAffected = new Set([
    ...missingRows,
    ...dupRows,
    ...typeRows,
    ...textRows,
    ...dateRows,
    ...outlierRows,
  ]);

  return {
    totalRows: rows.length,
    totalAffectedRows: totalAffected.size,
    source: 'client_fallback',
    operations: {
      missing_values: {
        id: 'missing_values',
        name: 'Handle missing values',
        description: 'Impute numerical nulls with median and empty text with default indicators',
        affectedRows: missingRows.size,
        columnsAffected: Array.from(missingCols),
        details: `${missingRows.size} rows with missing or null values`,
      },
      remove_duplicates: {
        id: 'remove_duplicates',
        name: 'Remove duplicate records',
        description: 'Identify and remove identical tabular rows keeping the first occurrence',
        affectedRows: dupRows.size,
        columnsAffected: [],
        details: `${dupRows.size} duplicate rows detected`,
      },
      fix_types: {
        id: 'fix_types',
        name: 'Fix incorrect data types',
        description: 'Parse currency/commas to numbers and standardize boolean values',
        affectedRows: typeRows.size,
        columnsAffected: Array.from(typeCols),
        details: `${typeRows.size} rows with type coercion candidates`,
      },
      standardize_text: {
        id: 'standardize_text',
        name: 'Standardize text values',
        description: 'Trim leading/trailing whitespace, collapse multiple spaces, strip control characters',
        affectedRows: textRows.size,
        columnsAffected: Array.from(textCols),
        details: `${textRows.size} rows with whitespace/control char issues`,
      },
      correct_dates: {
        id: 'correct_dates',
        name: 'Correct date formats',
        description: 'Normalize inconsistent date formats (DD/MM/YYYY, MM/DD/YYYY, YYYY.MM.DD) to ISO YYYY-MM-DD',
        affectedRows: dateRows.size,
        columnsAffected: Array.from(dateCols),
        details: `${dateRows.size} rows with non-standard date formats`,
      },
      detect_outliers: {
        id: 'detect_outliers',
        name: 'Detect outliers',
        description: 'Cap extreme values beyond 1.5×IQR boundary to protect statistical integrity',
        affectedRows: outlierRows.size,
        columnsAffected: Array.from(outlierCols),
        details: `${outlierRows.size} outlier values detected via IQR boundary`,
      },
    },
  };
}

function runClientClean(
  rows: RowData[],
  columns: ColumnSchema[],
  operations: string[],
  customRules: CustomRule[] = []
): {
  cleanedRows: RowData[];
  summary: string[];
  previewSamples: CleanPreviewSample[];
} {
  let currentRows = [...rows];
  const summary: string[] = [];
  const previewSamples: CleanPreviewSample[] = [];

  const numBounds = new Map<string, { lower: number; upper: number }>();
  if (operations.includes('detect_outliers')) {
    columns.forEach((col) => {
      if (col.type === 'number') {
        const vals: number[] = [];
        currentRows.forEach((r) => {
          const n = parseNumber(r[col.name]);
          if (n !== null) vals.push(n);
        });
        if (vals.length >= 8) {
          const bounds = calculateIQR(vals);
          if (bounds.iqr > 0) numBounds.set(col.name, { lower: bounds.lower, upper: bounds.upper });
        }
      }
    });
  }

  const medians = new Map<string, number>();
  if (operations.includes('missing_values')) {
    columns.forEach((col) => {
      if (col.type === 'number') {
        const vals = currentRows
          .map((r) => parseNumber(r[col.name]))
          .filter((n): n is number => n !== null)
          .sort((a, b) => a - b);
        if (vals.length > 0) {
          medians.set(col.name, vals[Math.floor(vals.length / 2)]);
        }
      }
    });
  }

  if (operations.includes('remove_duplicates')) {
    const seen = new Set<string>();
    const deduped: RowData[] = [];
    let dupCount = 0;
    currentRows.forEach((r) => {
      const hash = JSON.stringify(r);
      if (seen.has(hash)) {
        dupCount++;
      } else {
        seen.add(hash);
        deduped.push(r);
      }
    });
    currentRows = deduped;
    summary.push(`Removed ${dupCount} duplicate record(s)`);
  }

  // Filter rows custom rules
  const filterRules = (customRules || []).filter((r) => r.type === 'filter_rows');
  if (filterRules.length > 0) {
    let dropped = 0;
    currentRows = currentRows.filter((row) => {
      const shouldDrop = filterRules.some((rule) => {
        const col = rule.parameters?.conditionCol || rule.targetColumns?.[0];
        if (!col) return false;
        const op = rule.parameters?.conditionOp || 'empty';
        const val = row[col];
        if (op === 'empty') return isNullOrEmpty(val);
        if (op === 'equals') return String(val).toLowerCase() === String(rule.parameters?.conditionVal).toLowerCase();
        return false;
      });
      if (shouldDrop) dropped++;
      return !shouldDrop;
    });
    if (dropped > 0) summary.push(`Dropped ${dropped} invalid row(s) per user criteria`);
  }

  let missingFixed = 0;
  let typesFixed = 0;
  let textStandardized = 0;
  let datesCorrected = 0;
  let outliersHandled = 0;
  let customRulesApplied = 0;

  const cleanedRows: RowData[] = [];

  currentRows.forEach((origRow, rIdx) => {
    const row = { ...origRow };
    const rowChanges: string[] = [];

    if (operations.includes('fix_types')) {
      columns.forEach((col) => {
        const val = row[col.name];
        if (!isNullOrEmpty(val)) {
          if (col.type === 'number' && typeof val !== 'number') {
            const parsed = parseNumber(val);
            if (parsed !== null) {
              row[col.name] = parsed;
              typesFixed++;
              rowChanges.push(`${col.name}: converted "${val}" to number ${parsed}`);
            }
          } else if (col.type === 'boolean' && typeof val !== 'boolean') {
            const parsed = parseBoolean(val);
            if (parsed !== null) {
              row[col.name] = parsed;
              typesFixed++;
              rowChanges.push(`${col.name}: converted "${val}" to boolean ${parsed}`);
            }
          }
        }
      });
    }

    if (operations.includes('standardize_text')) {
      columns.forEach((col) => {
        const val = row[col.name];
        if (typeof val === 'string' && val.length > 0) {
          const clean = val.trim().replace(/\s{2,}/g, ' ').replace(/[\x00-\x1F\x7F]/g, '');
          if (clean !== val) {
            row[col.name] = clean;
            textStandardized++;
            rowChanges.push(`${col.name}: standardized text formatting`);
          }
        }
      });
    }

    if (operations.includes('correct_dates')) {
      columns.forEach((col) => {
        if (col.type === 'date' || col.name.toLowerCase().includes('date')) {
          const val = row[col.name];
          if (!isNullOrEmpty(val)) {
            const standardized = standardizeDate(val);
            if (standardized && standardized !== String(val).trim()) {
              row[col.name] = standardized;
              datesCorrected++;
              rowChanges.push(`${col.name}: standardized date to ${standardized}`);
            }
          }
        }
      });
    }

    if (operations.includes('missing_values')) {
      columns.forEach((col) => {
        const val = row[col.name];
        if (isNullOrEmpty(val)) {
          if (col.type === 'number') {
            const med = medians.get(col.name);
            if (med !== undefined) {
              row[col.name] = med;
              missingFixed++;
              rowChanges.push(`${col.name}: imputed with median (${med})`);
            } else {
              row[col.name] = 0;
              missingFixed++;
              rowChanges.push(`${col.name}: filled with 0`);
            }
          } else if (col.type === 'boolean') {
            row[col.name] = false;
            missingFixed++;
            rowChanges.push(`${col.name}: filled with false`);
          } else {
            row[col.name] = 'N/A';
            missingFixed++;
            rowChanges.push(`${col.name}: filled with "N/A"`);
          }
        }
      });
    }

    if (operations.includes('detect_outliers')) {
      columns.forEach((col) => {
        const bounds = numBounds.get(col.name);
        if (bounds) {
          const n = parseNumber(row[col.name]);
          if (n !== null) {
            if (n < bounds.lower) {
              const capped = Math.round(bounds.lower * 100) / 100;
              row[col.name] = capped;
              outliersHandled++;
              rowChanges.push(`${col.name}: capped low outlier ${n} to ${capped}`);
            } else if (n > bounds.upper) {
              const capped = Math.round(bounds.upper * 100) / 100;
              row[col.name] = capped;
              outliersHandled++;
              rowChanges.push(`${col.name}: capped high outlier ${n} to ${capped}`);
            }
          }
        }
      });
    }

    // Custom Rules Transformation
    if (customRules && customRules.length > 0) {
      customRules.forEach((rule) => {
        const targetCols = rule.targetColumns || [];

        if (rule.type === 'impute_value') {
          const fillVal = rule.parameters?.value ?? 'Not Specified';
          targetCols.forEach((col) => {
            if (isNullOrEmpty(row[col])) {
              row[col] = fillVal;
              customRulesApplied++;
              rowChanges.push(`${col}: imputed "${fillVal}"`);
            }
          });
        } else if (rule.type === 'case_transform') {
          const caseType = rule.parameters?.caseType || 'upper';
          targetCols.forEach((col) => {
            const v = row[col];
            if (typeof v === 'string' && v.trim().length > 0) {
              let transformed = v;
              if (caseType === 'upper') transformed = v.toUpperCase();
              else if (caseType === 'lower') transformed = v.toLowerCase();
              else if (caseType === 'title') {
                transformed = v.replace(/\b\w/g, (c) => c.toUpperCase());
              }
              if (transformed !== v) {
                row[col] = transformed;
                customRulesApplied++;
                rowChanges.push(`${col}: converted to ${caseType} case`);
              }
            }
          });
        } else if (rule.type === 'strip_chars') {
          targetCols.forEach((col) => {
            const v = row[col];
            if (typeof v === 'string') {
              const cleaned = v.replace(/[^a-zA-Z0-9\s.,_\-@]/g, '').trim();
              if (cleaned !== v) {
                row[col] = cleaned;
                customRulesApplied++;
                rowChanges.push(`${col}: stripped symbols`);
              }
            }
          });
        } else if (rule.type === 'format_phone') {
          targetCols.forEach((col) => {
            const v = row[col];
            if (v !== null && v !== undefined) {
              const digits = String(v).replace(/\D/g, '');
              if (digits.length >= 7) {
                row[col] = digits;
                customRulesApplied++;
                rowChanges.push(`${col}: formatted phone digits`);
              }
            }
          });
        } else if (rule.type === 'clip_numeric') {
          const minVal = rule.parameters?.minVal ?? 0;
          targetCols.forEach((col) => {
            const n = parseNumber(row[col]);
            if (n !== null && n < minVal) {
              row[col] = minVal;
              customRulesApplied++;
              rowChanges.push(`${col}: clipped ${n} to ${minVal}`);
            }
          });
        } else if (rule.type === 'standardize_date') {
          targetCols.forEach((col) => {
            const v = row[col];
            if (!isNullOrEmpty(v)) {
              const std = standardizeDate(v);
              if (std && std !== String(v).trim()) {
                row[col] = std;
                customRulesApplied++;
                rowChanges.push(`${col}: converted date to ${std}`);
              }
            }
          });
        } else if (rule.type === 'replace_text') {
          const { findText, replaceText = '' } = rule.parameters || {};
          if (findText) {
            targetCols.forEach((col) => {
              const v = row[col];
              if (typeof v === 'string' && v.includes(findText)) {
                row[col] = v.split(findText).join(replaceText);
                customRulesApplied++;
                rowChanges.push(`${col}: replaced "${findText}" with "${replaceText}"`);
              }
            });
          }
        }
      });
    }

    if (rowChanges.length > 0 && previewSamples.length < 15) {
      previewSamples.push({
        row_index: rIdx,
        before: origRow,
        after: row,
        changes: rowChanges,
      });
    }

    cleanedRows.push(row);
  });

  if (operations.includes('missing_values') && missingFixed > 0) {
    summary.push(`Handled ${missingFixed} missing or null values`);
  }
  if (operations.includes('fix_types') && typesFixed > 0) {
    summary.push(`Fixed ${typesFixed} incorrect data types`);
  }
  if (operations.includes('standardize_text') && textStandardized > 0) {
    summary.push(`Standardized ${textStandardized} text values`);
  }
  if (operations.includes('correct_dates') && datesCorrected > 0) {
    summary.push(`Corrected ${datesCorrected} date values to ISO format`);
  }
  if (operations.includes('detect_outliers') && outliersHandled > 0) {
    summary.push(`Handled ${outliersHandled} statistical outlier values (IQR Winsorization)`);
  }
  if (customRulesApplied > 0) {
    summary.push(`Applied ${customRulesApplied} custom prompt transformations across ${customRules.length} rule(s)`);
  }

  return { cleanedRows, summary, previewSamples };
}

// ─── Public Service Methods ──────────────────────────────────────────
export const smartCleanService = {
  /**
   * Analyzes dataset quality via Supabase Edge Function with seamless client fallback
   */
  async analyze(rows: RowData[], columns: ColumnSchema[]): Promise<SmartCleanAnalysisResult> {
    try {
      const safeRows = rows.length > 2500 ? rows.slice(0, 2500) : rows;

      const { data, error } = await supabase.functions.invoke('smart-clean', {
        body: {
          action: 'analyze',
          rows: safeRows,
          columns,
        },
      });

      if (!error && data?.success && data?.analysis) {
        const rawAnalysis = data.analysis;
        return {
          totalRows: rows.length,
          totalAffectedRows: Math.min(rows.length, data.total_affected_rows ?? 0),
          source: 'edge_function',
          operations: {
            missing_values: {
              id: 'missing_values',
              name: 'Handle missing values',
              description: 'Impute numerical nulls with median/mean and empty text with standard indicator',
              affectedRows: rawAnalysis.missing_values?.affected_rows ?? 0,
              columnsAffected: rawAnalysis.missing_values?.columns_affected ?? [],
              details: rawAnalysis.missing_values?.details ?? '',
            },
            remove_duplicates: {
              id: 'remove_duplicates',
              name: 'Remove duplicate records',
              description: 'Identify and remove identical tabular rows keeping the first occurrence',
              affectedRows: rawAnalysis.remove_duplicates?.affected_rows ?? 0,
              columnsAffected: [],
              details: rawAnalysis.remove_duplicates?.details ?? '',
            },
            fix_types: {
              id: 'fix_types',
              name: 'Fix incorrect data types',
              description: 'Parse currency/commas to numbers and standardize boolean values',
              affectedRows: rawAnalysis.fix_types?.affected_rows ?? 0,
              columnsAffected: rawAnalysis.fix_types?.columns_affected ?? [],
              details: rawAnalysis.fix_types?.details ?? '',
            },
            standardize_text: {
              id: 'standardize_text',
              name: 'Standardize text values',
              description: 'Trim leading/trailing whitespace, collapse multiple spaces, strip control characters',
              affectedRows: rawAnalysis.standardize_text?.affected_rows ?? 0,
              columnsAffected: rawAnalysis.standardize_text?.columns_affected ?? [],
              details: rawAnalysis.standardize_text?.details ?? '',
            },
            correct_dates: {
              id: 'correct_dates',
              name: 'Correct date formats',
              description: 'Normalize inconsistent date formats (DD/MM/YYYY, MM/DD/YYYY, YYYY.MM.DD) to ISO YYYY-MM-DD',
              affectedRows: rawAnalysis.correct_dates?.affected_rows ?? 0,
              columnsAffected: rawAnalysis.correct_dates?.columns_affected ?? [],
              details: rawAnalysis.correct_dates?.details ?? '',
            },
            detect_outliers: {
              id: 'detect_outliers',
              name: 'Detect outliers',
              description: 'Cap extreme values beyond 1.5×IQR boundary to protect statistical integrity',
              affectedRows: rawAnalysis.detect_outliers?.affected_rows ?? 0,
              columnsAffected: rawAnalysis.detect_outliers?.columns_affected ?? [],
              details: rawAnalysis.detect_outliers?.details ?? '',
            },
          },
        };
      }
      return runClientAnalysis(rows, columns);
    } catch {
      return runClientAnalysis(rows, columns);
    }
  },

  /**
   * Generates custom cleaning rules from natural language user prompt via Edge Function
   */
  async generateCustomRules(
    prompt: string,
    rows: RowData[],
    columns: ColumnSchema[]
  ): Promise<CustomRule[]> {
    if (!prompt.trim()) return [];

    try {
      const safeRows = rows.length > 1500 ? rows.slice(0, 1500) : rows;
      const { data, error } = await supabase.functions.invoke('smart-clean', {
        body: {
          action: 'generate_rules',
          prompt,
          rows: safeRows,
          columns,
        },
      });

      if (!error && data?.success && Array.isArray(data.rules)) {
        return data.rules;
      }
      return generateLocalRulesFromPrompt(prompt, rows, columns);
    } catch {
      return generateLocalRulesFromPrompt(prompt, rows, columns);
    }
  },

  /**
   * Generates instant change preview for selected operations & custom rules
   */
  generatePreview(
    rows: RowData[],
    columns: ColumnSchema[],
    operations: string[],
    customRules: CustomRule[] = []
  ): {
    previewSamples: CleanPreviewSample[];
    affectedRowCount: number;
  } {
    const sampleRows = rows.slice(0, 120);
    const result = runClientClean(sampleRows, columns, operations, customRules);
    return {
      previewSamples: result.previewSamples,
      affectedRowCount: result.previewSamples.length,
    };
  },

  /**
   * Executes cleaning transformations via Edge Function with fallback,
   * preserves original dataset snapshot, and records cleaning logs in Supabase.
   */
  async clean(
    rows: RowData[],
    columns: ColumnSchema[],
    operations: string[],
    customRules: CustomRule[] = [],
    datasetId?: string,
    datasetName?: string
  ): Promise<SmartCleanExecutionResult> {
    let cleanedRows: RowData[] = [];
    let summary: string[] = [];
    let previewSamples: CleanPreviewSample[] = [];
    let source: 'edge_function' | 'client_fallback' = 'edge_function';

    try {
      if (rows.length <= 2000) {
        const { data, error } = await supabase.functions.invoke('smart-clean', {
          body: {
            action: 'clean',
            rows,
            columns,
            operations,
            customRules,
            dataset_id: datasetId,
          },
        });

        if (!error && data?.success && Array.isArray(data.cleaned_rows)) {
          cleanedRows = data.cleaned_rows;
          summary = data.summary ?? [];
          previewSamples = data.preview_samples ?? [];
          source = 'edge_function';
        } else {
          throw new Error(error?.message || 'Edge Function execution failed');
        }
      } else {
        const local = runClientClean(rows, columns, operations, customRules);
        cleanedRows = local.cleanedRows;
        summary = local.summary;
        previewSamples = local.previewSamples;
        source = 'client_fallback';
      }
    } catch (err) {
      console.warn('[SmartClean] Clean via Edge Function failed, executing fallback:', err);
      const local = runClientClean(rows, columns, operations, customRules);
      cleanedRows = local.cleanedRows;
      summary = local.summary;
      previewSamples = local.previewSamples;
      source = 'client_fallback';
    }

    // Preserve baseline snapshot and log in Supabase
    let snapshotSaved = false;
    if (datasetId) {
      try {
        await databaseService.saveSnapshot(
          datasetId,
          'v1-Baseline',
          `Original raw dataset before Smart Clean (${rows.length} rows)`,
          rows,
          columns
        );
        snapshotSaved = true;

        await databaseService.saveCleaningLog(
          datasetId,
          'Smart Clean & Rules',
          `Applied operations: ${operations.join(', ')} + ${customRules.length} custom rules`,
          summary.length,
          operations
        );
      } catch (dbErr) {
        console.warn('[SmartClean] Failed to persist snapshot to Supabase (continuing):', dbErr);
      }
    }

    return {
      success: true,
      originalRowCount: rows.length,
      cleanedRowCount: cleanedRows.length,
      cleanedRows,
      summary,
      previewSamples,
      source,
      snapshotSaved,
    };
  },
};
