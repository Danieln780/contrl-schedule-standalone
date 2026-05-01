# ConTRL+ Schedule — Standalone Gantt for Architects

Frontend-only Gantt scheduler tailored for architectural firms. No server, no install.

## What's in this package

- `dist/` — pre-built static bundle. Open `dist/index.html` in any modern browser.
- `source/` — full Vite + React 18 source. Edit and rebuild here.
- `examples/sample-residence.json` — worked example: 8 phases, milestones, dependencies, baseline.
- `BRIEF.md` — read this if you're going to edit/rebrand the tool.

## How to run the prebuilt version

Double-click `dist/index.html` (or open it from your browser's File > Open menu). Works from `file://`, no server needed.

## How to use

- **New**: start a fresh schedule with the default architectural phase template (Pre-Design through Closeout).
- **Open**: load a `.json` schedule file.
- **Save**: download the current schedule as a `.json` file (filename uses your project name).
- **Save As**: rename and download.
- **Export PDF**: capture the current view as a multi-page PDF.
- **Add Phase / Add Milestone**: from the toolbar.
- **Add Task**: right-click a phase, or use the inline "Add Subtask" row at the bottom of the table.
- **Dependencies**: click "Manage Predecessors" in a bar's edit popover.
- **Critical Path**: toggle the Critical Path button or use the view selector.
- **Baselines**: snapshot the current schedule, lock it, then compare against the live plan.

## How to edit and rebuild

```
cd source
npm install
npm run dev      # live development server at http://localhost:5173
npm run build    # produces ../dist/
```

## File format

A schedule file is a JSON document with this shape:
- `meta` — project info (name, client, etc.)
- `items[]` — phases, tasks, milestones (`type` field)
- `dependencies[]` — predecessor links (FS/SS/FF/SF + lag)
- `baselines[]` — locked snapshots
- `settings` — UI preferences

Backups are auto-saved to localStorage on every change. If the browser closes unexpectedly, you'll be prompted to restore on next open.

## Tech notes

- Vite + React 18, no router, no API client.
- CPM (forward/backward pass, float, critical path) computed in browser via `src/lib/cpm.js`.
- PDF export via html2canvas + jspdf.
- Dark theme (rebrand-ready in `source/src/theme/tokens.js`).
