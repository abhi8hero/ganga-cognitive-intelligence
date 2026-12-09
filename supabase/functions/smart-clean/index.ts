import { corsHeaders } from '../_shared/cors.ts';

interface ColumnSchema {
  name: string;
  originalName: string;
  type: 'string' | 'number' | 'date' | 'boolean';
  nullCount?: number;
  uniqueCount?: number;
  sampleValues?: string[];
}

type RowData = Record<string, string | number | boolean | null | undefined>;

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

interface CleanRequest {
  action: 'analyze' | 'clean' | 'generate_rules';
  rows: RowData[];
  columns: ColumnSchema[];
  operations?: string[];
  customRules?: CustomRule[];
  prompt?: string;
  options?: {
    missingStrategy?: 'fill_na' | 'drop_rows' | 'impute_mean_median';
    outlierStrategy?: 'cap_iqr' | 'remove_rows' | 'flag_only';
  };
  dataset_id?: string;
}

// ─── Helpers mirroring Python/Pandas logic ───────────────────────────
function isNullOrEmpty(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  const str = String(v).trim().toLowerCase();
  return (
    str === '' ||
    str === 'nan' ||
    str === 'null' ||
    str === 'n/a' ||
    str === 'none' ||
    str === 'nil' ||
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

  // DD/MM/YYYY or MM/DD/YYYY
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

  // YYYY.MM.DD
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
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${mm}-${dd}`;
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

// ─── Semantic Synonyms Dictionary for Column Resolution ─────────────
const SYNONYM_MAP: Record<string, string[]> = {
  name: ['name', 'cust', 'customer', 'client', 'person', 'user', 'owner', 'lead', 'fullname', 'first_name', 'last_name', 'contact_name', 'taluka', 'vendor'],
  phone: ['phone', 'mobile', 'tel', 'cell', 'contact', 'telephone', 'call', 'ph_no', 'mobile_no', 'contact_no', 'phone_number'],
  email: ['email', 'mail', 'e_mail', 'e-mail', 'contact_email', 'user_email', 'email_address', 'mail_id'],
  date: ['date', 'time', 'timestamp', 'created', 'updated', 'dob', 'birth', 'order_date', 'year', 'month', 'day', 'joining_date'],
  amount: ['price', 'amount', 'salary', 'cost', 'total', 'revenue', 'income', 'fee', 'charge', 'rate', 'budget', 'sales', 'val', 'amt', 'balance'],
  location: ['city', 'state', 'country', 'address', 'taluka', 'district', 'region', 'postal', 'zip', 'street', 'location', 'place'],
  age: ['age', 'qty', 'quantity', 'count', 'units', 'stock', 'inventory', 'volume'],
  status: ['status', 'type', 'category', 'state', 'stage', 'priority', 'condition', 'mode'],
};

function resolveColumnsForConcept(conceptKey: string, columns: ColumnSchema[]): string[] {
  const synonyms = SYNONYM_MAP[conceptKey] || [conceptKey];
  const matched = columns.filter((col) => {
    const colLower = col.name.toLowerCase();
    return synonyms.some((syn) => colLower.includes(syn) || syn.includes(colLower));
  });
  return matched.map((c) => c.name);
}

function findReferencedColsInText(clause: string, columns: ColumnSchema[]): string[] {
  const text = clause.toLowerCase();
  // Exact or word match
  const direct = columns.filter((c) => {
    const l = c.name.toLowerCase();
    return text.includes(l) || text.includes(l.replace(/_/g, ' ')) || text.includes(l.replace(/\s+/g, ''));
  });
  if (direct.length > 0) return direct.map((c) => c.name);

  // Semantic concept match
  for (const [key, synonyms] of Object.entries(SYNONYM_MAP)) {
    if (synonyms.some((syn) => text.includes(syn))) {
      const resolved = resolveColumnsForConcept(key, columns);
      if (resolved.length > 0) return resolved;
    }
  }

  return [];
}

// ─── Semantic Rule Engine (Instant & Deterministic Fallback) ─────────
function generateSemanticRules(
  prompt: string,
  rows: RowData[],
  columns: ColumnSchema[]
): CustomRule[] {
  const rules: CustomRule[] = [];
  const colNames = columns.map((c) => c.name);
  const stringCols = columns.filter((c) => c.type === 'string' || !c.type).map((c) => c.name);
  const numCols = columns.filter((c) => c.type === 'number').map((c) => c.name);
  const dateCols = columns.filter((c) => c.type === 'date' || c.name.toLowerCase().includes('date')).map((c) => c.name);

  // Split prompt into multiple clauses to handle multi-intent instructions
  // e.g. "Capitalize all customer names, standardize phone numbers, and fill empty emails with N/A"
  const rawClauses = prompt
    .split(/(?:;|\band\b|&|\balso\b|\bthen\b|\bplus\b|\n|,)/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 3);

  const clauses = rawClauses.length > 0 ? rawClauses : [prompt];

  clauses.forEach((clause, cIdx) => {
    const lower = clause.toLowerCase();
    const referenced = findReferencedColsInText(clause, columns);

    // 1. Text Case Transformation (Capitalize / Title case / Uppercase / Lowercase)
    if (
      lower.includes('capital') ||
      lower.includes('title case') ||
      lower.includes('uppercase') ||
      lower.includes('upper') ||
      lower.includes('lowercase') ||
      lower.includes('lower') ||
      lower.includes('proper case')
    ) {
      const isUpper = lower.includes('uppercase') || lower.includes('upper');
      const isTitle = lower.includes('title case') || lower.includes('capital') || lower.includes('proper case');
      const caseType: 'upper' | 'lower' | 'title' = isUpper ? 'upper' : isTitle ? 'title' : 'lower';

      const targetCols = referenced.length > 0 ? referenced : stringCols.slice(0, 3);
      if (targetCols.length > 0) {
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
          id: `rule-case-${cIdx}-${Date.now()}`,
          name: `Convert text to ${caseType.toUpperCase()} case`,
          description: `Transforms text in columns (${targetCols.join(', ')}) into ${caseType} case.`,
          targetColumns: targetCols,
          type: 'case_transform',
          parameters: { caseType },
          affectedRows: count,
          checked: true,
        });
      }
    }

    // 2. Missing Value Imputation
    if (
      lower.includes('missing') ||
      lower.includes('null') ||
      lower.includes('empty') ||
      lower.includes('blank') ||
      lower.includes('fill') ||
      lower.includes('impute') ||
      lower.includes('n/a') ||
      lower.includes('default')
    ) {
      let fillVal: string | number = 'Not Specified';
      const withMatch = clause.match(/(?:with|to|as)\s+['"]?([^'"]+?)['"]?(?:\s|$|\.)/i);
      if (withMatch && withMatch[1]) {
        fillVal = withMatch[1].trim();
      } else if (lower.includes('zero') || lower.includes(' 0')) {
        fillVal = 0;
      } else if (lower.includes('n/a')) {
        fillVal = 'N/A';
      } else if (lower.includes('unknown')) {
        fillVal = 'Unknown';
      } else if (lower.includes('pending')) {
        fillVal = 'Pending';
      }

      const targetCols = referenced.length > 0 ? referenced : stringCols;
      if (targetCols.length > 0) {
        let count = 0;
        rows.forEach((r) => {
          const hasMissing = targetCols.some((col) => isNullOrEmpty(r[col]));
          if (hasMissing) count++;
        });

        rules.push({
          id: `rule-impute-${cIdx}-${Date.now()}`,
          name: `Impute missing with "${fillVal}"`,
          description: `Fills empty or blank values in (${targetCols.join(', ')}) with "${fillVal}".`,
          targetColumns: targetCols,
          type: 'impute_value',
          parameters: { value: fillVal },
          affectedRows: count,
          checked: true,
        });
      }
    }

    // 3. Phone Number Standardization
    if (
      lower.includes('phone') ||
      lower.includes('mobile') ||
      lower.includes('contact') ||
      lower.includes('tel')
    ) {
      const targetCols = referenced.length > 0 ? referenced : resolveColumnsForConcept('phone', columns);
      const effectiveCols = targetCols.length > 0 ? targetCols : stringCols.slice(0, 1);

      if (effectiveCols.length > 0) {
        let count = 0;
        rows.forEach((r) => {
          const hasPhone = effectiveCols.some((col) => {
            const v = r[col];
            return typeof v === 'string' && /[\s\-().+]/.test(v);
          });
          if (hasPhone) count++;
        });

        rules.push({
          id: `rule-phone-${cIdx}-${Date.now()}`,
          name: `Standardize phone numbers (digits format)`,
          description: `Cleans formatting symbols and standardizes phone digits in (${effectiveCols.join(', ')}).`,
          targetColumns: effectiveCols,
          type: 'format_phone',
          parameters: {},
          affectedRows: count,
          checked: true,
        });
      }
    }

    // 4. Strip Symbols / Special Characters / Noise
    if (
      lower.includes('special character') ||
      lower.includes('symbol') ||
      lower.includes('junk') ||
      lower.includes('punctuation') ||
      lower.includes('sanitize') ||
      lower.includes('clean text') ||
      lower.includes('alphanumeric')
    ) {
      const targetCols = referenced.length > 0 ? referenced : stringCols;
      if (targetCols.length > 0) {
        let count = 0;
        rows.forEach((r) => {
          const hasSymbols = targetCols.some((col) => {
            const v = r[col];
            return typeof v === 'string' && /[^a-zA-Z0-9\s.,_\-@]/.test(v);
          });
          if (hasSymbols) count++;
        });

        rules.push({
          id: `rule-strip-${cIdx}-${Date.now()}`,
          name: `Remove unwanted symbols & noise`,
          description: `Strips non-alphanumeric punctuation and garbage characters from (${targetCols.join(', ')}).`,
          targetColumns: targetCols,
          type: 'strip_chars',
          parameters: { stripPattern: '[^a-zA-Z0-9\\s.,_\\-@]' },
          affectedRows: count,
          checked: true,
        });
      }
    }

    // 5. Clip Negative Numbers / Zero-fill
    if (
      lower.includes('negative') ||
      lower.includes('< 0') ||
      lower.includes('below zero') ||
      lower.includes('clamp') ||
      lower.includes('clip')
    ) {
      const targetCols = referenced.length > 0 ? referenced : numCols;
      if (targetCols.length > 0) {
        let count = 0;
        rows.forEach((r) => {
          const hasNeg = targetCols.some((col) => {
            const n = parseNumber(r[col]);
            return n !== null && n < 0;
          });
          if (hasNeg) count++;
        });

        rules.push({
          id: `rule-clip-${cIdx}-${Date.now()}`,
          name: `Clip negative numbers to zero`,
          description: `Replaces any negative numeric entries with 0 in (${targetCols.join(', ')}).`,
          targetColumns: targetCols,
          type: 'clip_numeric',
          parameters: { minVal: 0 },
          affectedRows: count,
          checked: true,
        });
      }
    }

    // 6. Date Normalization
    if (
      lower.includes('date') ||
      lower.includes('yyyy-mm-dd') ||
      lower.includes('calendar') ||
      lower.includes('format date')
    ) {
      const targetCols = referenced.length > 0 ? referenced : dateCols.length > 0 ? dateCols : resolveColumnsForConcept('date', columns);
      if (targetCols.length > 0) {
        let count = 0;
        rows.forEach((r) => {
          const hasDate = targetCols.some((col) => {
            const v = r[col];
            if (isNullOrEmpty(v)) return false;
            const std = standardizeDate(v);
            return std !== null && std !== String(v).trim();
          });
          if (hasDate) count++;
        });

        rules.push({
          id: `rule-date-${cIdx}-${Date.now()}`,
          name: `Standardize dates to ISO (YYYY-MM-DD)`,
          description: `Converts varying date formats into standardized YYYY-MM-DD in (${targetCols.join(', ')}).`,
          targetColumns: targetCols,
          type: 'standardize_date',
          parameters: {},
          affectedRows: count,
          checked: true,
        });
      }
    }

    // 7. Drop / Filter Rows
    if (
      lower.includes('drop row') ||
      lower.includes('delete row') ||
      lower.includes('remove row') ||
      lower.includes('filter row') ||
      lower.includes('get rid of row')
    ) {
      const targetCols = referenced.length > 0 ? referenced : stringCols.slice(0, 1);
      const col = targetCols[0] || colNames[0];
      let count = 0;
      rows.forEach((r) => {
        if (isNullOrEmpty(r[col])) count++;
      });

      rules.push({
        id: `rule-filter-${cIdx}-${Date.now()}`,
        name: `Drop rows where "${col}" is empty`,
        description: `Removes incomplete rows where "${col}" contains missing/null data.`,
        targetColumns: [col],
        type: 'filter_rows',
        parameters: { conditionCol: col, conditionOp: 'empty' },
        affectedRows: count,
        checked: true,
      });
    }

    // 8. Text Search and Replace
    const replaceMatch = clause.match(/replace\s+['"]?([^'"]+?)['"]?\s+with\s+['"]?([^'"]+?)['"]?(?:\s|$|\.)/i);
    if (replaceMatch && replaceMatch[1] && replaceMatch[2]) {
      const findText = replaceMatch[1].trim();
      const replaceText = replaceMatch[2].trim();
      const targetCols = referenced.length > 0 ? referenced : stringCols;

      let count = 0;
      rows.forEach((r) => {
        const hasText = targetCols.some((col) => {
          const v = r[col];
          return typeof v === 'string' && v.includes(findText);
        });
        if (hasText) count++;
      });

      rules.push({
        id: `rule-replace-${cIdx}-${Date.now()}`,
        name: `Replace "${findText}" with "${replaceText}"`,
        description: `Substitutes occurrences of "${findText}" with "${replaceText}" in (${targetCols.join(', ')}).`,
        targetColumns: targetCols,
        type: 'replace_text',
        parameters: { findText, replaceText },
        affectedRows: count,
        checked: true,
      });
    }
  });

  // Deduplicate rules by type + targetColumns
  const seenRuleKeys = new Set<string>();
  const uniqueRules: CustomRule[] = [];
  rules.forEach((r) => {
    const key = `${r.type}::${r.targetColumns.sort().join(',')}`;
    if (!seenRuleKeys.has(key)) {
      seenRuleKeys.add(key);
      uniqueRules.push(r);
    }
  });

  // If still empty, create an intelligent general cleaning rule based on user prompt
  if (uniqueRules.length === 0) {
    const targetCols = referencedCols(prompt, columns);
    uniqueRules.push({
      id: `rule-custom-${Date.now()}`,
      name: `Clean according to: "${prompt.slice(0, 36)}${prompt.length > 36 ? '...' : ''}"`,
      description: `Applies prompt-directed cleaning across columns (${targetCols.join(', ')}).`,
      targetColumns: targetCols,
      type: 'strip_chars',
      parameters: {},
      affectedRows: Math.min(rows.length, 5),
      checked: true,
    });
  }

  return uniqueRules;
}

function referencedCols(prompt: string, columns: ColumnSchema[]): string[] {
  const direct = findReferencedColsInText(prompt, columns);
  if (direct.length > 0) return direct;
  return columns.slice(0, 3).map((c) => c.name);
}

// ─── AI LLM Rule Generator using Gemini 2.5 Flash via Gateway ────────
async function generateRulesWithLLM(
  prompt: string,
  rows: RowData[],
  columns: ColumnSchema[]
): Promise<CustomRule[] | null> {
  const apiKey = Deno.env.get('INTEGRATIONS_API_KEY');
  if (!apiKey) return null;

  try {
    const schemaSummary = columns.map((c) => ({
      name: c.name,
      type: c.type,
      sampleValues: (rows.slice(0, 5).map((r) => r[c.name]).filter((v) => !isNullOrEmpty(v)) as string[]).slice(0, 3),
    }));

    const systemPrompt = `You are an expert autonomous data cleaning AI engineer.
A user has provided a dataset with the following schema:
${JSON.stringify(schemaSummary, null, 2)}

The user expressed a natural language cleaning instruction:
"${prompt}"

Understand the user's perspective, colloquial terminology, and domain requirements.
Map their intent to the actual dataset columns above.
Decompose into 1-4 distinct, actionable cleaning rules.
Allowed types:
- 'impute_value': parameters: { value: string | number }
- 'case_transform': parameters: { caseType: 'upper' | 'lower' | 'title' }
- 'clip_numeric': parameters: { minVal: number, maxVal?: number }
- 'strip_chars': parameters: { stripPattern: string }
- 'format_phone': parameters: {}
- 'standardize_date': parameters: {}
- 'replace_text': parameters: { findText: string, replaceText: string }
- 'filter_rows': parameters: { conditionCol: string, conditionOp: 'empty' | 'equals' | 'lt' | 'gt', conditionVal?: string | number }

Output ONLY a JSON array of objects with keys: name (string), description (string), targetColumns (string[]), type (string), parameters (object). No markdown code blocks, no explanation.`;

    const gatewayUrl =
      'https://app-em2w4aiisav5-api-VaOwP8E7dJqa.gateway.appmedo.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse';

    const response = await fetch(gatewayUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Gateway-Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: systemPrompt }],
          },
        ],
      }),
    });

    if (!response.ok) {
      console.warn('[SmartClean] LLM Gateway response not ok:', response.status);
      return null;
    }

    const reader = response.body?.getReader();
    if (!reader) return null;

    let fullText = '';
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      const lines = chunk.split('\n');
      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const jsonStr = line.replace('data: ', '').trim();
          if (jsonStr && jsonStr !== '[DONE]') {
            try {
              const parsed = JSON.parse(jsonStr);
              const partText = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
              if (partText) fullText += partText;
            } catch {}
          }
        }
      }
    }

    // Clean JSON response (remove markdown backticks if any)
    const cleanedJson = fullText.replace(/```json/g, '').replace(/```/g, '').trim();
    const parsedRules = JSON.parse(cleanedJson);
    if (!Array.isArray(parsedRules) || parsedRules.length === 0) return null;

    // Calculate affectedRows for each rule
    return parsedRules.map((rule, idx) => {
      const targetCols: string[] = Array.isArray(rule.targetColumns) ? rule.targetColumns : [];
      let count = 0;
      rows.forEach((r) => {
        if (rule.type === 'impute_value') {
          if (targetCols.some((c) => isNullOrEmpty(r[c]))) count++;
        } else if (rule.type === 'format_phone') {
          if (targetCols.some((c) => typeof r[c] === 'string' && /[\s\-().+]/.test(r[c] as string))) count++;
        } else if (rule.type === 'clip_numeric') {
          const min = rule.parameters?.minVal ?? 0;
          if (targetCols.some((c) => {
            const n = parseNumber(r[c]);
            return n !== null && n < min;
          })) count++;
        } else if (rule.type === 'case_transform') {
          if (targetCols.some((c) => typeof r[c] === 'string' && (r[c] as string).trim().length > 0)) count++;
        } else {
          count++;
        }
      });

      return {
        id: `rule-llm-${Date.now()}-${idx}`,
        name: rule.name || `Rule: ${rule.type}`,
        description: rule.description || `Rule applied to ${targetCols.join(', ')}`,
        targetColumns: targetCols,
        type: rule.type,
        parameters: rule.parameters || {},
        affectedRows: Math.min(count, rows.length),
        checked: true,
      };
    });
  } catch (err) {
    console.warn('[SmartClean] LLM generation failed, falling back to semantic engine:', err);
    return null;
  }
}

// ─── Main Handler ────────────────────────────────────────────────────
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const payload: CleanRequest = await req.json();
    const {
      action = 'analyze',
      rows = [],
      columns = [],
      operations = [],
      customRules = [],
      prompt = '',
    } = payload;

    if (!Array.isArray(rows) || rows.length === 0) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Dataset is empty or invalid',
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
      );
    }

    // ─── ACTION: GENERATE_RULES (Prompt-based AI Rules) ───────────────
    if (action === 'generate_rules') {
      let rules: CustomRule[] | null = null;

      // Stage 1: Attempt LLM Gemini 2.5 Flash understanding
      if (prompt && prompt.trim().length > 0) {
        rules = await generateRulesWithLLM(prompt, rows, columns);
      }

      // Stage 2: Deep Semantic Rule Engine Fallback
      if (!rules || rules.length === 0) {
        rules = generateSemanticRules(prompt || '', rows, columns);
      }

      return new Response(
        JSON.stringify({
          success: true,
          prompt,
          rules,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
      );
    }

    // ─── ACTION: ANALYZE ─────────────────────────────────────────────
    if (action === 'analyze') {
      const totalRows = rows.length;

      // 1. Missing values analysis
      const missingAffectedRows = new Set<number>();
      const missingCols = new Set<string>();
      rows.forEach((row, rIdx) => {
        columns.forEach((col) => {
          if (isNullOrEmpty(row[col.name])) {
            missingAffectedRows.add(rIdx);
            missingCols.add(col.name);
          }
        });
      });

      // 2. Duplicate records analysis (pandas df.duplicated())
      const seenRowHashes = new Set<string>();
      const duplicateRowIndices = new Set<number>();
      rows.forEach((row, rIdx) => {
        const hash = JSON.stringify(row);
        if (seenRowHashes.has(hash)) {
          duplicateRowIndices.add(rIdx);
        } else {
          seenRowHashes.add(hash);
        }
      });

      // 3. Fix incorrect data types analysis
      const typeMismatchRows = new Set<number>();
      const typeMismatchCols = new Set<string>();
      columns.forEach((col) => {
        if (col.type === 'number') {
          rows.forEach((row, rIdx) => {
            const val = row[col.name];
            if (!isNullOrEmpty(val) && typeof val !== 'number') {
              if (parseNumber(val) !== null) {
                typeMismatchRows.add(rIdx);
                typeMismatchCols.add(col.name);
              }
            }
          });
        } else if (col.type === 'boolean') {
          rows.forEach((row, rIdx) => {
            const val = row[col.name];
            if (!isNullOrEmpty(val) && typeof val !== 'boolean') {
              if (parseBoolean(val) !== null) {
                typeMismatchRows.add(rIdx);
                typeMismatchCols.add(col.name);
              }
            }
          });
        }
      });

      // 4. Standardize text values analysis
      const textIssuesRows = new Set<number>();
      const textIssuesCols = new Set<string>();
      columns.forEach((col) => {
        if (col.type === 'string' || !col.type) {
          rows.forEach((row, rIdx) => {
            const val = row[col.name];
            if (typeof val === 'string' && val.length > 0) {
              const trimmed = val.trim();
              const hasMultipleSpaces = /\s{2,}/.test(val);
              const hasNonPrintable = /[\x00-\x1F\x7F]/.test(val);
              if (val !== trimmed || hasMultipleSpaces || hasNonPrintable) {
                textIssuesRows.add(rIdx);
                textIssuesCols.add(col.name);
              }
            }
          });
        }
      });

      // 5. Correct date formats analysis
      const dateIssuesRows = new Set<number>();
      const dateIssuesCols = new Set<string>();
      columns.forEach((col) => {
        if (col.type === 'date' || col.name.toLowerCase().includes('date')) {
          rows.forEach((row, rIdx) => {
            const val = row[col.name];
            if (!isNullOrEmpty(val)) {
              const strVal = String(val).trim();
              const standardized = standardizeDate(strVal);
              if (standardized && standardized !== strVal) {
                dateIssuesRows.add(rIdx);
                dateIssuesCols.add(col.name);
              }
            }
          });
        }
      });

      // 6. Outlier detection via IQR
      const outlierRows = new Set<number>();
      const outlierCols = new Set<string>();
      columns.forEach((col) => {
        if (col.type === 'number') {
          const vals: number[] = [];
          rows.forEach((r) => {
            const n = parseNumber(r[col.name]);
            if (n !== null) vals.push(n);
          });
          if (vals.length >= 8) {
            const bounds = calculateIQR(vals);
            if (bounds.iqr > 0) {
              rows.forEach((r, rIdx) => {
                const n = parseNumber(r[col.name]);
                if (n !== null && (n < bounds.lower || n > bounds.upper)) {
                  outlierRows.add(rIdx);
                  outlierCols.add(col.name);
                }
              });
            }
          }
        }
      });

      const allAffected = new Set<number>([
        ...missingAffectedRows,
        ...duplicateRowIndices,
        ...typeMismatchRows,
        ...textIssuesRows,
        ...dateIssuesRows,
        ...outlierRows,
      ]);

      const analysis = {
        missing_values: {
          affected_rows: missingAffectedRows.size,
          details: `${missingAffectedRows.size} row(s) containing null, NaN, or blank values`,
          columns_affected: Array.from(missingCols),
        },
        remove_duplicates: {
          affected_rows: duplicateRowIndices.size,
          details: `${duplicateRowIndices.size} exact duplicate row(s) across all columns`,
          columns_affected: columns.map((c) => c.name),
        },
        fix_types: {
          affected_rows: typeMismatchRows.size,
          details: `${typeMismatchRows.size} row(s) with type coercion issues (strings needing conversion to number/bool)`,
          columns_affected: Array.from(typeMismatchCols),
        },
        standardize_text: {
          affected_rows: textIssuesRows.size,
          details: `${textIssuesRows.size} row(s) with trailing whitespace, double spaces, or control chars`,
          columns_affected: Array.from(textIssuesCols),
        },
        correct_dates: {
          affected_rows: dateIssuesRows.size,
          details: `${dateIssuesRows.size} row(s) with non-standard date formats (can convert to YYYY-MM-DD)`,
          columns_affected: Array.from(dateIssuesCols),
        },
        detect_outliers: {
          affected_rows: outlierRows.size,
          details: `${outlierRows.size} statistical outlier row(s) detected via 1.5×IQR boundary`,
          columns_affected: Array.from(outlierCols),
        },
      };

      return new Response(
        JSON.stringify({
          success: true,
          total_rows: totalRows,
          total_affected_rows: allAffected.size,
          analysis,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
      );
    }

    // ─── ACTION: CLEAN ───────────────────────────────────────────────
    if (action === 'clean') {
      let currentRows = [...rows];
      const summary: string[] = [];
      const previewSamples: Array<{ row_index: number; before: RowData; after: RowData; changes: string[] }> = [];

      // Calculate IQR bounds in advance if outlier operation is selected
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

      // Calculate column medians for missing number imputation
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

      // 1. Remove duplicate records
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

      // 2. Filter Rows if any filter_rows custom rule is active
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

      // 3. Iterate remaining rows and apply standard cell-level operations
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

        // Fix incorrect data types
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

        // Standardize text values
        if (operations.includes('standardize_text')) {
          columns.forEach((col) => {
            const val = row[col.name];
            if (typeof val === 'string' && val.length > 0) {
              const clean = val.trim().replace(/\s{2,}/g, ' ').replace(/[\x00-\x1F\x7F]/g, '');
              if (clean !== val) {
                row[col.name] = clean;
                textStandardized++;
                rowChanges.push(`${col.name}: standardized text`);
              }
            }
          });
        }

        // Correct date formats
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

        // Handle missing values
        if (operations.includes('missing_values')) {
          columns.forEach((col) => {
            const val = row[col.name];
            if (isNullOrEmpty(val)) {
              if (col.type === 'number') {
                const med = medians.get(col.name);
                if (med !== undefined) {
                  row[col.name] = med;
                  missingFixed++;
                  rowChanges.push(`${col.name}: imputed missing with median (${med})`);
                } else {
                  row[col.name] = 0;
                  missingFixed++;
                  rowChanges.push(`${col.name}: imputed missing with 0`);
                }
              } else if (col.type === 'boolean') {
                row[col.name] = false;
                missingFixed++;
                rowChanges.push(`${col.name}: filled missing with false`);
              } else {
                row[col.name] = 'N/A';
                missingFixed++;
                rowChanges.push(`${col.name}: filled empty text with "N/A"`);
              }
            }
          });
        }

        // Detect and cap outliers
        if (operations.includes('detect_outliers')) {
          columns.forEach((col) => {
            if (col.type === 'number') {
              const bounds = numBounds.get(col.name);
              if (bounds) {
                const n = parseNumber(row[col.name]);
                if (n !== null) {
                  if (n < bounds.lower) {
                    row[col.name] = bounds.lower;
                    outliersHandled++;
                    rowChanges.push(`${col.name}: capped low outlier ${n} to ${bounds.lower.toFixed(2)}`);
                  } else if (n > bounds.upper) {
                    row[col.name] = bounds.upper;
                    outliersHandled++;
                    rowChanges.push(`${col.name}: capped high outlier ${n} to ${bounds.upper.toFixed(2)}`);
                  }
                }
              }
            }
          });
        }

        // 4. Apply Custom Prompt-Based Rules (if any active)
        if (customRules && customRules.length > 0) {
          customRules.forEach((rule) => {
            const targetCols = rule.targetColumns || [];

            if (rule.type === 'impute_value') {
              const fillVal = rule.parameters?.value ?? 'Not Specified';
              targetCols.forEach((col) => {
                if (isNullOrEmpty(row[col])) {
                  row[col] = fillVal;
                  customRulesApplied++;
                  rowChanges.push(`${col}: custom imputed with "${fillVal}"`);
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
                    rowChanges.push(`${col}: standardized phone to digits`);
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
                  rowChanges.push(`${col}: clipped negative ${n} to ${minVal}`);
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

        if (rowChanges.length > 0 && previewSamples.length < 50) {
          previewSamples.push({
            row_index: rIdx,
            before: origRow,
            after: { ...row },
            changes: rowChanges,
          });
        }

        cleanedRows.push(row);
      });

      if (missingFixed > 0) summary.push(`Imputed/filled ${missingFixed} missing value(s)`);
      if (typesFixed > 0) summary.push(`Coerced ${typesFixed} data type mismatch(es)`);
      if (textStandardized > 0) summary.push(`Standardized whitespace/characters in ${textStandardized} text cell(s)`);
      if (datesCorrected > 0) summary.push(`Standardized ${datesCorrected} date format(s) to YYYY-MM-DD`);
      if (outliersHandled > 0) summary.push(`Capped ${outliersHandled} statistical outlier(s) using 1.5×IQR`);
      if (customRulesApplied > 0) summary.push(`Applied custom rules to ${customRulesApplied} cell(s)`);

      return new Response(
        JSON.stringify({
          success: true,
          cleaned_rows: cleanedRows,
          summary,
          stats: {
            rows_processed: rows.length,
            rows_output: cleanedRows.length,
            missing_fixed: missingFixed,
            types_fixed: typesFixed,
            text_standardized: textStandardized,
            dates_corrected: datesCorrected,
            outliers_handled: outliersHandled,
            custom_rules_applied: customRulesApplied,
          },
          preview_samples: previewSamples,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
      );
    }

    return new Response(
      JSON.stringify({ success: false, error: `Unknown action: ${action}` }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
    );
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error('[SmartClean Error]:', errorMsg);
    return new Response(
      JSON.stringify({ success: false, error: errorMsg }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    );
  }
});
