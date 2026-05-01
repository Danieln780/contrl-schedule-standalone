// =============================================================
// ganttStyles.js — All style objects for the Gantt chart module
// =============================================================
// Uses T.* design tokens from the global theme for consistency.
// Gantt-specific colors are defined locally to keep the module
// portable.
// =============================================================

import { T } from '../../theme/tokens';

// ── Gantt-Specific Colors ────────────────────────────────────
// These extend the brand palette for Gantt-specific elements.
// Defined here (not in tokens.js) to keep the module self-contained.
export const GANTT_COLORS = {
  phaseBar:        T.accentPrimary,       // brand orange — phase bars
  phaseBarHover:   T.accentPrimaryHover,
  subtaskBar:      '#4A5BA0',             // navy — subtask bars
  milestoneShape:  T.forest,              // dark — milestone diamonds
  progressFill:    T.success,             // green progress overlay
  todayLine:       T.error,               // red vertical line
  depArrow:        T.neutral,             // grey arrows
  depArrowHover:   T.accentPrimary,       // orange on hover
  headerBg:        T.bgSurface,           // time header background
  weekendBg:       'rgba(255,255,255,0.02)',  // subtle weekend shading on dark
  rowHoverBg:      'rgba(255,89,0,0.06)',    // orange at 6%
  selectedRowBg:   'rgba(255,89,0,0.12)',    // orange at 12%
  gridLine:        T.borderSubtle,        // horizontal grid lines
  linkModeHighlight: T.lime,              // highlight during dependency creation
  criticalBar:       '#E74C3C',           // red — critical path bars
  criticalOutline:   '#C0392B',           // dark red outline
};

// ── Style Objects ────────────────────────────────────────────

export const gs = {
  // ── Toolbar ────────────────────────────────────────────────
  toolbar: {
    display: 'flex', gap: 8, marginBottom: 8,
    alignItems: 'center', flexWrap: 'wrap',
  },
  toolbarGroup: {
    display: 'flex', gap: 4, alignItems: 'center',
  },
  toolbarSeparator: {
    width: 1, height: 24, background: T.border, margin: '0 8px',
  },
  zoomBtn: {
    padding: '5px 12px', border: `1px solid ${T.border}`, borderRadius: 5,
    background: T.bgCard, cursor: 'pointer', fontSize: 12, fontWeight: 600,
    color: T.textSecondary, fontFamily: 'inherit', transition: 'all 0.15s',
  },
  zoomBtnActive: {
    background: T.accentPrimary, color: T.white,
    border: `1px solid ${T.accentPrimary}`,
  },
  addBtn: {
    background: T.accentPrimary, color: T.white, border: 'none',
    padding: '6px 14px', borderRadius: 6, cursor: 'pointer',
    fontSize: 12, fontWeight: 700, fontFamily: 'inherit',
    transition: 'background 0.15s',
  },
  addBtnSecondary: {
    background: T.accentGhostBg, color: T.accentGhostText,
    border: `1px solid ${T.accentGhostBorder}`,
    padding: '6px 14px', borderRadius: 6, cursor: 'pointer',
    fontSize: 12, fontWeight: 600, fontFamily: 'inherit',
  },
  scheduleBtn: {
    background: T.forest, color: T.white, border: 'none',
    padding: '6px 14px', borderRadius: 6, cursor: 'pointer',
    fontSize: 12, fontWeight: 700, fontFamily: 'inherit',
  },

  // ── Chart Container ────────────────────────────────────────
  chartWrapper: {
    border: `1px solid ${T.border}`, borderRadius: 8,
    overflow: 'hidden', background: T.bgCard,
    flex: 1,
    minHeight: 150,
    display: 'flex',
    flexDirection: 'column',
  },
  chartScroller: {
    display: 'flex', overflow: 'auto', position: 'relative',
    flex: 1,
    minHeight: 100,
  },

  // ── Left Panel (task tree) ─────────────────────────────────
  leftPanel: {
    width: 280, minWidth: 280, flexShrink: 0,
    borderRight: `1px solid ${T.border}`, background: T.bgCard,
    position: 'sticky', left: 0, zIndex: 2,
  },
  leftHeader: {
    height: 50, display: 'flex', alignItems: 'center',
    padding: '0 12px', fontWeight: 700, fontSize: 12,
    color: T.textSecondary, borderBottom: `1px solid ${T.border}`,
    background: GANTT_COLORS.headerBg,
  },
  leftRow: {
    height: 36, display: 'flex', alignItems: 'center',
    padding: '0 8px', borderBottom: `1px solid ${T.borderSubtle}`,
    cursor: 'pointer', transition: 'background 0.1s',
    fontSize: 13, color: T.textPrimary,
  },
  leftRowHover: {
    background: GANTT_COLORS.rowHoverBg,
  },
  leftRowSelected: {
    background: GANTT_COLORS.selectedRowBg,
  },
  expandBtn: {
    width: 20, height: 20, border: 'none', background: 'none',
    cursor: 'pointer', fontSize: 10, color: T.textMuted,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
  itemName: {
    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
    flex: 1,
  },
  phaseLabel: { fontWeight: 700 },
  subtaskLabel: { fontWeight: 400, color: T.textSecondary },
  milestoneLabel: { fontWeight: 600, fontStyle: 'italic' },

  // ── Right Panel (SVG timeline) ─────────────────────────────
  rightPanel: {
    flex: 1, position: 'relative',
  },

  // ── Table View (below chart) ───────────────────────────────
  tableWrapper: {
    border: `1px solid ${T.border}`, borderRadius: 8,
    overflow: 'auto', background: T.bgCard,
    flex: 1,
    minHeight: 150,
    height: 0,
  },
  table: {
    width: '100%', borderCollapse: 'collapse', fontSize: 13,
  },
  th: {
    background: T.bgSurface, padding: '10px 12px',
    textAlign: 'left', fontWeight: 700, fontSize: 12,
    color: T.textSecondary, borderBottom: `2px solid ${T.border}`,
    whiteSpace: 'nowrap', position: 'sticky', top: 0, zIndex: 1,
  },
  td: {
    padding: '8px 12px', borderBottom: `1px solid ${T.borderSubtle}`,
    verticalAlign: 'middle',
  },
  tdType: {
    fontSize: 11, fontWeight: 700, textTransform: 'uppercase',
    letterSpacing: '0.04em',
  },

  // ── Type Badge Colors ──────────────────────────────────────
  typeBadge: (type) => {
    const colors = {
      phase:     { bg: 'rgba(255,89,0,0.15)', text: T.accentPrimary },
      subtask:   { bg: T.bgSurface, text: T.textSecondary },
      milestone: { bg: 'rgba(26,29,32,0.6)', text: T.success },
    };
    const c = colors[type] || colors.subtask;
    return {
      display: 'inline-block', padding: '2px 8px', borderRadius: 4,
      fontSize: 11, fontWeight: 700, textTransform: 'uppercase',
      background: c.bg, color: c.text, letterSpacing: '0.04em',
    };
  },

  // ── Progress Bar (in table) ────────────────────────────────
  progressBar: {
    width: 60, height: 6, background: T.borderSubtle, borderRadius: 3,
    overflow: 'hidden', display: 'inline-block', verticalAlign: 'middle',
  },
  progressFill: (pct) => ({
    height: '100%', borderRadius: 3, width: `${pct}%`,
    background: pct >= 100 ? T.success : T.accentPrimary,
  }),

  // ── Inline Edit Row ────────────────────────────────────────
  editInput: {
    padding: '5px 8px', border: `1px solid ${T.border}`, borderRadius: 4,
    fontSize: 13, fontFamily: 'inherit', width: '100%',
    background: T.bgInput,
  },
  editSelect: {
    padding: '5px 8px', border: `1px solid ${T.border}`, borderRadius: 4,
    fontSize: 13, fontFamily: 'inherit', background: T.bgInput,
  },

  // ── Action Buttons ─────────────────────────────────────────
  iconBtn: {
    background: 'none', border: 'none', cursor: 'pointer',
    padding: '4px 6px', borderRadius: 4, fontSize: 13,
    color: T.textMuted, transition: 'all 0.15s',
  },
  deleteBtn: {
    background: T.errorBg, border: `1px solid ${T.overdueBorder}`,
    color: T.errorText, padding: '4px 10px', borderRadius: 4,
    cursor: 'pointer', fontSize: 12, fontWeight: 600, fontFamily: 'inherit',
  },
  saveBtn: {
    background: T.accentPrimary, color: T.white, border: 'none',
    padding: '5px 14px', borderRadius: 5, cursor: 'pointer',
    fontSize: 12, fontWeight: 700, fontFamily: 'inherit',
  },
  cancelBtn: {
    background: T.accentGhostBg, border: `1px solid ${T.accentGhostBorder}`,
    color: T.accentGhostText, padding: '5px 14px', borderRadius: 5,
    cursor: 'pointer', fontSize: 12, fontWeight: 600, fontFamily: 'inherit',
  },

  // ── Empty State ────────────────────────────────────────────
  empty: {
    textAlign: 'center', padding: '48px 24px', color: T.textMuted,
    fontSize: 14,
  },
  emptyTitle: {
    fontSize: 16, fontWeight: 600, color: T.textSecondary, marginBottom: 8,
  },

  // ── Modal ──────────────────────────────────────────────────
  modalOverlay: {
    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
    background: 'rgba(0,0,0,0.35)', display: 'flex',
    alignItems: 'center', justifyContent: 'center', zIndex: 1000,
  },
  modal: {
    background: T.bgCard, borderRadius: 10, padding: 24,
    width: 420, maxWidth: '90vw', maxHeight: '80vh', overflow: 'auto',
    boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
  },
  modalTitle: {
    fontSize: 16, fontWeight: 700, color: T.textPrimary, marginBottom: 16,
  },
  formGroup: {
    marginBottom: 14,
  },
  formLabel: {
    display: 'block', fontSize: 12, fontWeight: 600,
    color: T.textSecondary, marginBottom: 4,
  },
  formInput: {
    width: '100%', padding: '8px 10px', border: `1px solid ${T.border}`,
    borderRadius: 6, fontSize: 13, fontFamily: 'inherit',
    background: T.bgInput, boxSizing: 'border-box',
  },
  formSelect: {
    width: '100%', padding: '8px 10px', border: `1px solid ${T.border}`,
    borderRadius: 6, fontSize: 13, fontFamily: 'inherit',
    background: T.bgInput, boxSizing: 'border-box',
  },
  formRow: {
    display: 'flex', gap: 12, marginBottom: 14,
  },
  formActions: {
    display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 20,
  },
};
