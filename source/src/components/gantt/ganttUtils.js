// =============================================================
// ganttUtils.js — Pure utility functions for the Gantt chart
// =============================================================
// All functions are pure (no side effects, no API calls).
// Used by useGanttState.js and the rendering components.
// =============================================================

// ── Constants ────────────────────────────────────────────────
export const ROW_HEIGHT = 36;
export const LEFT_PANEL_WIDTH = 280;
export const HEADER_HEIGHT = 50; // two-tier time header
export const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Pixels per day at each zoom level
export const DAY_WIDTH = { day: 40, week: 20, month: 6 };

// Continuous zoom: min/max pixels-per-day
export const ZOOM_MIN = 2;   // zoomed way out (overview)
export const ZOOM_MAX = 60;  // zoomed way in (daily detail)

// ── Tree Building ────────────────────────────────────────────
// Takes a flat array of items and builds a nested tree
// using the parentId field. Top-level items have parentId === null.
export function buildTree(flatItems) {
  const map = {};
  const roots = [];

  // First pass: create a lookup by id, add empty children array
  for (const item of flatItems) {
    map[item.id] = { ...item, children: [] };
  }

  // Second pass: nest children under their parents
  for (const item of flatItems) {
    if (item.parentId && map[item.parentId]) {
      map[item.parentId].children.push(map[item.id]);
    } else {
      roots.push(map[item.id]);
    }
  }

  return roots;
}

// ── Flatten Tree ─────────────────────────────────────────────
// Returns a flat array of items in display order, respecting
// expand/collapse state. Each item gets an `indent` level.
export function flattenTree(tree, expandedIds) {
  const result = [];

  function walk(nodes, indent) {
    for (const node of nodes) {
      result.push({ ...node, indent });
      // Only show children if this node is expanded
      if (node.children.length > 0 && expandedIds.has(node.id)) {
        walk(node.children, indent + 1);
      }
    }
  }

  walk(tree, 0);
  return result;
}

// ── Date Range ───────────────────────────────────────────────
// Compute the min/max date range from all items.
// Adds 7-day padding on each side for visual breathing room.
export function computeDateRange(items) {
  if (items.length === 0) {
    // Default: show current month
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 2, 0);
    return { start, end };
  }

  const dates = [];
  for (const item of items) {
    if (item.startDate) dates.push(new Date(item.startDate).getTime());
    if (item.endDate) dates.push(new Date(item.endDate).getTime());
  }

  if (dates.length === 0) {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 2, 0);
    return { start, end };
  }

  const minDate = new Date(Math.min(...dates));
  const maxDate = new Date(Math.max(...dates));

  // Add 7 days padding on each side
  const start = new Date(minDate.getTime() - 7 * MS_PER_DAY);
  const end = new Date(maxDate.getTime() + 7 * MS_PER_DAY);

  return { start, end };
}

// ── Date ↔ Pixel Conversion ─────────────────────────────────

// Convert a date to an X pixel position on the SVG timeline
export function dateToX(date, rangeStart, dayWidth) {
  const d = new Date(date).getTime();
  const s = new Date(rangeStart).getTime();
  return ((d - s) / MS_PER_DAY) * dayWidth;
}

// Convert an X pixel position back to a Date
export function xToDate(x, rangeStart, dayWidth) {
  const s = new Date(rangeStart).getTime();
  const ms = (x / dayWidth) * MS_PER_DAY;
  return new Date(s + ms);
}

// ── Date Snapping ────────────────────────────────────────────
// Snap a date to the nearest meaningful boundary based on zoom
export function snapDate(date, zoom) {
  const d = new Date(date);
  if (zoom === 'day' || zoom === 'week') {
    // Snap to start of day
    d.setHours(0, 0, 0, 0);
  } else {
    // Month zoom: snap to nearest week start (Monday)
    d.setHours(0, 0, 0, 0);
    const dayOfWeek = d.getDay();
    const diff = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    d.setDate(d.getDate() + diff);
  }
  return d;
}

// ── Time Header Generation ───────────────────────────────────
// Returns two arrays: topLabels (month/year) and bottomLabels (days/weeks)
// Each label has { text, x, width } for positioning in the SVG header
export function generateTimeHeaders(rangeStart, rangeEnd, dayWidth) {
  const start = new Date(rangeStart);
  const end = new Date(rangeEnd);
  start.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);

  const topLabels = [];   // Month/year labels
  const bottomLabels = []; // Day or week labels
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // Top row: month/year blocks
  let current = new Date(start);
  while (current < end) {
    const monthStart = new Date(current);
    const nextMonth = new Date(current.getFullYear(), current.getMonth() + 1, 1);
    const monthEnd = nextMonth < end ? nextMonth : end;

    const x = dateToX(monthStart, rangeStart, dayWidth);
    const w = dateToX(monthEnd, rangeStart, dayWidth) - x;

    topLabels.push({
      text: `${months[monthStart.getMonth()]} ${monthStart.getFullYear()}`,
      x,
      width: w,
    });

    current = nextMonth;
  }

  // Bottom row: depends on dayWidth (continuous zoom support)
  if (dayWidth >= 14) {
    // Show individual days (when zoomed in enough to see them)
    current = new Date(start);
    while (current < end) {
      const x = dateToX(current, rangeStart, dayWidth);
      const isWeekend = current.getDay() === 0 || current.getDay() === 6;
      bottomLabels.push({
        text: current.getDate().toString(),
        x,
        width: dayWidth,
        isWeekend,
        date: new Date(current),
      });
      current = new Date(current.getTime() + MS_PER_DAY);
    }
  } else if (dayWidth >= 4) {
    // Show week-start dates (medium zoom)
    current = new Date(start);
    // Advance to next Monday
    while (current.getDay() !== 1) {
      current = new Date(current.getTime() + MS_PER_DAY);
    }
    while (current < end) {
      const x = dateToX(current, rangeStart, dayWidth);
      bottomLabels.push({
        text: `${current.getMonth() + 1}/${current.getDate()}`,
        x,
        width: dayWidth * 7,
        isWeekend: false,
        date: new Date(current),
      });
      current = new Date(current.getTime() + 7 * MS_PER_DAY);
    }
  } else {
    // Ultra-zoomed out: show only month start dates
    current = new Date(start.getFullYear(), start.getMonth(), 1);
    while (current < end) {
      const x = dateToX(current, rangeStart, dayWidth);
      const nextMonth = new Date(current.getFullYear(), current.getMonth() + 1, 1);
      const w = dateToX(nextMonth, rangeStart, dayWidth) - x;
      bottomLabels.push({
        text: `${current.getMonth() + 1}/1`,
        x,
        width: w,
        isWeekend: false,
        date: new Date(current),
      });
      current = nextMonth;
    }
  }

  return { topLabels, bottomLabels };
}

// ── Cycle Detection (client-side) ────────────────────────────
// Used in the UI to prevent creating circular dependencies.
export function wouldCreateCycle(dependencies, fromId, toId) {
  const adj = {};
  for (const dep of dependencies) {
    if (!adj[dep.fromItemId]) adj[dep.fromItemId] = [];
    adj[dep.fromItemId].push(dep.toItemId);
  }

  // Add the proposed edge
  if (!adj[fromId]) adj[fromId] = [];
  adj[fromId].push(toId);

  // BFS from toId — can we reach fromId?
  const visited = new Set();
  const queue = [toId];
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === fromId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    for (const s of (adj[current] || [])) {
      if (!visited.has(s)) queue.push(s);
    }
  }
  return false;
}

// ── Format Date for Display ──────────────────────────────────
export function formatDate(d) {
  if (!d) return '—';
  const date = new Date(d);
  return date.toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  });
}

// ── Format Date for <input type="date"> ──────────────────────
export function toInputDate(d) {
  if (!d) return '';
  const date = new Date(d);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// ── Status definitions ───────────────────────────────────────
// Status options for GanttItem with display labels and colors
export const GANTT_STATUSES = [
  { value: 'in_progress', label: 'In Progress' },
  { value: 'complete',    label: 'Complete' },
  { value: 'delayed',     label: 'Delayed' },
  { value: 'on_hold',     label: 'On Hold' },
  { value: 'cancelled',   label: 'Cancelled' },
];

// Bar color overrides keyed by status
// Returns { bar, barOpacity, textColor } for the SVG chart
export const STATUS_BAR_COLORS = {
  in_progress: null,                                      // use default colors
  complete:    { bar: '#7FB069', barOpacity: 0.7 },       // muted green
  delayed:     { bar: '#E74C3C', barOpacity: 0.85 },      // red
  on_hold:     { bar: '#F39C12', barOpacity: 0.75 },      // amber/yellow
  cancelled:   { bar: '#B0B0B0', barOpacity: 0.5 },       // greyed out
};

// Status badge colors for the table
export const STATUS_BADGE_COLORS = {
  in_progress: { bg: 'rgba(255,89,0,0.15)', text: '#FF5900' },
  complete:    { bg: 'rgba(81,207,102,0.15)', text: '#51CF66' },
  delayed:     { bg: 'rgba(255,107,107,0.15)', text: '#FF6B6B' },
  on_hold:     { bg: 'rgba(255,179,71,0.15)', text: '#FFB347' },
  cancelled:   { bg: 'rgba(108,117,125,0.15)', text: '#6C757D' },
};

// ── Auto-progress calculation ────────────────────────────────
// Calculate progress as percentage of time elapsed between
// startDate and endDate based on today's date.
// Returns 0–100 clamped. Only valid for non-milestone items.
export function calcAutoProgress(startDate, endDate) {
  if (!startDate || !endDate) return 0;
  const now = Date.now();
  const s = new Date(startDate).getTime();
  const e = new Date(endDate).getTime();
  const total = e - s;
  if (total <= 0) return 100; // end <= start means done
  const elapsed = now - s;
  if (elapsed <= 0) return 0;
  if (elapsed >= total) return 100;
  return Math.round((elapsed / total) * 100);
}

// ── Duration helpers ─────────────────────────────────────────
// Calculate calendar days between two dates
export function calcDuration(startDate, endDate) {
  if (!startDate || !endDate) return null;
  const s = new Date(startDate).getTime();
  const e = new Date(endDate).getTime();
  const days = Math.round((e - s) / MS_PER_DAY);
  return Math.max(days, 0);
}

// Given a start date and duration in days, calculate end date
export function addDays(startDate, days) {
  if (!startDate || days == null) return null;
  const d = new Date(startDate);
  d.setDate(d.getDate() + days);
  return d;
}

// ── Compute SVG total width ──────────────────────────────────
export function computeSvgWidth(rangeStart, rangeEnd, dayWidth) {
  const days = (new Date(rangeEnd).getTime() - new Date(rangeStart).getTime()) / MS_PER_DAY;
  return Math.ceil(days * dayWidth);
}
