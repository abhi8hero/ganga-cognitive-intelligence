# How to Run Autonomous Data Cleaning Platform (ADCP) Locally

A complete, step-by-step guide to installing, configuring, running, and setting up the database for the **Autonomous Data Cleaning Platform (ADCP)** on your local machine.

---

## Table of Contents
1. [Prerequisites](#1-prerequisites)
2. [Project Architecture Overview](#2-project-architecture-overview)
3. [Quick Start (Frontend Only)](#3-quick-start-frontend-only)
4. [Database Setup (Supabase)](#4-database-setup-supabase)
   - [Option A: Supabase Cloud (Recommended)](#option-a-supabase-cloud-recommended)
   - [Option B: Local Supabase CLI](#option-b-local-supabase-cli)
   - [Database Schema & Tables](#database-schema--tables)
5. [Supabase Edge Function Deployment (`smart-clean`)](#5-supabase-edge-function-deployment-smart-clean)
6. [Environment Variables Reference](#6-environment-variables-reference)
7. [Available Scripts](#7-available-scripts)
8. [Key Platform Features & How to Test](#8-key-platform-features--how-to-test)
9. [Troubleshooting & FAQ](#9-troubleshooting--faq)
10. [Data Modeling Module](#10-data-modeling-module)

---

## 1. Prerequisites

Before starting, ensure you have the following installed on your machine:

- **Node.js**: v18.0.0 or higher (v20+ recommended)
  - Verify with: `node -v`
- **npm** (v9+) or **pnpm** (v8+) or **yarn**:
  - Verify with: `npm -v` or `pnpm -v`
- **Git** (optional, for version control)
- **Supabase Account** (free tier at [supabase.com](https://supabase.com)) OR **Supabase CLI** (for local development)

---

## 2. Project Architecture Overview

ADCP is built with a modern, high-performance tech stack:
- **Frontend**: React 18 + TypeScript + Vite + Tailwind CSS + shadcn/ui
- **Icons & UI Primitives**: Lucide React, Radix UI, Sonner (toasts)
- **Data Engines**:
  - **In-Browser Engine**: PapaParse (CSV), SheetJS/XLSX (Excel), Canvas-based virtual spreadsheet, client-side IQR outlier detection & regex transforms.
  - **Backend & Database**: Supabase PostgreSQL with Row Level Security (RLS).
  - **Serverless Edge Function**: Deno / Supabase Edge Function (`smart-clean`) with Gemini 2.5 Flash LLM semantic comprehension + fallback deterministic NLP engine.
  - **Automatic Failover**: If the Edge Function or backend is unreachable, ADCP automatically falls back to its in-browser TypeScript cleaning engine with zero downtime.

---

## 3. Quick Start (Frontend Only)

### Step 1: Unzip or Clone the Project
Extract the zip file to your preferred folder:
```bash
unzip ADCP-Autonomous-Data-Cleaning-Platform.zip -d adcp-project
cd adcp-project
```

### Step 2: Install Dependencies
```bash
npm install
# or with pnpm:
# pnpm install
```

### Step 3: Configure Environment Variables
The `.env` file is already included in the root directory configured for your project!
You can also inspect `.env.example` as a template:
```bash
# If .env does not exist or you want to start fresh:
cp .env.example .env
```
The `.env` file contains your Supabase credentials:
```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-public-key
VITE_APP_ID=your-project-id
```
*(See Section 4 below if you don't have a Supabase project yet).*

### Step 4: Run the Development Server
```bash
npm run dev
```
Open your browser and navigate to:
```
http://localhost:5173
```

---

## 4. Database Setup (Supabase)

ADCP uses Supabase PostgreSQL to persist datasets, versions, schema profiles, and cleaning logs so data survives browser refreshes.

### Option A: Supabase Cloud (Recommended, Free & Fast)

1. **Create a Supabase Project**:
   - Go to [https://supabase.com](https://supabase.com) and log in.
   - Click **New project**, choose an organization, give it a name (e.g., `adcp-db`), set a database password, and choose your preferred region.
   - Wait 1–2 minutes for the database to provision.

2. **Retrieve API Credentials**:
   - In your Supabase dashboard, navigate to **Project Settings** (gear icon) → **API**.
   - Copy **Project URL** → Paste into `.env` as `VITE_SUPABASE_URL`.
   - Copy **anon public Key** → Paste into `.env` as `VITE_SUPABASE_ANON_KEY`.

3. **Run the Database Migration Script**:
   - In your Supabase dashboard, navigate to the **SQL Editor** in the left sidebar.
   - Click **New query**.
   - Open the file `supabase/migrations/00001_create_adcp_database_tables.sql` in this project.
   - Copy the entire SQL content and paste it into the Supabase SQL Editor.
   - Click **Run** (or `Ctrl+Enter` / `Cmd+Enter`).
   - You should see `Success. No rows returned`.

### Option B: Local Supabase CLI

If you prefer running Supabase entirely locally via Docker:

1. **Install Supabase CLI**:
   ```bash
   npm install -g supabase
   # or on macOS: brew install supabase/tap/supabase
   ```
2. **Initialize & Start Supabase**:
   ```bash
   cd adcp-project
   supabase init
   supabase start
   ```
3. **Apply the Migration**:
   ```bash
   supabase db reset
   # or run the migration directly:
   supabase migration up
   ```
4. **Update `.env`**:
   The CLI output will display your local API URL (typically `http://127.0.0.1:54321`) and anon key. Put these into your `.env` file.

---

### Database Schema & Tables

The SQL migration creates 3 core tables:

1. **`datasets`**:
   - Stores metadata, row/col counts, schema JSON, file format, and `raw_data` JSONB so the workspace can rehydrate on browser refresh.
   - Columns: `id`, `name`, `original_filename`, `file_format`, `row_count`, `column_count`, `schema_info`, `status`, `raw_data`, `cleaned_data`, `is_cleaned`, `version`, `created_at`, `updated_at`.

2. **`dataset_snapshots`**:
   - Stores historical versions (raw baseline, intermediate states, and cleaned snapshots) for full auditability and undo/revert capabilities.
   - Columns: `id`, `dataset_id`, `version_label`, `description`, `row_count`, `schema_info`, `snapshot_rows`, `created_at`.

3. **`cleaning_logs`**:
   - Records every transformation, rule applied, affected row count, and operation details.
   - Columns: `id`, `dataset_id`, `action_type`, `description`, `affected_rows`, `operations`, `status`, `created_at`.

4. **Security & Policies (RLS)**:
   - Row Level Security (RLS) is enabled on all tables with permissive policies for both anonymous (`anon`) and authenticated users, allowing quick local exploration without mandatory login friction.

5. **`data_models`** (Data Modeling module):
   - Stores each saved data model as a single JSONB document so table positions, relationships, key classifications and settings round-trip exactly.
   - Columns: `id` (text), `name`, `description`, `model_data` (jsonb), `version`, `created_at`, `updated_at`.

6. **`data_model_versions`** (Data Modeling module):
   - Stores restorable snapshots of a model for version history.
   - Columns: `id` (text), `model_id`, `version`, `label`, `snapshot` (jsonb), `created_at`.

   Both modeling tables are created by `supabase/migrations/00002_create_data_modeling_tables.sql` and ship with RLS enabled plus permissive `anon` / `authenticated` policies.

---

## 5. Supabase Edge Function Deployment (`smart-clean`)

The `smart-clean` Edge Function performs AI-powered natural language prompt understanding, dataset diagnostics, and batch cleaning operations.

### Deploying the Edge Function (Supabase Cloud)

1. **Log in to Supabase CLI**:
   ```bash
   supabase login
   ```
2. **Link to your Supabase Project**:
   ```bash
   supabase link --project-ref your-project-ref
   ```
   *(Find your project ref in your Supabase project dashboard URL: `https://supabase.com/dashboard/project/<project-ref>`)*

3. **Deploy the Function**:
   ```bash
   supabase functions deploy smart-clean --no-verify-jwt
   ```

4. **Set AI Gateway / LLM Secret**:
   To enable AI Natural Language comprehension via Gemini 2.5 Flash:
   ```bash
   supabase secrets set INTEGRATIONS_API_KEY=your-api-key
   ```
   *Note: Even without `INTEGRATIONS_API_KEY`, the Edge Function includes a comprehensive built-in semantic NLP parsing engine with column synonym mapping and clause splitting.*

### Running the Edge Function Locally (Optional)
```bash
supabase functions serve smart-clean --no-verify-jwt
```

---

## 6. Environment Variables Reference

Create a `.env` file in the root folder with the following variables:

| Variable Name | Description | Example Value |
|---|---|---|
| `VITE_SUPABASE_URL` | Your Supabase project URL | `https://xyzcompany.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Public anon key for database & function calls | `eyJhbGciOi...` |
| `VITE_APP_ID` | Optional application identifier | `adcp-local` |

---

## 7. Available Scripts

In the project directory, you can run:

```bash
# Start local Vite development server with Hot Module Replacement (HMR)
npm run dev

# Run TypeScript type-checking without emitting files
npx tsc --noEmit

# Lint code for style and syntax consistency
npm run lint

# Build the production bundle into the /dist directory
npm run build

# Preview the production build locally
npm run preview
```

---

## 8. Key Platform Features & How to Test

### 1. Create Dataset & Excel / Power BI-Style Manual Data Entry (New)
- **Create Dataset on Landing Page**: On the landing page hero section, click the **"Create Dataset"** button (next to "Upload Dataset") to instantly generate a blank, editable tabular sheet (with default columns A-E and editable rows) and launch the workspace.
- **In-Cell Editing**: Double-click any cell or press `Enter` to edit. You can also directly type on any selected cell to immediately start editing, just like Microsoft Excel.
- **Keyboard Navigation**:
  - `Enter`: Commits current edit and moves down to the next row (`rowIndex + 1`).
  - `Tab`: Commits current edit and moves right to the next column (`colIndex + 1`), wrapping to the next row when at the end.
  - `Shift+Tab`: Commits and moves left.
  - `Arrow Keys (Up, Down, Left, Right)`: Navigate between cells fluidly.
  - `Delete` or `Backspace`: Clears the active cell value with full Undo support.
- **Excel-Style `+` and `-` Table Controls**:
  - **Add Row**: Click the `+ Row` button in the grid toolbar, the `+` hover icon on any row number, or the `+ Add Row` strip at the bottom of the table.
  - **Delete Row**: Hover over any row number and click the `-` icon, or right-click to choose "Delete Row".
  - **Add Column**: Click the `+ Col` button in the toolbar, or click the `+ Col` header cell at the rightmost edge of the table.
  - **Delete Column**: Click the column header menu or right-click context menu and choose "Delete Column".
- **Right-Click Context Menu (Matching Image 2)**:
  - Right-click any cell or row to access: `Cut (Ctrl+X)`, `Copy (Ctrl+C)`, `Paste (Ctrl+V)`, `Insert Row Above`, `Insert Row Below`, `Delete Row(s)`, `Insert Column Right`, `Auto-fit Column Width`, `Rename Column`, `Delete Column(s)`, `Sort A to Z`, and `Sort Z to A`.
- **Clipboard TSV Copy & Paste**:
  - Copy data from Excel or Google Sheets, select any cell in ADCP, and press `Ctrl+V`. ADCP parses tab-separated values (TSV) and auto-expands rows and columns if the pasted range exceeds the current table bounds!
- **Unified Pipeline Architecture**:
  - Manually created datasets share the exact same cleaning architecture, DAX formula bar (`fx`), Smart Clean natural-language engine, error detection, profiling, export, and Supabase snapshot persistence as uploaded files.

### 2. Unsaved State & Snapshot Management (How it works & How to use)
- **What is Unsaved State?**: When you modify cells, execute DAX formulas, or run cleaning transformations, updates happen instantaneously in high-speed browser memory (RAM) and are cached locally. This gives you fluid 60 FPS performance without waiting for database network roundtrips on every keystroke, and powers full multi-level **Undo (`Ctrl+Z`)** and **Redo (`Ctrl+Y`)**.
- **How to Save Snapshot**: Click the **"Save Snapshot"** button in the top navigation bar. This commits your current dataset, schema, and logs as an immutable version snapshot (e.g. `v2`, `v3`) in Supabase PostgreSQL, and flips the badge to `"Saved"`.
- **How to Discard**: Click **"Discard"** to safely roll your dataset back to the latest saved database baseline with a confirmation modal.
- **Interactive Guide**: Click the **"Unsaved"** or **"Saved"** indicator in the top navigation at any time to open the visual guide modal explaining working memory vs. database persistence.

### 2. High-Performance Load Management (100,000+ Rows)
- **Virtual DOM Windowing**: Renders only the visible ~50 rows in the DOM at any given moment, ensuring fluid 60 FPS scrolling and responsive cell editing even on datasets exceeding 100,000 rows.
- **Optimized Data Profiling & Hashing**: Computes column schemas, cardinalities, and duplicate hashes using fast string signatures and sampling, eliminating main thread freezing.
- **Non-blocking Error Detection**: Caps detailed UI error objects while profiling all rows, keeping React rendering instant and memory usage light.

### 3. Power BI / Excel-Style DAX Formula Bar (`fx`)
- Located immediately above the spreadsheet grid:
  - **Reference Box**: Shows the active cell (e.g., `B4`) or active column, with an option to create a **+ New Calculated Column**.
  - **`fx` Function Library**: Click the `fx` button to browse categorized functions (Text, Logical, Math, Date, Cleaning) with built-in templates.
  - **Supported Functions**:
    - **Text**: `TRIM([col])`, `UPPER([col])`, `LOWER([col])`, `PROPER([col])`, `CONCAT([col1], " ", [col2])`, `SUBSTITUTE([col], "old", "new")`, `REPLACE([col], "old", "new")`, `CLEAN([col])`
    - **Logical**: `IF([col] > 100, "High", "Low")`, `COALESCE([col], "Default")`, `SWITCH([col], "US", "USA", "Other")`
    - **Math**: `ROUND([col], 2)`, `ABS([col])`, `CLIP([col], min, max)`, `CEILING([col])`, `FLOOR([col])`
    - **Date**: `STANDARDIZE_DATE([col])`, `YEAR([col])`, `MONTH([col])`
  - **Live Preview & Syntax Helper**: Displays real-time evaluation preview and parameter hints while typing.
  - **Execution**: Press `Enter` or click the checkmark button to evaluate across all rows in milliseconds with complete undo support.

### 4. Landing Page Multi-Dataset Ingestion
- Open `http://localhost:5173`.
- Drag and drop up to **4 dataset files** (CSV, XLSX, JSON, TXT) at once, or use the file picker.
- Click **"+ Add Dataset (n/4)"** to append more files.
- Click any card in the uploaded dataset list to switch the schema profile and table preview.
- Click **"Open Workspace with Datasets"** to load all files into the workspace simultaneously.

### 5. Persistent Database Refresh Rehydration
- Inside the workspace, make edits or switch between datasets.
- Press **Browser Refresh (`F5` or `Cmd+R`)**.
- Notice the system displays a loading indicator (*"Retrieving workspace from database..."*), fetches the datasets from Supabase, restores your active dataset, re-runs error diagnostics, and loads your past cleaning logs automatically!

### 6. AI Natural Language Smart Cleaning
- In the workspace header, click **"AI Smart Clean"**.
- Try entering compound instructions from your perspective, for example:
  - *"Capitalize all customer names, standardize phone numbers, and drop rows with empty emails"*
  - *"Clip negative prices to zero and format dates to YYYY-MM-DD"*
  - *"Replace 'None' with 'Not Specified' in the status column"*
- The engine automatically maps column synonyms (e.g. `mobile` -> `phone`, `revenue` -> `amount`), generates executable rules, calculates affected row counts, and lets you toggle rules before executing.

### 7. Multi-Format Export
- Click **"Export"** in the top navigation.
- Export your cleaned dataset as **CSV**, **Excel (XLSX)**, or **JSON**.
- Download an automated **Audit Report** summarizing all operations applied and rows affected.

---

## 9. Troubleshooting & FAQ

### Q1: The page says "No dataset loaded" after refresh.
**Solution**: Ensure your Supabase database table `datasets` has been created using `supabase/migrations/00001_create_adcp_database_tables.sql`. When a dataset is saved, ADCP writes its `raw_data` to Supabase. You can also click the **"Check Saved in Database"** button to force a lookup.

### Q2: Network error / CORS issue when calling Supabase Edge Function.
**Solution**: Verify that `supabase/functions/_shared/cors.ts` is deployed and that you deployed `smart-clean` with `--no-verify-jwt`. If running on localhost without the Edge Function deployed, ADCP automatically switches to client fallback mode without breaking your workflow.

### Q3: Large Excel or CSV files take time to parse.
**Solution**: ADCP uses optimized web workers and chunking. For datasets larger than 20,000 rows, parsing might take 2–3 seconds. A progress indicator will display while parsing.

### Q4: How do I change the color scheme or theme?
**Solution**: ADCP features built-in dark/light mode toggle located in the top navigation bar. Theme preferences persist in your browser's `localStorage`.

---

## 10. Data Modeling Module

ADCP ships a Power BI–style **Model View** for visually connecting datasets, discovering relationships automatically and generating star schemas.

### Opening the module
- From the workspace top bar, click **Model** (next to *Visualize*).
- Or navigate directly to `/modeling`.
- Or use the **Data Modeling** link on the landing page.

### Workspace layout
| Region | Contents |
| --- | --- |
| **Top toolbar** | Auto Detect, Generate Model, Add Table, Auto Arrange, Validate, Undo/Redo, Save, Export, model manager |
| **Left sidebar** | Datasets (searchable, expandable column lists with PK/FK/unique badges), Suggestions, AI Assistant |
| **Center canvas** | Draggable table cards, relationship connectors with cardinality labels, zoom/pan, minimap, fit-to-screen |
| **Right panel** | Selected table / column / relationship properties, confidence, validation results |

### Core workflows
1. **Add tables** — drag a dataset from the left sidebar onto the canvas, or use **Add Table** in the toolbar. Each dataset is profiled on add (up to 6,000 sampled rows, chunked so the UI stays responsive).
2. **Auto Detect** — compares column names, data types and *actual value domains* across every table, then produces ranked relationship suggestions with confidence scores, match percentages and explanations.
3. **Review suggestions** — accept, reject or review each candidate. Enable auto-creation in model settings to accept everything above a configurable confidence threshold; nothing is created silently.
4. **Manual relationships** — drag the connector dot on a column onto another column, or open the relationship dialog to pick tables, columns, cardinality and cross-filter direction. Relationships are validated before saving.
5. **Validate Model** — flags duplicate/null/missing primary keys, orphan records, broken references, type mismatches, duplicate and circular relationships, ambiguous paths, many-to-many risks and isolated tables, each with severity, explanation and recommended fix.
6. **Generate Model** — builds a star schema (fact table, dimensions, keys, bridge tables) and re-lays out the canvas.
7. **Save / reopen** — models persist to `data_models`; version snapshots persist to `data_model_versions` and can be restored from the model manager.
8. **Export** — JSON model definition, SQL schema with constraints, CSV relationship report, or the diagram as SVG / PNG.

### Canvas controls
- **Pan**: drag empty canvas space, or scroll.
- **Zoom**: `Ctrl`/`Cmd` + scroll, or the `+` / `−` buttons.
- **Fit to screen**: the expand icon in the bottom-left control cluster.
- **Move a table**: drag its header.
- **Connect columns**: drag the dot on the right edge of a column onto a column in another table.
- **Inspect**: click a table, column or connector to populate the right panel.

### Notes
- Relationship detection runs in chunked async loops so 100k+ row datasets do not block the main thread.
- Validation is deterministic; the AI assistant only produces recommendations and never mutates the model on its own.
- Existing datasets, cleaning tools and dashboards are untouched by this module.

---

**Happy Data Cleaning!** If you encounter any questions, refer to the code in `src/` or open `HOW_TO_RUN_LOCALLY.md` for reference.
