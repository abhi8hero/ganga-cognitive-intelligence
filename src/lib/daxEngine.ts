import type { ColumnSchema, RowData } from '@/types';

export interface DaxFunctionDef {
  name: string;
  category: 'Text' | 'Logical' | 'Math' | 'Date' | 'Cleaning';
  syntax: string;
  description: string;
  example: string;
  returns: 'string' | 'number' | 'boolean' | 'date';
}

export const DAX_FUNCTION_LIBRARY: DaxFunctionDef[] = [
  // Text
  {
    name: 'TRIM',
    category: 'Text',
    syntax: 'TRIM([ColumnName])',
    description: 'Removes all leading, trailing, and repeated whitespace characters.',
    example: 'TRIM([Customer_Name])',
    returns: 'string',
  },
  {
    name: 'UPPER',
    category: 'Text',
    syntax: 'UPPER([ColumnName])',
    description: 'Converts all letters in a text string to uppercase.',
    example: 'UPPER([City])',
    returns: 'string',
  },
  {
    name: 'LOWER',
    category: 'Text',
    syntax: 'LOWER([ColumnName])',
    description: 'Converts all letters in a text string to lowercase.',
    example: 'LOWER([Email])',
    returns: 'string',
  },
  {
    name: 'PROPER',
    category: 'Text',
    syntax: 'PROPER([ColumnName])',
    description: 'Capitalizes the first letter of each word (Title Case).',
    example: 'PROPER([Full_Name])',
    returns: 'string',
  },
  {
    name: 'CONCAT',
    category: 'Text',
    syntax: 'CONCAT([Col1], " ", [Col2])',
    description: 'Concatenates two or more text strings together with an optional delimiter.',
    example: 'CONCAT([First_Name], " ", [Last_Name])',
    returns: 'string',
  },
  {
    name: 'SUBSTITUTE',
    category: 'Text',
    syntax: 'SUBSTITUTE([ColumnName], "old_text", "new_text")',
    description: 'Replaces occurrences of specific text within a string with new text.',
    example: 'SUBSTITUTE([Phone], "-", "")',
    returns: 'string',
  },
  {
    name: 'REPLACE',
    category: 'Text',
    syntax: 'REPLACE([ColumnName], "target", "replacement")',
    description: 'Replaces target text occurrences case-insensitively.',
    example: 'REPLACE([Status], "N/A", "Unknown")',
    returns: 'string',
  },
  {
    name: 'CLEAN',
    category: 'Cleaning',
    syntax: 'CLEAN([ColumnName])',
    description: 'Removes all non-printable ASCII and control characters from text.',
    example: 'CLEAN([Description])',
    returns: 'string',
  },

  // Logical
  {
    name: 'IF',
    category: 'Logical',
    syntax: 'IF([ConditionCol] > value, "ValueIfTrue", "ValueIfFalse")',
    description: 'Returns one value if condition is TRUE, and another value if FALSE.',
    example: 'IF([Salary] > 50000, "High", "Standard")',
    returns: 'string',
  },
  {
    name: 'COALESCE',
    category: 'Logical',
    syntax: 'COALESCE([ColumnName], "DefaultValue")',
    description: 'Returns the first non-blank, non-null value among arguments.',
    example: 'COALESCE([Phone_Number], "Not Provided")',
    returns: 'string',
  },
  {
    name: 'SWITCH',
    category: 'Logical',
    syntax: 'SWITCH([ColumnName], "Val1", "Result1", "Val2", "Result2", "Default")',
    description: 'Evaluates an expression against a list of values and returns matching result.',
    example: 'SWITCH([Region], "US", "North America", "UK", "Europe", "Global")',
    returns: 'string',
  },

  // Math
  {
    name: 'ROUND',
    category: 'Math',
    syntax: 'ROUND([ColumnName], decimals)',
    description: 'Rounds a number to a specified number of decimal digits.',
    example: 'ROUND([Unit_Price] * 1.05, 2)',
    returns: 'number',
  },
  {
    name: 'ABS',
    category: 'Math',
    syntax: 'ABS([ColumnName])',
    description: 'Returns the absolute (positive) value of a number.',
    example: 'ABS([Difference])',
    returns: 'number',
  },
  {
    name: 'CEILING',
    category: 'Math',
    syntax: 'CEILING([ColumnName])',
    description: 'Rounds a number up to the nearest integer.',
    example: 'CEILING([Score])',
    returns: 'number',
  },
  {
    name: 'FLOOR',
    category: 'Math',
    syntax: 'FLOOR([ColumnName])',
    description: 'Rounds a number down to the nearest integer.',
    example: 'FLOOR([Score])',
    returns: 'number',
  },
  {
    name: 'CLIP',
    category: 'Math',
    syntax: 'CLIP([ColumnName], min_val, max_val)',
    description: 'Clips/clamps numeric values within a specified minimum and maximum boundary.',
    example: 'CLIP([Age], 0, 120)',
    returns: 'number',
  },

  // Date
  {
    name: 'STANDARDIZE_DATE',
    category: 'Date',
    syntax: 'STANDARDIZE_DATE([DateColumn])',
    description: 'Converts date strings in arbitrary formats to standard ISO YYYY-MM-DD.',
    example: 'STANDARDIZE_DATE([Join_Date])',
    returns: 'date',
  },
  {
    name: 'YEAR',
    category: 'Date',
    syntax: 'YEAR([DateColumn])',
    description: 'Extracts the 4-digit year number from a date.',
    example: 'YEAR([Order_Date])',
    returns: 'number',
  },
  {
    name: 'MONTH',
    category: 'Date',
    syntax: 'MONTH([DateColumn])',
    description: 'Extracts the month number (1-12) from a date.',
    example: 'MONTH([Order_Date])',
    returns: 'number',
  },
];

export interface DaxExecutionResult {
  success: boolean;
  targetColumn: string;
  isNewColumn: boolean;
  affectedCount: number;
  previewSample: { before: any; after: any }[];
  updatedRows: RowData[];
  updatedColumns: ColumnSchema[];
  errorMessage?: string;
}

/**
 * High-performance, chunk-friendly DAX/Excel Formula Evaluator
 * Supports fast evaluation across 100,000+ rows without freezing the UI.
 */
export function evaluateDaxFormula(
  formulaText: string,
  rows: RowData[],
  columns: ColumnSchema[],
  activeColumnName: string,
  newColumnName?: string
): DaxExecutionResult {
  const trimmed = formulaText.trim();
  const rawFormula = trimmed.startsWith('=') ? trimmed.slice(1).trim() : trimmed;

  if (!rawFormula) {
    return {
      success: false,
      targetColumn: activeColumnName,
      isNewColumn: false,
      affectedCount: 0,
      previewSample: [],
      updatedRows: rows,
      updatedColumns: columns,
      errorMessage: 'Formula cannot be empty',
    };
  }

  // Parse function name and arguments
  const fnMatch = rawFormula.match(/^([A-Z_]+)\s*\((.*)\)$/is);
  if (!fnMatch) {
    return {
      success: false,
      targetColumn: activeColumnName,
      isNewColumn: false,
      affectedCount: 0,
      previewSample: [],
      updatedRows: rows,
      updatedColumns: columns,
      errorMessage: 'Invalid syntax. Example format: TRIM([Column]) or IF([Col] > 0, "Yes", "No")',
    };
  }

  const fnName = fnMatch[1].toUpperCase();
  const rawArgs = fnMatch[2];

  // Tokenize arguments respecting quotes and brackets
  const args = splitFormulaArguments(rawArgs);

  const isCreatingNewCol = Boolean(newColumnName && newColumnName.trim() && newColumnName.trim() !== activeColumnName);
  const targetCol = isCreatingNewCol ? newColumnName!.trim() : activeColumnName;

  // Determine row evaluator function
  const evaluator = buildRowEvaluator(fnName, args, columns, activeColumnName);
  if (evaluator.error) {
    return {
      success: false,
      targetColumn: targetCol,
      isNewColumn: isCreatingNewCol,
      affectedCount: 0,
      previewSample: [],
      updatedRows: rows,
      updatedColumns: columns,
      errorMessage: evaluator.error,
    };
  }

  const updatedRows: RowData[] = new Array(rows.length);
  let affectedCount = 0;
  const previewSample: { before: any; after: any }[] = [];

  const fn = evaluator.fn!;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const prevVal = row[activeColumnName];
    const newVal = fn(row);

    if (newVal !== prevVal) {
      affectedCount++;
    }

    if (previewSample.length < 5) {
      previewSample.push({ before: prevVal ?? null, after: newVal });
    }

    updatedRows[i] = {
      ...row,
      [targetCol]: newVal,
    };
  }

  let updatedColumns = [...columns];
  if (isCreatingNewCol && !columns.some((c) => c.name.toLowerCase() === targetCol.toLowerCase())) {
    const sampleType = typeof previewSample[0]?.after;
    const inferredType: ColumnSchema['type'] =
      sampleType === 'number' ? 'number' : sampleType === 'boolean' ? 'boolean' : 'string';
    updatedColumns.push({
      name: targetCol,
      originalName: targetCol,
      type: inferredType,
      nullCount: 0,
      uniqueCount: 0,
      sampleValues: previewSample.map((s) => String(s.after ?? '')).slice(0, 5),
    });
  }

  return {
    success: true,
    targetColumn: targetCol,
    isNewColumn: isCreatingNewCol,
    affectedCount,
    previewSample,
    updatedRows,
    updatedColumns,
  };
}

/**
 * Split arguments respecting string literals and nested brackets
 */
function splitFormulaArguments(argString: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  let quoteChar = '';
  let bracketDepth = 0;

  for (let i = 0; i < argString.length; i++) {
    const ch = argString[i];
    if ((ch === '"' || ch === "'") && (i === 0 || argString[i - 1] !== '\\')) {
      if (!inQuotes) {
        inQuotes = true;
        quoteChar = ch;
      } else if (quoteChar === ch) {
        inQuotes = false;
      }
      current += ch;
    } else if (ch === '[' && !inQuotes) {
      bracketDepth++;
      current += ch;
    } else if (ch === ']' && !inQuotes) {
      bracketDepth = Math.max(0, bracketDepth - 1);
      current += ch;
    } else if (ch === ',' && !inQuotes && bracketDepth === 0) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }

  if (current.trim()) {
    result.push(current.trim());
  }

  return result;
}

/**
 * Extract column name from token like [Column_Name] or raw text
 */
function cleanColToken(token: string): string {
  const m = token.match(/^\[(.*)\]$/);
  return m ? m[1].trim() : token.trim().replace(/^["']|["']$/g, '');
}

/**
 * Build optimized per-row evaluator function
 */
function buildRowEvaluator(
  fnName: string,
  args: string[],
  columns: ColumnSchema[],
  activeColumnName: string
): { fn?: (row: RowData) => any; error?: string } {
  // Helper to extract value or column from argument token
  const resolveToken = (token: string, row: RowData) => {
    if (!token) return '';
    const trimmed = token.trim();
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      const col = trimmed.slice(1, -1);
      return row[col];
    }
    // String literal
    if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
      return trimmed.slice(1, -1);
    }
    // Number literal
    if (!isNaN(Number(trimmed))) {
      return Number(trimmed);
    }
    // Boolean
    if (trimmed.toLowerCase() === 'true') return true;
    if (trimmed.toLowerCase() === 'false') return false;
    // Fallback column lookup
    if (columns.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      return row[trimmed];
    }
    return trimmed;
  };

  const primaryCol = args[0] ? cleanColToken(args[0]) : activeColumnName;

  switch (fnName) {
    case 'TRIM': {
      return {
        fn: (row) => {
          const val = row[primaryCol];
          if (val === null || val === undefined) return '';
          return String(val).trim().replace(/\s+/g, ' ');
        },
      };
    }

    case 'UPPER': {
      return {
        fn: (row) => {
          const val = row[primaryCol];
          if (val === null || val === undefined) return '';
          return String(val).toUpperCase();
        },
      };
    }

    case 'LOWER': {
      return {
        fn: (row) => {
          const val = row[primaryCol];
          if (val === null || val === undefined) return '';
          return String(val).toLowerCase();
        },
      };
    }

    case 'PROPER': {
      return {
        fn: (row) => {
          const val = row[primaryCol];
          if (val === null || val === undefined) return '';
          return String(val).replace(/\b\w/g, (char) => char.toUpperCase());
        },
      };
    }

    case 'CLEAN': {
      return {
        fn: (row) => {
          const val = row[primaryCol];
          if (val === null || val === undefined) return '';
          return String(val).replace(/[\x00-\x1F\x7F]/g, '');
        },
      };
    }

    case 'CONCAT': {
      return {
        fn: (row) => {
          return args
            .map((arg) => {
              const res = resolveToken(arg, row);
              return res === null || res === undefined ? '' : String(res);
            })
            .join('');
        },
      };
    }

    case 'SUBSTITUTE':
    case 'REPLACE': {
      const oldText = args[1] ? String(resolveToken(args[1], {})) : '';
      const newText = args[2] ? String(resolveToken(args[2], {})) : '';
      return {
        fn: (row) => {
          const val = row[primaryCol];
          if (val === null || val === undefined) return '';
          const str = String(val);
          if (!oldText) return str;
          return str.split(oldText).join(newText);
        },
      };
    }

    case 'COALESCE': {
      return {
        fn: (row) => {
          for (const arg of args) {
            const val = resolveToken(arg, row);
            if (val !== null && val !== undefined && String(val).trim() !== '' && String(val).toLowerCase() !== 'null') {
              return val;
            }
          }
          return '';
        },
      };
    }

    case 'IF': {
      if (args.length < 3) {
        return { error: 'IF requires 3 arguments: IF(condition, value_if_true, value_if_false)' };
      }
      const rawCondition = args[0];
      const trueValToken = args[1];
      const falseValToken = args[2];

      // Parse condition like [Age] > 18 or [Status] == "Active" or [City] != ""
      const condMatch = rawCondition.match(/(.+?)\s*(==|!=|>=|<=|>|<|=)\s*(.+)/);

      return {
        fn: (row) => {
          let conditionResult = false;
          if (condMatch) {
            const left = resolveToken(condMatch[1], row);
            const op = condMatch[2];
            const right = resolveToken(condMatch[3], row);

            const numLeft = Number(left);
            const numRight = Number(right);
            const bothNumeric = !isNaN(numLeft) && !isNaN(numRight);

            if (bothNumeric) {
              if (op === '>' ) conditionResult = numLeft > numRight;
              else if (op === '<') conditionResult = numLeft < numRight;
              else if (op === '>=') conditionResult = numLeft >= numRight;
              else if (op === '<=') conditionResult = numLeft <= numRight;
              else if (op === '==' || op === '=') conditionResult = numLeft === numRight;
              else if (op === '!=') conditionResult = numLeft !== numRight;
            } else {
              const strLeft = String(left ?? '').toLowerCase();
              const strRight = String(right ?? '').toLowerCase();
              if (op === '==' || op === '=') conditionResult = strLeft === strRight;
              else if (op === '!=') conditionResult = strLeft !== strRight;
              else conditionResult = false;
            }
          } else {
            const val = resolveToken(rawCondition, row);
            conditionResult = Boolean(val && String(val).trim() !== '' && String(val) !== '0');
          }

          return conditionResult ? resolveToken(trueValToken, row) : resolveToken(falseValToken, row);
        },
      };
    }

    case 'ROUND': {
      const decimals = args[1] ? Number(resolveToken(args[1], {})) || 0 : 0;
      return {
        fn: (row) => {
          const val = row[primaryCol];
          if (val === null || val === undefined || isNaN(Number(val))) return val;
          const factor = Math.pow(10, decimals);
          return Math.round(Number(val) * factor) / factor;
        },
      };
    }

    case 'ABS': {
      return {
        fn: (row) => {
          const val = row[primaryCol];
          if (val === null || val === undefined || isNaN(Number(val))) return val;
          return Math.abs(Number(val));
        },
      };
    }

    case 'CLIP': {
      const minVal = args[1] ? Number(resolveToken(args[1], {})) : -Infinity;
      const maxVal = args[2] ? Number(resolveToken(args[2], {})) : Infinity;
      return {
        fn: (row) => {
          const val = row[primaryCol];
          if (val === null || val === undefined || isNaN(Number(val))) return val;
          const num = Number(val);
          return Math.max(minVal, Math.min(maxVal, num));
        },
      };
    }

    case 'STANDARDIZE_DATE': {
      return {
        fn: (row) => {
          const val = row[primaryCol];
          if (!val) return '';
          const str = String(val).trim();
          const d = new Date(str);
          if (isNaN(d.getTime())) return str;
          return d.toISOString().split('T')[0];
        },
      };
    }

    case 'YEAR': {
      return {
        fn: (row) => {
          const val = row[primaryCol];
          if (!val) return '';
          const d = new Date(String(val).trim());
          if (isNaN(d.getTime())) return '';
          return d.getFullYear();
        },
      };
    }

    default:
      return { error: `Unsupported function "${fnName}". Use TRIM, UPPER, LOWER, IF, COALESCE, CONCAT, ROUND, etc.` };
  }
}
