# Office Editing Brief

Hi — this brief is for a Claude.ai session that will tweak this tool to fit a specific architectural firm.

## What this tool is

A standalone, frontend-only Gantt scheduler extracted from the ConTRL+ project. It runs in the browser with no backend. Schedules are saved as `.json` files. The CPM engine, baselines, and PDF export all work client-side.

## Original design context

For full context on what was built and why, read:
`docs/plans/2026-05-01-standalone-gantt-design.md` (in the original ConTRL+ project, not in this zip)

## Things to tweak today

### 1. Rebrand
File: `source/src/theme/tokens.js` — top of file, `BRAND` block:
- `firmName`: replace with the actual firm name
- `appTitle`: app bar title (e.g. "Schedule" or "PracticeLA Schedule")
- `primaryColor`: firm primary color (hex)
- `logoPath`: optional — drop a logo file in `source/public/` and reference it like `'/logo.png'`

### 2. Default phase template
File: `source/src/data/templates.js` — `defaultPhases` array.
Currently 8 phases (Pre-Design through Closeout) with default durations in weeks. Adjust names or weeks if the firm has a different standard structure.

### 3. Milestone library
File: `source/src/data/templates.js` — `milestoneLibrary` array.
Add or rename milestones to match firm-standard deliverables.

### 4. PDF letterhead
File: `source/src/utils/pdfExport.js`
Currently the PDF header uses `BRAND.firmName`. To add a logo image to the header, look for the header-drawing block (around the `pdf.text(brandName, ...)` call) and add an image draw before it using jsPDF's `addImage`. Source the logo from `source/public/`.

### 5. Field labels
Search `source/src/components/gantt/` for any tooltips, column headers, or modal titles that still feel construction-flavored ("Trade", "Crew", etc.). Most should already be gone. Anything found can be relabeled directly.

## Workflow

```
cd source
npm install        # first time only
npm run dev        # iterate live at localhost:5173
npm run build      # rebuild ../dist/ when done
```

The user can then re-zip the whole `standalone-gantt/` directory or just hand the `dist/` folder around.

## What NOT to do

- Don't add a backend. The whole point is no install.
- Don't add multi-project / project-list features. One file = one schedule.
- Don't add user accounts or auth.
- Don't re-introduce construction-specific concepts (RFIs, Submittals, Companies, Cost Codes, Trades) — they were intentionally stripped.
