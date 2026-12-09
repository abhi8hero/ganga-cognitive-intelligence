# ADCP — Automation for Data Cleaning Process v1.0.0

An enterprise-grade, autonomous data quality & cleaning platform built with React, TypeScript, Tailwind CSS, Supabase, and AI Natural Language Processing.An IDE-grade data cleaning and intelligence web application. ADCP merges a cinematic electric-tech-blue UI with a fully client-side data engine: upload tabular files, auto-detect schema and anomalies, fix issues with one-click batch cleaning or Excel-style inline edits, and export production-ready datasets.

![React](https://img.shields.io/badge/React-18.x-61dafb.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178c6.svg)
![TailwindCSS](https://img.shields.io/badge/TailwindCSS-3.x-38bdf8.svg)
![Supabase](https://img.shields.io/badge/Supabase-Database%20%2B%20Edge%20Functions-3ecf8e.svg)

---

## Web Services
        
🌐 **[Visit on Browser](https://ganga-cognitive-intelligence-v1.vercel.app/)**              
▶️ **[Watch a Video](https://drive.google.com/file/d/1KmsiF-tAXSCEXvvjUSqtimXz0H8Q8oxm/view)**


---

## 🚀 Key Highlights & New Capabilities

- **Landing Page Multi-Dataset Ingestion**: Upload, preview, and switch between up to 4 dataset files simultaneously with drag-and-drop support, metadata badges, and an intuitive `+ Add Another Dataset` flow.
- **Database Persistence on Refresh**: Never lose your datasets or cleaning progress on page refresh. The workspace automatically retrieves stored datasets, active selections, versions, and audit logs from Supabase.
- **AI Natural Language Smart Clean**: Enter subjective, colloquial cleaning instructions (e.g., *"Capitalize names, normalize phone numbers, and drop rows with empty emails"*). The system uses Gemini 2.5 Flash and a multi-intent semantic NLP engine with column synonym mapping to generate precision rules.
- **Interactive Spreadsheet Grid**: High-performance virtualized spreadsheet with cell editing, visual error badges, outlier indicators, and real-time validation.
- **Robust Client Fallback**: Designed with zero single points of failure — if offline or disconnected from backend functions, the platform automatically switches to an in-browser Web Worker cleaning engine.
- **Multi-Format Export**: Export cleaned data to CSV, Excel (.xlsx), JSON, and download formatted audit reports.

---

## 📖 Local Setup & Database Guide

For complete, detailed instructions on running ADCP locally, configuring environment variables, running database SQL migrations, and deploying Edge Functions, please read:

👉 **[HOW_TO_RUN_LOCALLY.md](./HOW_TO_RUN_LOCALLY.md)**

---

## 🛠 Available Scripts

- `npm run dev` - Starts local Vite dev server with Hot Module Replacement
- `npm run build` - Type-checks and creates production build in `/dist`
- `npm run preview` - Previews the production build locally
- `npm run lint` - Runs ESLint code quality checks

---

## 📁 Project Structure

```
├── index.html                  # Vite entry HTML
├── vite.config.ts              # Vite config (@ → ./src alias, SVGR)
├── tailwind.config.js          # Theme tokens (electric blue HSL palette)
├── src/
│   ├── App.tsx                 # Router + providers (Theme, Workspace)
│   ├── routes.tsx              # Route definitions (/, /workspace)
│   ├── index.css               # Design tokens, glass/glow utilities, grid styles
│   ├── pages/
│   │   ├── LandingPage.tsx     # Hero + embedded upload + rhombus process flow + team
│   │   └── NotFound.tsx        # 404 fallback
│   ├── components/
│   │   ├── TornadoLogo.tsx     # Spiral funnel brand mark
│   │   ├── HUDBackground.tsx   # Animated cyberpunk HUD canvas
│   │   ├── common/             # IntersectObserver, RouteGuard
│   │   ├── ui/                 # shadcn/ui primitives
│   │   └── workspace/          # IDE components
│   │       ├── WorkspacePage.tsx    # Viewport-locked IDE layout
│   │       ├── TopNav.tsx           # Brand, undo/redo, export
│   │       ├── LeftSidebar.tsx      # Dataset tools + cleaning modes
│   │       ├── RightSidebar.tsx     # Transformation history + AI suite (Coming Soon)
│   │       ├── SpreadsheetGrid.tsx  # Virtualized editable grid
│   │       ├── BottomDock.tsx       # Resizable Errors/Logs drawer (75% max)
│   │       ├── ErrorPanel.tsx       # Grouped error inspector
│   │       ├── LogPanel.tsx         # Execution log table
│   │       └── BottomStatusBar.tsx  # Live dataset status
│   ├── contexts/
│   │   ├── WorkspaceContext.tsx     # Dataset state, undo/redo, selections
│   │   └── ThemeContext.tsx         # Light/dark theme
│   ├── lib/
│   │   ├── fileParser.ts       # CSV/XLSX/JSON/TXT parsing + type inference
│   │   ├── errorDetector.ts    # 10-type anomaly detection
│   │   ├── cleaningEngine.ts   # Basic/Smart cleaning + column normalization
│   │   └── exportEngine.ts     # CSV/XLSX/JSON export
│   ├── types/index.ts          # Shared TypeScript models
│   └── services/               # API service layer
├── docs/
│   ├── PRD.md                  # Product requirements document
│   └── DESIGN.md               # Visual design system
└── public/                     # Static assets (favicon, images)
```

## Usage

1. **Upload** — On the landing page, drop a file into the upload zone (or click to browse). A preview card shows file size, row/column counts, and detected column types.
2. **Open in Workspace** — Click the button on the preview card to enter the IDE.
3. **Inspect issues** — The bottom Errors dock groups detected anomalies by type; click an entry's arrow to jump to the offending cell.
4. **Clean** — Pick a mode in the left sidebar (Basic or Smart) and click *Run Cleaning*, or edit cells directly in the grid.
5. **Resize the dock** — Drag the dock's top handle to expand it up to 75% of the workspace height, or use the S/M/XL presets.
6. **Export** — Use *Export* in the top bar to download the cleaned dataset as CSV, XLSX, or JSON.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Enter` / double-click | Edit selected cell |
| `Esc` | Cancel cell edit |
| `Tab` | Commit and move right |
| `Ctrl/Cmd + Z` | Undo |
| `Ctrl/Cmd + Shift + Z` | Redo |

---

## 👨‍💻 Designed By
**Abhishek Ugare**

- Email: abhishekugare1289@gmail.com
- LinkedIn: https://www.linkedin.com/in/abhishek-ugare-a289s85k
- Portfolio: https://abhi8hero.github.io/portfolio-abhishek_ugare/

Ganga Cognitive Intelligence · ADCP Platform 

If you encounter any questions, refer to the code in `docs/` or open `HOW_TO_RUN_LOCALLY.md` for reference.
