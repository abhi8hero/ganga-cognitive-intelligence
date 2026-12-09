# Requirements Document

## 1. Application Overview

ADCP (Autonomous Data Cleaning Platform) is an IDE-grade data cleaning, intelligence, and interactive visualization web application built for data analysts, engineers, and business operators. The platform provides landing-page dataset ingestion and blank dataset creation with multi-file management, tabbed schema profiling, and data preview (supporting CSV, XLSX, JSON, and TXT files up to 50 MB), multi-dataset workspace management supporting up to 4 concurrent datasets, persistent state and data restoration across browser refreshes powered by Supabase, dynamic column-level quality indicators, a dedicated spreadsheet cleaning and transformation workspace with an interactive DAX/Excel-style formula bar (`fx`), Excel/Power BI-style manual data entry with cell navigation, context menus, and clipboard support, optimized asynchronous processing for large datasets (100,000+ rows), an intuitive unsaved state and snapshot management system, an automated natural-language-driven Smart Clean configuration module, and an interactive analytics dashboard page for multi-chart visual reporting.

## 2. Target Users and Core Scenarios

### 2.1 Target Users
- Data analysts and engineers inspecting, profiling, cleaning, standardizing, creating from scratch, and generating visual analytical dashboards from multiple tabular datasets, including large datasets exceeding 100,000 rows.
- Business and operations users seeking natural-language, formula-based (DAX/Excel), rule-based, manual spreadsheet-style entry, and automated deterministic remediation of dataset anomalies without writing complex code.

### 2.2 Core Scenarios
- Creating a new blank editable dataset directly from the landing page or ingesting multiple raw datasets, inspecting schema metadata, and loading up to 4 active datasets into the fixed-viewport IDE workspace.
- Manually entering, editing, and restructuring tabular data using Excel-like in-cell editing, keyboard navigation, row/column +/- controls, right-click context actions, and multi-cell clipboard paste from external spreadsheets.
- Inspecting and transforming large datasets (100k+ rows) smoothly without browser freezes via virtualized grid rendering, chunked asynchronous profiling, and progressive error detection.
- Writing and executing DAX / Excel-style formulas (`fx`) to transform existing columns or generate new calculated columns with instant syntax assistance and autocomplete.
- Managing dataset edit states with clear \"Unsaved Changes\" visual indicators, guided explanations, auto-save status, explicit \"Save to Database / Snapshot\" actions, and safe discard confirmations.
- Launching the Smart Clean modal to inspect detected anomalies, submitting natural language cleaning prompts, previewing affected rows, and applying changes via Supabase Edge Function execution or client-side fallback.
- Navigating to the interactive Dashboard page to configure and render multi-chart visual dashboards using aggregated tabular dataset attributes, and exporting cleaned datasets to CSV, XLSX, or JSON.

## 3. Page Structure and Functional Specifications

```
ADCP Platform
├── Landing Page
│   ├── Navigation Bar (Brand with CGI F1 Speed Mark Icon, Theme Switcher, Navigation Links including Dashboard/Visualize Link)
│   ├── Hero Section (Headline, Upload Dataset Trigger, Create Dataset / New Blank Sheet Trigger)
│   ├── Embedded Ingestion Section
│   │   ├── Drag-and-Drop / File Picker Zone (CSV, XLSX, JSON, TXT up to 50 MB, Multi-file support up to 4 datasets)
│   │   ├── Uploaded Datasets Management Bar (Uploaded files list with remove item action, \"Add Another Dataset\" button, \"Create Blank Dataset\" button)
│   │   ├── Tabbed Dataset Profiling & Preview Container
│   │   │   ├── Column Schema Tab (#, Column Name, Type badge, Null Count, Unique count, Sample Values badges)
│   │   │   └── Data Preview Tab (Tabular parsed data preview rows)
│   │   └── Open in Workspace Action Button
│   ├── Looped Pipeline Flow Section (Slanted Parallelogram 6-Step Cards)
│   ├── Core Importance Cards
│   └── Team Section (Exactly 5 Team Members)
├── IDE Workspace
│   ├── Top Navigation Bar
│   │   ├── Brand & Project Title
│   │   ├── Dataset Selector Tabs (Up to 4 active datasets)
│   │   ├── Save & State Controls (\"Unsaved Changes\" Badge, \"Save to Snapshot\" Button, Save Status Guide Tooltip/Modal)
│   │   ├── Smart Clean Trigger Button
│   │   ├── Undo/Redo Controls
│   │   ├── Visualize Button (Link to /dashboard)
│   │   └── Export Action Modal (CSV, XLSX, JSON)
│   ├── Dataset Manager Bar (Switch datasets, Upload New Dataset slot, Create Blank Dataset slot, Dataset Metadata / Version Tag, Auto-save Status Indicator)
│   ├── Left Sidebar (Schema Info, Column Attributes, Dataset List, Collapsible Inner Edge Rail with Chevron Toggle)
│   ├── Formula Bar Area (Excel / DAX `fx` Bar above Grid)
│   │   ├── Reference Box (Active cell/column coordinate or target column name)
│   │   ├── Formula Prefix (`fx` icon/button)
│   │   ├── Formula Input Field (Syntax highlighting, autocomplete for DAX/Excel functions)
│   │   ├── Syntax & Documentation Helper (Inline argument hints and function description)
│   │   └── Formula Action Buttons (Execute / Commit, Discard / Cancel)
│   ├── Spreadsheet Grid Area (Main Viewport, Fixed Layout with Internal Scrolling)
│   │   ├── Grid Toolbar (Search Input, Smart Clean Trigger, Manual Cleaning Action Button, Rule Transforms Action Button, Add Row/Col Quick Controls)
│   │   ├── Grid Table Structural Controls (Row and Column Header +/- Quick Action Buttons for Insert/Delete)
│   │   ├── Right-Click Context Menu (Cut, Copy, Paste, Insert Row Above/Below, Delete Row, Insert Column Left/Right, Delete Column, Sort A-Z / Z-A)
│   │   ├── Progressive Profiling Progress Bar (Non-blocking status for 100k+ rows)
│   │   ├── Dynamic Column Headers (Inferred Type Badges, Multi-Color Quality Indicators, Cardinality / Mini-Histograms, Double-Click Rename, Auto-Fit Widths)
│   │   └── High-Performance Virtualized Grid (In-Cell Editing, Arrow/Tab/Enter Navigation, Multi-Cell Selection, Clipboard TSV Copy/Paste, Row/Column Windowing)
│   ├── Smart Clean Modal (Centered Dialog Popup)
│   │   ├── Natural Language Cleaning Prompt Input (Semantic intent comprehension, Column mapping, Flexible rule generation)
│   │   ├── Issue Detection Overview (Affected records count per category)
│   │   ├── Cleaning Options Checklist (Missing Values, Duplicates, Data Types, Text Standardization, Date Formats, Outliers)
│   │   ├── Change Preview Panel (Affected record count, Before / After comparative preview table)
│   │   └── Action Controls (Cancel, Apply Smart Clean, Snapshot Creation Notification)
│   ├── Right Panel Area (Collapsible Inner Edge Rail with Chevron Toggle)
│   │   ├── Collapsed Vertical Rail (Expand Chevron, AI Monikka Icon, Screwdriver/Wrench Manual Clean Icon, Switches/Sliders Rule-based Clean Icon)
│   │   ├── Default AI Panel (Monikka with Coming Soon Badges)
│   │   └── Overlay Toolset Panel (Toggled via Grid Toolbar or Collapsed Rail Icons with Close Control)
│   │       ├── Manual Cleaning Suite (Type & Structure, Missing Data, Text & Pattern, Duplicates & Anomalies)
│   │       └── Rule-Based Transformation Module (Text, Numeric, Date/Time, Conditional Logic Builder)
│   ├── Bottom Errors and Log Panel (Resizable Docked Drawer, Error Inspector, Supabase Synced Execution Logs, Version History)
│   └── Bottom Status Bar (Active Dataset Name, Active Cell, Selection Count, Total Rows/Columns, Profiling Status, Memory / Row Processing State, Backend Sync Status)
└── Dashboard Page (/dashboard)
    ├── Top Navigation Bar (Brand Logo, Dataset Switcher Dropdown, Back to Workspace Link, Dataset Status Indicator)
    ├── Left Chart Configuration Panel
    │   ├── Chart Type Selector (Bar Chart, Line Chart, Pie Chart, Area Chart, Scatter Chart)
    │   ├── X-Axis Column Selector (Categorical / Temporal / Numerical Columns)
    │   ├── Y-Axis Column Selector (Numerical Columns)
    │   ├── Aggregation Function Selector (Sum, Count, Average)
    │   └── Add Chart to Dashboard Action Button
    └── Main Dashboard Grid Canvas Area
        ├── Canvas Header (Active Chart Count, Clear All Canvas Action)
        ├── Empty State (Guide to add charts from left configuration panel)
        └── Multi-Chart Grid Layout (Responsive Card Grid)
            └── Interactive Chart Card (Chart Title, Chart Controls, Rendered Interactive Visual, Remove Chart Action)
```

### 3.1 Landing Page

- **Header & Navigation**: Displays brand logo with CGI F1 speed mark icon, theme switcher (dark/light), anchor navigation links, and direct link to the Visualize / Dashboard page.
- **Hero Section**:
  - Highlights automated, formula-based, and manual tabular data cleaning.
  - **Primary Action Buttons**: Includes \"Upload Dataset\" (multi-file selection up to 4 files) and adjacent \"Create Dataset\" / \"New Blank Sheet\" action.
  - Clicking \"Create Dataset\" initializes a new empty tabular dataset with default columns (A, B, C, D, E) and empty editable rows, directly navigating to the IDE Workspace.
- **Embedded File Ingestion & Multi-File Management Section**:
  - Accepts CSV, XLSX, JSON, and TXT formats up to 50 MB per file.
  - Lists uploaded datasets with file metadata (name, row/column count, remove file action), \"Add Another Dataset\" button, and \"Create Blank Dataset\" button up to the 4-dataset limit.
  - Tabbed Profiling & Preview container with Column Schema Tab (index, column name, type badge, null count, unique count, sample value badges) and Data Preview Tab.
  - \"Open in Workspace\" action button to load all active datasets into the IDE.
- **Looped Pipeline Flow Section**: 6-step looped workflow with slanted rhombus cards connected by directional arrows (Top row: 1 -> 2 -> 3; transition down; Bottom row: 4 -> 5 -> 6 pointing left).
- **Core Importance & Team Sections**: Highlights core platform value propositions and presents exactly 5 team members.

### 3.2 IDE Workspace & Dataset Management

- **Top Navigation Bar & State Management**:
  - Displays brand mark, project title, dataset tabs / switcher (up to 4 loaded or manually created datasets).
  - **Unsaved Changes & State System**:
    - **Unsaved Indicator**: Visual badge dynamically indicating whether active dataset modifications (manual cell edits, row/col changes, formula runs) are in-memory (\"Unsaved Changes\") or committed to Supabase (\"All changes saved\").
    - **Save to Database / Snapshot Action**: Primary button allowing users to explicitly persist the current working state as an immutable version snapshot in Supabase.
    - **State Guide Tooltip / Info Modal**: Accessible via info icon; provides a visual guide explaining in-memory editing vs. database persistence, undo/redo behavior, local cache behavior, and snapshot restoration.
    - **Discard Changes Action**: Reverts the current session to the latest saved database snapshot, protected by a confirmation modal.
  - Includes Undo/Redo controls, \"Smart Clean\" trigger, \"Visualize\" navigation button, and Export action modal (CSV, XLSX, JSON).

- **DAX / Excel-Style Formula Bar (`fx`)**:
  - Positioned immediately above the grid and synchronized with manual grid data entry.
  - **Reference Box**: Displays active column name, selected cell coordinate (e.g., `A1`), or target new column name for calculated columns.
  - **Formula Input Field**: Interactive input area supporting standard DAX and Excel data cleaning syntax with syntax highlighting and real-time autocomplete suggestions.
  - **Supported Functions**: Built-in coverage for key cleaning and transformation functions, including `TRIM`, `UPPER`, `LOWER`, `IF`, `COALESCE`, `CONCAT`, `ROUND`, `REPLACE`, `SUBSTITUTE`, and `CALCULATE`.
  - **Syntax Helper Popover**: Displays dynamic argument syntax hints, required/optional parameters, and functional summary.
  - **Execution Control**: Commit button (`Enter` or checkmark icon) to execute the formula across all rows in the active column or generate a new calculated column; cancel button (`Esc` or cross icon) to discard formula input.

- **Spreadsheet Grid & Excel/Power BI-Style Data Entry Engine**:
  - Operates strictly within a fixed viewport with internal horizontal and vertical scrolling.
  - **In-Cell Editing & Keyboard Navigation**:
    - Double-click or direct typing on an active cell initiates in-place editing.
    - `Enter`: Commits current edit and moves selection down to the next row.
    - `Tab`: Commits current edit and moves selection right to the adjacent column.
    - `Esc`: Cancels active edit without applying changes.
    - `Arrow Keys (Up, Down, Left, Right)`: Navigates active cell selection across rows and columns.
  - **Table Structure +/- Controls**:
    - Visual `+` and `-` buttons on the outer perimeter of row and column headers.
    - Add Row / Delete Row controls for rapid row-level expansion or trimming.
    - Add Column / Delete Column controls for dynamic schema adjustments.
  - **Right-Click Context Menu**:
    - Triggered via right-click on cells, row headers, or column headers.
    - Supports: `Cut`, `Copy`, `Paste`, `Insert Row Above`, `Insert Row Below`, `Delete Row`, `Insert Column Left`, `Insert Column Right`, `Delete Column`, `Sort A-Z`, `Sort Z-A`.
  - **Clipboard Multi-Cell Copy & Paste**:
    - Supports native multi-cell selection copying.
    - Paste handler parses tab-separated values (TSV) from external spreadsheets (e.g., Microsoft Excel, Google Sheets, Power BI tables), expanding row and column structures as needed.
  - **Column Customization & Dynamic Headers**:
    - Inferred data type badges, visual multi-color quality bars (% Valid, % Empty, % Invalid), and cardinality distribution indicators.
    - **Column Renaming**: Double-click column header or select rename from header menu to edit column name inline.
    - **Auto-Fit Column Width**: Double-click column border to automatically resize width to fit longest cell content.
  - **Virtualized Performance Engine (100,000+ Rows Optimization)**:
    - Renders only visible rows and columns in the DOM for continuous 60 FPS scrolling.
    - Background chunked worker profiling for quality bars, error detection, and cardinality without blocking data entry.
  - **Grid Toolbar Header**: Search input, Smart Clean trigger, Manual Cleaning button, Rule Transforms button, and Quick Add Row/Column actions.

- **Smart Clean Dialog Modal**:
  - Centered popup triggered via top navigation or grid toolbar.
  - **Natural Language Intent Input**: Accepts natural language cleaning instructions, semantically maps intent to dataset columns, and dynamically synthesizes cleaning rules.
  - **Issue Detection Overview & Options**: Displays scanned anomaly counts and selectable cleaning categories (missing values, duplicates, types, text standardization, dates, outliers).
  - **Change Preview & Execution**: Before/After comparative preview table; executes via Supabase Edge Function (or client-side fallback) and creates a version snapshot.

- **Left Sidebar & Right Toolset Panel**:
  - **Left Sidebar**: Dataset list (up to 4 files/blank sheets), schema tree, column counts, attribute summaries, collapsible via chevron.
  - **Right Panel**: Collapsible vertical rail with icons; toggleable between default AI Monikka view (with Coming Soon badges), Manual Cleaning suite, and Rule-Based Transformation module.

- **Bottom Errors, Log & History Panel & Status Bar**:
  - Resizable docked drawer (up to 75% height) containing Error Inspector, Supabase-synced Execution Logs, and Dataset Version History snapshots.
  - Bottom Status Bar displaying active dataset name, active cell, selection count, total rows/columns, memory/profiling status, and backend sync state.

### 3.3 Dashboard Page (/dashboard)

- **Top Navigation Bar**: Brand logo, dataset selection dropdown (supports switching among active uploaded or manually created datasets), dataset status indicator, and \"Back to Workspace\" link.
- **Left Chart Configuration Panel**: Chart Type Selector (Bar, Line, Pie, Area, Scatter), X-Axis & Y-Axis field selectors, Aggregation Method selector (Sum, Count, Average), and \"Add Chart to Dashboard\" action button.
- **Main Dashboard Grid Canvas Area**: Canvas header with active chart count and \"Clear Canvas\" button, empty state guide, and multi-chart responsive grid layout with interactive visual rendering, hover tooltips, and remove chart actions.

## 4. Business Rules and Core Logic

### 4.1 Ingestion, Blank Datasets & Refresh State Persistence
- **Dataset Limit & Ingestion**: Supports up to 4 concurrent datasets, whether ingested (CSV, XLSX, JSON, TXT up to 50 MB) or created as new blank sheets.
- **Blank Dataset Initialization**: Initialized with default columns (A, B, C, D, E) typed as generic/text and populated with empty editable rows, fully compatible with all downstream formula, profiling, and cleaning modules.
- **Browser Refresh State Recovery**: Dataset records, metadata, cell edits, active selections, operation logs, version history, and dashboard configurations are persisted in Supabase. Upon browser refresh, state is rehydrated.
- **Dataset Switching**: Switching active datasets preserves independent undo/redo stacks, column filters, formula states, and individual quality profiling data.

### 4.2 Excel/Power BI-Style Grid Editing & Clipboard Logic
- **Cell Value Mutation**: In-cell edits immediately update the in-memory tabular store, update the formula bar reference, trigger real-time type re-inference, and flag \"Unsaved Changes\".
- **Clipboard Paste Parsing**: Multi-line, tab-delimited text pasted into the active cell coordinate maps starting from the top-left selected anchor cell; new rows or columns are automatically appended if pasted dimensions exceed current bounds.
- **Structural Operations**: Inserting or deleting rows/columns dynamically updates column indices, references in the formula bar, and recalculates dependent column formulas.
- **Sorting Operations**: A-Z or Z-A sort actions reorder entire row records based on selected column values while maintaining data integrity across all columns.

### 4.3 Unsaved Changes & Snapshot Management
- **Definition of Unsaved State**: Any cell edit, row/col addition or deletion, formula execution, manual cleaning action, or rule transformation sets the state to \"Unsaved Changes\".
- **Auto-Save & Snapshot Distinction**: In-memory changes are cached locally to prevent accidental data loss. Creating an immutable, restorable database version requires triggering \"Save to Database / Snapshot\" or executing a Smart Clean run.
- **Discarding Changes**: Discarding unsaved changes requires explicit user confirmation via a modal, reverting the dataset to the latest saved Supabase snapshot.

### 4.4 High-Performance Processing for Large Datasets (100,000+ Rows)
- **DOM Virtualization**: The grid maintains a fixed pool of DOM elements mapped only to the visible viewport window, maintaining 60 FPS scrolling regardless of total row count.
- **Asynchronous Chunking**: Error detection, statistical profiling, and formula evaluation for 100k+ rows execute in background worker chunks. The main UI thread remains responsive for immediate navigation and editing.

### 4.5 DAX / Excel Formula Bar (`fx`) Operations
- **Formula Execution Scope**: Formulas can operate in two modes: (1) In-place transformation of an existing column, or (2) Calculation of a new column appended to the dataset.
- **Formula Parsing & Validation**: Real-time syntax evaluation checks function names, argument counts, and type compatibility. Invalid syntax highlights the formula bar with an error callout and prevents execution.
- **Data Cleaning Functions**: Supported functions evaluate cell values per row; null or mismatched values are handled safely according to specified function rules.

### 4.6 Natural Language Smart Clean & Edge Function Rules
- **Semantic Comprehension**: Maps user prompts to exact columns and synthesizes deterministic transformation rules via Supabase Edge Function.
- **Execution Strategy**: Primary execution via Supabase Edge Function; automatic fallback to client-side engine if the Edge Function is offline or unreachable.
- **Snapshotting**: Every applied Smart Clean run automatically creates a new immutable version snapshot in Supabase.

### 4.7 Analytics Dashboard & Aggregation Logic
- **Data Source Binding**: Dashboard queries the active tabular dataset selected in the top dataset dropdown.
- **Aggregation Calculations**: Sum (arithmetic sum), Count (frequency count), Average (mean value; zero counts return 0), ignoring null/NaN values during calculation.

## 5. Exceptions and Boundary Cases

| Scenario | Condition | System Behavior |
| :--- | :--- | :--- |
| Dataset Limit Exceeded | User attempts to upload or create a 5th dataset while 4 are active | Disables creation/upload triggers and prompts user to remove an existing dataset |
| File Size Exceeds Limit | Uploaded file size > 50 MB | Rejects file, displays size notification, and retains existing dataset list |
| Empty Clipboard Paste | User executes paste action with invalid or non-tabular clipboard content | Silently ignores or displays non-intrusive notification without corrupting cell contents |
| Paste Dimensions Exceed Bounds | Pasted multi-cell data extends beyond existing rows or columns | Automatically expands table grid dimensions to accommodate pasted data |
| Unsaved Changes on Navigation / Close | User attempts to switch datasets or leave workspace with unsaved edits | Displays a prompt with options to \"Save Snapshot\", \"Discard Changes\", or \"Cancel\" |
| Formula Syntax Error | User executes an invalid DAX/Excel formula in the `fx` bar | Halts execution, highlights offending syntax in the formula input, and displays corrective helper message |
| Large Dataset Profiling Delay | Background profiling of 100k+ rows is in progress | Displays non-blocking progress in status bar while allowing immediate cell entry and scrolling |
| Formula Division by Zero / Type Error | Formula generates math error or invalid type conversion on specific rows | Sets affected cells to configured fallback (e.g., null or `#ERROR`) and logs count in bottom panel |
| Natural Language Ambiguity | Natural language prompt in Smart Clean cannot match any column | Prompts user for clarification while keeping manual and rule-based options available |
| Edge Function Unavailable | Smart clean execution fails or edge function is offline | Triggers client-side fallback engine to complete standard cleaning operations and logs fallback notice |

## 6. Acceptance Criteria

1. Click \"Create Dataset\" on the Landing Page, verify navigation to the IDE Workspace with a clean editable tabular sheet containing default columns (A-E) and editable rows.
2. Ingest up to 4 valid datasets (up to 50 MB each) or create blank datasets, verify dynamic listing, and switch between active datasets seamlessly.
3. Perform direct in-cell editing and verify keyboard navigation using Enter (move down), Tab (move right), Esc (cancel), and Arrow keys.
4. Use row and column +/- perimeter controls and right-click context menu options (Insert/Delete Row/Column, Sort A-Z/Z-A, Cut/Copy/Paste) to modify grid structure, verifying data integrity.
5. Copy multi-cell data from external spreadsheets, paste into the grid, and verify proper TSV mapping and automatic grid expansion.
6. Double-click column headers to rename columns, and double-click column borders to auto-fit widths.
7. Enter and execute valid DAX/Excel formulas (e.g., `TRIM(A)`, `UPPER(Column)`, `IF(A > 10, \"High\", \"Low\")`) in the formula bar (`fx`) across both uploaded and manually created datasets.
8. Verify the \"Unsaved Changes\" indicator appears after manual cell edits or structural changes, click \"Save to Database / Snapshot\", and verify state persistence.
9. Click \"Discard Changes\" after edits, confirm the modal, and verify the dataset reverts to the latest saved database snapshot.
10. Open the Smart Clean modal on manually created or uploaded datasets, submit natural language instructions, apply cleaning, verify Supabase snapshot generation, and navigate to `/dashboard` to render multi-chart visualizations.

## 7. Excluded Features (Out of Scope for This Release)

- Concurrent editing of more than 4 simultaneous active datasets.
- Live execution of unreleased Monikka AI models marked as Coming Soon.
- Collaborative real-time multi-user simultaneous editing.
- Direct remote SQL database live streaming connections outside Supabase persistence.
- Custom dashboard PDF or slide deck export generator.