// =============================================================
// tokens.js — ConTRL+ Dark Command Center Theme
// Single source of truth for all colors in the app.
// Import { T } from '../theme/tokens' and use T.bgPage etc.
//
// Brand colors:
//   asphalt  #212529  — dark primary canvas
//   surface  #343A40  — cards, panels, elevated surfaces
//   orange   #FF5900  — safety orange (primary CTA, alerts, "+" brand)
//   white    #FFFFFF  — primary text on dark
//   gray     #ADB5BD  — concrete gray (secondary text)
// =============================================================

export const BRAND = {
  // TODO (office): replace with firm details
  firmName: 'ConTRL+ Schedule',
  appTitle: 'Schedule',
  primaryColor: '#FF5900',  // Override theme primary if desired
  logoPath: null,           // e.g. '/logo.png' — placed in source/public/
};

export const T = {
  // ── Raw brand primitives ────────────────────────────────────
  sand:   '#212529',   // asphalt primary (legacy alias)
  mauve:  '#FF5900',   // safety orange (legacy alias)
  forest: '#1A1D20',   // darker-than-canvas (nav bg)
  lime:   '#FF5900',   // safety orange (legacy alias)
  navy:   '#FF5900',   // safety orange (legacy alias)
  white:  '#FFFFFF',
  black:  '#000000',

  // ── Functional additions ─────────────────────────────────────
  error:   '#FF6B6B',   // soft red on dark
  warning: '#FFB347',   // soft amber on dark
  success: '#51CF66',   // soft green on dark
  neutral: '#6C757D',   // muted gray

  // ── Page / Layout surfaces ───────────────────────────────────
  bgPage:    '#212529',  // asphalt primary — main app canvas
  bgCard:    '#343A40',  // asphalt light — cards, sidebars, modals
  bgNav:     '#1A1D20',  // darker than canvas — top nav bar
  bgModal:   '#343A40',
  bgSurface: '#2C3034',  // between primary and light — panels, table headers
  bgInput:   '#343A40',  // input fields

  // ── Text ─────────────────────────────────────────────────────
  textPrimary:   '#FFFFFF',  // tech white — headings, data values
  textSecondary: '#ADB5BD',  // concrete gray — labels, subtitles
  textMuted:     '#6C757D',  // darker gray — hints, counts, timestamps
  textNav:       '#ADB5BD',  // concrete gray on dark nav
  textNavActive: '#FFFFFF',  // white for active nav link

  // ── Accent / CTA ─────────────────────────────────────────────
  accentPrimary:      '#FF5900',  // safety orange — primary buttons, active tabs
  accentPrimaryHover: '#CC4700',  // orange hover/active
  accentPrimaryText:  '#FFFFFF',

  accentSecondary:      '#495057',  // dark gray — secondary buttons
  accentSecondaryHover: '#343A40',
  accentSecondaryText:  '#FFFFFF',

  accentGhostBg:     '#2C3034',  // dark surface — ghost/tertiary buttons
  accentGhostBorder: '#495057',
  accentGhostText:   '#ADB5BD',

  accentHighlight:     '#FF5900',  // safety orange — active highlights
  accentHighlightText: '#FFFFFF',

  // ── Borders ──────────────────────────────────────────────────
  border:       '#495057',  // dark border — cards, inputs
  borderSubtle: '#343A40',  // very subtle — dividers inside cards
  borderFocus:  '#FF5900',  // orange focus ring

  // ── Semantic states ──────────────────────────────────────────
  successBg:   '#1B3A24',
  successText: '#51CF66',
  warningBg:   '#3D2B00',
  warningText: '#FFB347',
  errorBg:     '#3D1515',
  errorText:   '#FF6B6B',

  overdueBorder: '#FF6B6B',

  // ── Project type badge colors ────────────────────────────────
  typeResidential:   '#5B8DEF',  // light blue
  typeCommercial:    '#6BCB77',  // light green
  typeInstitutional: '#B07CDC',  // light purple
  typeMixedUse:      '#D4A85A',  // light ochre
  typeEducation:     '#4FC3F7',  // light cyan

  // ── RFI status colors (bg / text pairs) ─────────────────────
  rfiOpen:       '#FFB347',
  rfiOpenBg:     '#3D2B00',
  rfiOpenText:   '#FFB347',
  rfiAnswered:   '#5B8DEF',
  rfiAnsweredBg: '#1A2340',
  rfiAnsweredText:'#8EADFF',
  rfiClosed:     '#51CF66',
  rfiClosedBg:   '#1B3A24',
  rfiClosedText: '#51CF66',

  // ── Submittal status colors ──────────────────────────────────
  subUnderReview:      '#FFB347',
  subUnderReviewBg:    '#3D2B00',
  subUnderReviewText:  '#FFB347',
  subApproved:         '#51CF66',
  subApprovedBg:       '#1B3A24',
  subApprovedText:     '#51CF66',
  subApprovedNoted:    '#5B8DEF',
  subApprovedNotedBg:  '#1A2340',
  subApprovedNotedText:'#8EADFF',
  subRevise:           '#CE93D8',
  subReviseBg:         '#2D1B2D',
  subReviseText:       '#CE93D8',
  subRejected:         '#FF6B6B',
  subRejectedBg:      '#3D1515',
  subRejectedText:     '#FF6B6B',
  subReturned:         '#6C757D',
  subReturnedBg:       '#2C3034',
  subReturnedText:     '#ADB5BD',
  subClosed:           '#6C757D',
  subClosedBg:         '#2C3034',
  subClosedText:       '#ADB5BD',

  // ── Punchlist status colors ──────────────────────────────────
  punchOpen:         '#FF6B6B',
  punchOpenBg:       '#3D1515',
  punchOpenText:     '#FF6B6B',
  punchInProgress:   '#FFB347',
  punchInProgressBg: '#3D2B00',
  punchInProgressText:'#FFB347',
  punchClosed:       '#51CF66',
  punchClosedBg:     '#1B3A24',
  punchClosedText:   '#51CF66',

  // ── Staff status badge colors ─────────────────────────────────
  staffActiveBg:    '#1B3A24',
  staffActiveText:  '#51CF66',
  staffOverheadBg:  '#3D2B00',
  staffOverheadText:'#FFB347',
  staffInactiveBg:  '#2C3034',
  staffInactiveText:'#6C757D',

  // ── Department dot colors ─────────────────────────────────────
  // Non-overhead departments (billable / project staff)
  deptDesign:        '#5B8DEF',   // blue — Design
  deptArchitectural: '#4FC3F7',   // cyan — Architectural
  deptPrincipal:     '#FFFFFF',   // white — Principal
  deptRenderingVG:   '#CE93D8',   // lavender — Rendering VG
  deptBIM:           '#8BC34A',   // lime — BIM
  // Overhead departments (non-billable support)
  deptHR:            '#FF6B6B',   // red — HR
  deptIT:            '#51CF66',   // green — IT
  deptAdmin:         '#ADB5BD',   // gray — Admin
  deptMarketing:     '#FFB347',   // amber — Marketing

  // ── Utilization bar colors (Phase 2 staffing grid) ───────────
  utilUnder:    '#5B8DEF',   // blue — available capacity
  utilUnderBg:  '#1A2340',
  utilTarget:   '#51CF66',   // green — healthy, at capacity
  utilTargetBg: '#1B3A24',
  utilOver:     '#FF5900',   // orange — over-allocated
  utilOverText: '#FFFFFF',
  utilOverBg:   '#3D2000',

  // ── Change Order status colors ──────────────────────────────
  coDraft:         '#FFB347',
  coDraftBg:       '#3D2B00',
  coDraftText:     '#FFB347',
  coSubmitted:     '#5B8DEF',
  coSubmittedBg:   '#1A2340',
  coSubmittedText: '#8EADFF',
  coApproved:      '#51CF66',
  coApprovedBg:    '#1B3A24',
  coApprovedText:  '#51CF66',
  coRejected:      '#FF6B6B',
  coRejectedBg:    '#3D1515',
  coRejectedText:  '#FF6B6B',
  coInProgress:    '#FF5900',
  coInProgressBg:  '#3D2000',
  coInProgressText:'#FF5900',
  coClosed:        '#6C757D',
  coClosedBg:      '#2C3034',
  coClosedText:    '#ADB5BD',

  // ── Daily Report status colors ────────────────────────────
  drDraft:         '#FFB347',
  drDraftBg:       '#3D2B00',
  drDraftText:     '#FFC966',
  drSubmitted:     '#3A6FA0',
  drSubmittedBg:   '#1A2F4A',
  drSubmittedText: '#7DB8F0',
  drReviewed:      '#6A4FA0',
  drReviewedBg:    '#2A1F4A',
  drReviewedText:  '#B89EF0',
  drApproved:      '#2E7D3E',
  drApprovedBg:    '#1B3A24',
  drApprovedText:  '#6BCB77',
};

// ── Lookup maps (used by RFI, Submittal, Punchlist tabs) ──────

export const RFI_STATUS_COLORS = {
  open:     { bg: T.rfiOpenBg,     text: T.rfiOpenText,     border: T.rfiOpen },
  answered: { bg: T.rfiAnsweredBg, text: T.rfiAnsweredText, border: T.rfiAnswered },
  closed:   { bg: T.rfiClosedBg,   text: T.rfiClosedText,   border: T.rfiClosed },
};

export const SUBMITTAL_STATUS_COLORS = {
  under_review:      { bg: T.subUnderReviewBg,   text: T.subUnderReviewText },
  approved:          { bg: T.subApprovedBg,       text: T.subApprovedText },
  approved_as_noted: { bg: T.subApprovedNotedBg,  text: T.subApprovedNotedText },
  revise_resubmit:   { bg: T.subReviseBg,         text: T.subReviseText },
  rejected:          { bg: T.subRejectedBg,        text: T.subRejectedText },
  returned:          { bg: T.subReturnedBg,        text: T.subReturnedText },
  closed:            { bg: T.subClosedBg,          text: T.subClosedText },
};

export const CO_STATUS_COLORS = {
  draft:       { bg: T.coDraftBg,       text: T.coDraftText,       border: T.coDraft },
  submitted:   { bg: T.coSubmittedBg,   text: T.coSubmittedText,   border: T.coSubmitted },
  approved:    { bg: T.coApprovedBg,    text: T.coApprovedText,    border: T.coApproved },
  rejected:    { bg: T.coRejectedBg,    text: T.coRejectedText,    border: T.coRejected },
  in_progress: { bg: T.coInProgressBg,  text: T.coInProgressText,  border: T.coInProgress },
  completed:   { bg: T.coApprovedBg,    text: T.coApprovedText,    border: T.coApproved },
  closed:      { bg: T.coClosedBg,      text: T.coClosedText,      border: T.coClosed },
};

export const DAILY_REPORT_STATUS_COLORS = {
  draft:     { bg: T.drDraftBg,     text: T.drDraftText,     border: T.drDraft },
  submitted: { bg: T.drSubmittedBg, text: T.drSubmittedText, border: T.drSubmitted },
  reviewed:  { bg: T.drReviewedBg,  text: T.drReviewedText,  border: T.drReviewed },
  approved:  { bg: T.drApprovedBg,  text: T.drApprovedText,  border: T.drApproved },
};

export const PUNCHLIST_STATUS_COLORS = {
  open:        { bg: T.punchOpenBg,         text: T.punchOpenText },
  in_progress: { bg: T.punchInProgressBg,   text: T.punchInProgressText },
  closed:      { bg: T.punchClosedBg,        text: T.punchClosedText },
};

export const DEPT_COLORS = {
  // ── Non-overhead (billable / project-facing) ─────────────────
  'Design':        T.deptDesign,
  'Architectural': T.deptArchitectural,
  'Principal':     T.deptPrincipal,
  'Rendering VG':  T.deptRenderingVG,
  'BIM':           T.deptBIM,
  // ── Overhead (support / non-billable) ────────────────────────
  'HR':            T.deptHR,
  'IT':            T.deptIT,
  'Admin':         T.deptAdmin,
  'Marketing':     T.deptMarketing,
};

export const PROJECT_TYPE_COLORS = {
  residential:   T.typeResidential,
  commercial:    T.typeCommercial,
  institutional: T.typeInstitutional,
  mixed_use:     T.typeMixedUse,
  education:     T.typeEducation,
};

export default T;
