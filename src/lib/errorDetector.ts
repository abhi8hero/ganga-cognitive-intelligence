import type { ColumnSchema, DataError, ErrorType, RowData } from '@/types';

// Generates a unique enough id for client-side errors
function genId(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

const DATE_FORMATS = [
  /^\d{4}-\d{2}-\d{2}$/,          // ISO: 2023-01-15
  /^\d{2}\/\d{2}\/\d{4}$/,        // US: 01/15/2023
  /^\d{2}-\d{2}-\d{4}$/,          // EU: 15-01-2023
  /^\d{4}\/\d{2}\/\d{2}$/,        // Asian: 2023/01/15
];

export function isValidDate(value: string): boolean {
  const trimmed = value.trim();
  return DATE_FORMATS.some((re) => re.test(trimmed)) && !isNaN(Date.parse(trimmed));
}

export function isNumeric(value: string): boolean {
  return !isNaN(Number(value.replace(/,/g, ''))) && value.trim() !== '';
}

function hasExtraWhitespace(value: string): boolean {
  return value !== value.trim() || /\s{2,}/.test(value);
}

// Placeholder tokens that count as missing values (case-insensitive)
const MISSING_TOKENS = new Set([
  'null', 'n/a', 'na', 'nan', 'none', 'nil', 'undefined',
  '-', '--', '?', '#n/a', '#value!', 'missing',
  '9999', '-9999', '999', '-999', '#div/0!', '#ref!',
]);

export function isMissingValue(value: string | null): boolean {
  if (value === null) return true;
  const t = value.trim().toLowerCase();
  return t === '' || MISSING_TOKENS.has(t);
}

type ValueCategory = 'number' | 'date' | 'text';

function categorize(value: string): ValueCategory {
  if (isNumeric(value)) return 'number';
  if (isValidDate(value)) return 'date';
  return 'text';
}

export interface ErrorDetectionResult {
  errors: DataError[];
  duplicateRowIndices: Set<number>;
  errorCellMap: Map<string, ErrorType[]>;
}

export function detectErrors(
  rows: RowData[],
  columns: ColumnSchema[],
  datasetId = 'local'
): ErrorDetectionResult {
  const errors: DataError[] = [];
  const errorCellMap = new Map<string, ErrorType[]>();
  const duplicateRowIndices = new Set<number>();

  const isLargeDataset = rows.length > 15_000;
  const MAX_DETAILED_ERRORS = 3_000;

  const addError = (
    rowIndex: number | null,
    columnName: string | null,
    type: ErrorType,
    description: string,
    suggestedFix: string | null = null
  ) => {
    if (errors.length < MAX_DETAILED_ERRORS) {
      errors.push({
        id: genId(),
        dataset_id: datasetId,
        row_index: rowIndex,
        column_name: columnName,
        error_type: type,
        error_description: description,
        suggested_fix: suggestedFix,
        is_fixed: false,
        created_at: new Date().toISOString(),
      });
    }
    if (rowIndex !== null && columnName !== null) {
      const key = `${rowIndex}::${columnName}`;
      const existing = errorCellMap.get(key) ?? [];
      errorCellMap.set(key, [...existing, type]);
    }
  };

  // Dominant value category per mixed column (sampled for large datasets)
  const dominantCategories = new Map<string, ValueCategory>();
  const sampleForDominant = isLargeDataset ? rows.slice(0, 5_000) : rows;
  for (const col of columns) {
    if (col.type !== 'mixed') continue;
    const counts: Record<ValueCategory, number> = { number: 0, date: 0, text: 0 };
    for (const row of sampleForDominant) {
      const v = row?.[col.name];
      if (v === null || v === undefined || isMissingValue(String(v))) continue;
      counts[categorize(String(v))]++;
    }
    const dominant = (Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'text') as ValueCategory;
    dominantCategories.set(col.name, dominant);
  }

  // Check empty columns
  for (const col of columns) {
    if (col.type === 'empty') {
      addError(null, col.name, 'empty_column', `Column "${col.name}" is entirely empty`, 'Consider removing this column');
    }
  }

  // Fast row-level hash for duplicate detection without JSON.stringify/Object.keys
  const colNames = columns.map((c) => c.name);
  const rowHashes = new Map<string, number>();

  // Process rows with high-speed string signature
  const rowCount = rows.length;
  for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
    const row = rows[rowIndex];
    if (!row || typeof row !== 'object') continue;

    // Fast signature calculation
    let rowHash = '';
    for (let c = 0; c < colNames.length; c++) {
      const val = row[colNames[c]];
      rowHash += (val === null || val === undefined ? '' : String(val).trim().toLowerCase()) + '§';
    }

    // Duplicate check
    if (rowHashes.has(rowHash)) {
      const firstIdx = rowHashes.get(rowHash)!;
      if (!duplicateRowIndices.has(firstIdx)) {
        addError(firstIdx, null, 'duplicate_row', `Row ${firstIdx + 1} is a duplicate`, 'Remove duplicate row');
        duplicateRowIndices.add(firstIdx);
      }
      addError(rowIndex, null, 'duplicate_row', `Row ${rowIndex + 1} is a duplicate of row ${firstIdx + 1}`, 'Remove duplicate row');
      duplicateRowIndices.add(rowIndex);
    } else {
      rowHashes.set(rowHash, rowIndex);
    }

    // Column-level checks
    for (let c = 0; c < columns.length; c++) {
      const col = columns[c];
      const rawValue = row[col.name];
      const value = rawValue === null || rawValue === undefined ? null : String(rawValue);

      // Missing value
      if (value === null || isMissingValue(value)) {
        addError(rowIndex, col.name, 'missing_value', `Missing value in "${col.name}" at row ${rowIndex + 1}`, 'Fill in the missing value or remove the row');
        continue;
      }

      // Extra whitespace
      if (typeof value === 'string' && hasExtraWhitespace(value)) {
        addError(rowIndex, col.name, 'extra_whitespace', `Extra whitespace in "${col.name}" at row ${rowIndex + 1}`, 'Trim whitespace');
      }

      // Type validation
      if (col.type === 'number' && !isNumeric(value)) {
        addError(rowIndex, col.name, 'invalid_type', `Expected number in "${col.name}" at row ${rowIndex + 1}, got: "${value}"`, `Convert "${value}" to a valid number`);
      } else if (col.type === 'date') {
        if (!isValidDate(value)) {
          addError(rowIndex, col.name, 'wrong_date_format', `Invalid date format in "${col.name}" at row ${rowIndex + 1}: "${value}"`, 'Use format YYYY-MM-DD');
        }
      } else if (col.type === 'mixed') {
        const dominant = dominantCategories.get(col.name) ?? 'text';
        const category = categorize(value);
        if (category !== dominant) {
          addError(rowIndex, col.name, 'invalid_type', `Odd data type in "${col.name}" at row ${rowIndex + 1}: expected ${dominant}, got "${value}"`, `Standardize the cell to ${dominant} or fix the column type`);
        }
      }

      // Encoding check: non-printable characters
      if (/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(value)) {
        addError(rowIndex, col.name, 'encoding', `Encoding issue in "${col.name}" at row ${rowIndex + 1}`, 'Remove or replace non-printable characters');
      }
    }
  }

  return { errors, duplicateRowIndices, errorCellMap };
}
