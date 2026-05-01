import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { T, BRAND } from './theme/tokens';
import { newProject } from './data/templates';
import { saveProject, openProject, restoreBackup, clearBackup } from './lib/storage';
import useGanttState from './components/gantt/useGanttState';
import GanttToolbar from './components/gantt/GanttToolbar';
import GanttChart from './components/gantt/GanttChart';
import GanttTable from './components/gantt/GanttTable';
import GanttViewSelector from './components/gantt/GanttViewSelector';
import ResizeSplitter, { SPLITTER_PX } from './components/gantt/ResizeSplitter';

const SPLIT_KEY = 'contrl-schedule-split-ratio';
const MIN_PANEL = 80;

const toInputDate = (d) => {
  if (!d) return '';
  const dt = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toISOString().slice(0, 10);
};

const serialize = (p) => {
  try { return JSON.stringify(p); } catch { return ''; }
};

export default function App() {
  // ── Boot: try restore backup ────────────────────────────────
  const [project, setProject] = useState(() => newProject({ name: 'Untitled Schedule' }));
  const [restorePrompt, setRestorePrompt] = useState(null);
  const [cleanSnapshot, setCleanSnapshot] = useState(() => serialize(project));
  const bootedRef = useRef(false);

  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    const backup = restoreBackup();
    if (backup) {
      setRestorePrompt(backup);
    }
  }, []);

  const handleRestore = () => {
    if (restorePrompt) {
      setProject(restorePrompt);
      setCleanSnapshot(serialize(restorePrompt));
    }
    setRestorePrompt(null);
  };

  const handleDiscardBackup = () => {
    clearBackup();
    setRestorePrompt(null);
  };

  // ── Dirty tracking ─────────────────────────────────────────
  const dirty = useMemo(() => serialize(project) !== cleanSnapshot, [project, cleanSnapshot]);

  useEffect(() => {
    const handler = (e) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
        return '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  // ── Gantt state ─────────────────────────────────────────────
  const gantt = useGanttState(project, setProject);

  // ── Top bar actions ─────────────────────────────────────────
  const confirmIfDirty = () => {
    if (!dirty) return true;
    return window.confirm('You have unsaved changes. Discard them?');
  };

  const handleNew = () => {
    if (!confirmIfDirty()) return;
    const p = newProject({ name: 'Untitled Schedule' });
    setProject(p);
    setCleanSnapshot(serialize(p));
    clearBackup();
  };

  const handleOpen = async () => {
    if (!confirmIfDirty()) return;
    try {
      const parsed = await openProject();
      if (!parsed) return;
      setProject(parsed);
      setCleanSnapshot(serialize(parsed));
      clearBackup();
    } catch (err) {
      alert('Open failed: ' + err.message);
    }
  };

  const handleSave = () => {
    saveProject(project);
    setCleanSnapshot(serialize(project));
  };

  const handleSaveAs = () => {
    const newName = window.prompt('Save as — project name:', project?.meta?.name || 'Schedule');
    if (!newName) return;
    const renamed = { ...project, meta: { ...(project.meta || {}), name: newName } };
    setProject(renamed);
    saveProject(renamed);
    setCleanSnapshot(serialize(renamed));
  };

  // ── Project name inline edit ────────────────────────────────
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(project?.meta?.name || '');

  const startEditName = () => {
    setNameDraft(project?.meta?.name || '');
    setEditingName(true);
  };
  const commitName = () => {
    setEditingName(false);
    const name = nameDraft.trim() || 'Untitled Schedule';
    if (name !== project?.meta?.name) {
      setProject((p) => ({ ...p, meta: { ...(p.meta || {}), name } }));
    }
  };

  // ── Project meta editor (modal) ─────────────────────────────
  const [showMetaModal, setShowMetaModal] = useState(false);
  const [metaDraft, setMetaDraft] = useState(null);
  const openMetaModal = () => {
    setMetaDraft({ ...(project?.meta || {}) });
    setShowMetaModal(true);
  };
  const saveMetaModal = () => {
    setProject((p) => ({ ...p, meta: { ...(p.meta || {}), ...metaDraft } }));
    setShowMetaModal(false);
  };

  // ── Add item modal ──────────────────────────────────────────
  const [showAdd, setShowAdd] = useState(false);
  const [addType, setAddType] = useState('phase');
  const todayStr = toInputDate(new Date());
  const nextWeekStr = toInputDate(new Date(Date.now() + 7 * 86400000));
  const [addForm, setAddForm] = useState({ name: '', startDate: todayStr, endDate: nextWeekStr });

  const handleOpenAdd = (type) => {
    setAddType(type || 'phase');
    setAddForm({
      name: '',
      startDate: todayStr,
      endDate: type === 'milestone' ? '' : nextWeekStr,
    });
    setShowAdd(true);
  };

  const handleSubmitAdd = () => {
    const name = addForm.name.trim();
    if (!name) { alert('Name is required.'); return; }
    if (!addForm.startDate) { alert('Start date is required.'); return; }
    if (addType !== 'milestone' && !addForm.endDate) { alert('End date is required.'); return; }
    gantt.addItem({
      type: addType,
      name,
      startDate: addForm.startDate,
      endDate: addType === 'milestone' ? addForm.startDate : addForm.endDate,
    });
    setShowAdd(false);
  };

  // ── Layout: chart/table split ───────────────────────────────
  const layoutRef = useRef(null);
  const ganttContentRef = useRef(null);
  const containerHRef = useRef(0);
  const [containerH, setContainerH] = useState(0);
  const [splitRatio, setSplitRatio] = useState(() => {
    const saved = parseFloat(localStorage.getItem(SPLIT_KEY));
    return Number.isFinite(saved) && saved > 0.1 && saved < 0.9 ? saved : 0.55;
  });

  useEffect(() => {
    const el = layoutRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const h = entry.contentRect.height;
      containerHRef.current = h;
      setContainerH(h);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    localStorage.setItem(SPLIT_KEY, String(splitRatio));
  }, [splitRatio]);

  const handleSplitterDrag = useCallback((deltaY) => {
    const h = containerHRef.current;
    if (h <= 0) return;
    setSplitRatio((prev) => {
      const usable = h - SPLITTER_PX;
      const chartPx = prev * usable + deltaY;
      const clamped = Math.max(MIN_PANEL, Math.min(usable - MIN_PANEL, chartPx));
      return clamped / usable;
    });
  }, []);

  const usableH = containerH - SPLITTER_PX;
  const chartHeight = Math.max(MIN_PANEL, Math.round(splitRatio * usableH));
  const tableHeight = Math.max(MIN_PANEL, usableH - chartHeight);

  // ── Lookahead view: substitute visibleItems / dateRange ─────
  const activeGantt = useMemo(() => {
    if (gantt.currentView === 'lookahead') {
      return { ...gantt, visibleItems: gantt.lookaheadItems, dateRange: gantt.lookaheadDateRange };
    }
    return gantt;
  }, [gantt]);

  // ── Ctrl+Z undo ─────────────────────────────────────────────
  const undoRef = useRef(gantt.undo);
  undoRef.current = gantt.undo;
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        e.preventDefault();
        try { undoRef.current?.(); } catch { /* noop */ }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // ── Render ──────────────────────────────────────────────────
  const projectName = project?.meta?.name || 'Untitled';
  const dirtyMark = dirty ? '• ' : '';

  return (
    <div style={S.root}>
      {/* Top bar */}
      <header style={S.topBar}>
        <div style={S.brandSlot}>
          {BRAND.logoPath && (
            <img src={BRAND.logoPath} alt="" style={{ height: 28, marginRight: 10 }} />
          )}
          <div style={S.brandTitle}>{BRAND.appTitle || BRAND.firmName}</div>
          <div style={S.brandFirm}>{BRAND.firmName}</div>
        </div>

        <div style={S.projectSlot}>
          {editingName ? (
            <input
              autoFocus
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => { if (e.key === 'Enter') commitName(); if (e.key === 'Escape') setEditingName(false); }}
              style={S.nameInput}
            />
          ) : (
            <button style={S.projectName} onClick={startEditName} title="Click to rename">
              {dirtyMark}{projectName}
            </button>
          )}
          <button style={S.metaBtn} onClick={openMetaModal} title="Project info">Info</button>
        </div>

        <div style={S.actionsSlot}>
          <button style={S.btn} onClick={handleNew}>New</button>
          <button style={S.btn} onClick={handleOpen}>Open</button>
          <button style={S.btnPrimary} onClick={handleSave}>Save</button>
          <button style={S.btn} onClick={handleSaveAs}>Save As</button>
        </div>
      </header>

      {/* Restore-backup banner */}
      {restorePrompt && (
        <div style={S.banner}>
          <span>
            Unsaved schedule found in this browser
            {restorePrompt?.meta?.name ? <> — <strong>{restorePrompt.meta.name}</strong></> : null}.
            Restore it?
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button style={S.btnPrimary} onClick={handleRestore}>Restore</button>
            <button style={S.btn} onClick={handleDiscardBackup}>Discard</button>
          </div>
        </div>
      )}

      {/* View selector */}
      <div style={S.viewSelectorRow}>
        <GanttViewSelector currentView={gantt.currentView} setCurrentView={gantt.setCurrentView} />
        <div style={{ flex: 1 }} />
        <input
          type="search"
          placeholder="Search schedule..."
          value={gantt.searchTerm}
          onChange={(e) => gantt.setSearchTerm(e.target.value)}
          style={S.searchInput}
        />
      </div>

      {/* Toolbar */}
      <GanttToolbar
        canEdit={true}
        gantt={gantt}
        onAdd={handleOpenAdd}
        ganttContentRef={ganttContentRef}
        projectName={projectName}
      />

      {/* Chart + Table split */}
      <div ref={layoutRef} style={S.layout}>
        <div ref={ganttContentRef} style={S.ganttContent}>
          <GanttChart
            canEdit={true}
            gantt={activeGantt}
            styleOverride={containerH > 0 ? { height: chartHeight, flex: 'none' } : { flex: 2 }}
          />
          <ResizeSplitter onDragDelta={handleSplitterDrag} />
          <GanttTable
            canEdit={true}
            gantt={activeGantt}
            styleOverride={containerH > 0 ? { height: tableHeight, flex: 'none' } : { flex: 3 }}
          />
        </div>
      </div>

      {/* Add Item Modal */}
      {showAdd && (
        <Modal onClose={() => setShowAdd(false)} title={addType === 'milestone' ? 'Add Milestone' : 'Add Phase'}>
          <div style={S.modalRow}>
            <label style={S.label}>Name</label>
            <input
              autoFocus
              style={S.input}
              value={addForm.name}
              onChange={(e) => setAddForm((f) => ({ ...f, name: e.target.value }))}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSubmitAdd(); }}
            />
          </div>
          <div style={S.modalRow}>
            <label style={S.label}>{addType === 'milestone' ? 'Date' : 'Start Date'}</label>
            <input
              type="date"
              style={S.input}
              value={addForm.startDate}
              onChange={(e) => setAddForm((f) => ({ ...f, startDate: e.target.value }))}
            />
          </div>
          {addType !== 'milestone' && (
            <div style={S.modalRow}>
              <label style={S.label}>End Date</label>
              <input
                type="date"
                style={S.input}
                value={addForm.endDate}
                onChange={(e) => setAddForm((f) => ({ ...f, endDate: e.target.value }))}
              />
            </div>
          )}
          <div style={S.modalActions}>
            <button style={S.btn} onClick={() => setShowAdd(false)}>Cancel</button>
            <button style={S.btnPrimary} onClick={handleSubmitAdd}>Add</button>
          </div>
        </Modal>
      )}

      {/* Project meta modal */}
      {showMetaModal && metaDraft && (
        <Modal onClose={() => setShowMetaModal(false)} title="Project Info">
          {[
            ['name', 'Project Name'],
            ['client', 'Client'],
            ['projectNumber', 'Project Number'],
            ['address', 'Address'],
            ['architect', 'Architect'],
            ['principal', 'Principal'],
          ].map(([key, label]) => (
            <div key={key} style={S.modalRow}>
              <label style={S.label}>{label}</label>
              <input
                style={S.input}
                value={metaDraft[key] || ''}
                onChange={(e) => setMetaDraft((m) => ({ ...m, [key]: e.target.value }))}
              />
            </div>
          ))}
          <div style={S.modalRow}>
            <label style={S.label}>Contract Date</label>
            <input
              type="date"
              style={S.input}
              value={metaDraft.contractDate || ''}
              onChange={(e) => setMetaDraft((m) => ({ ...m, contractDate: e.target.value || null }))}
            />
          </div>
          <div style={S.modalRow}>
            <label style={S.label}>Target Completion</label>
            <input
              type="date"
              style={S.input}
              value={metaDraft.targetCompletion || ''}
              onChange={(e) => setMetaDraft((m) => ({ ...m, targetCompletion: e.target.value || null }))}
            />
          </div>
          <div style={S.modalActions}>
            <button style={S.btn} onClick={() => setShowMetaModal(false)}>Cancel</button>
            <button style={S.btnPrimary} onClick={saveMetaModal}>Save</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ── Modal shell ─────────────────────────────────────────────
function Modal({ title, onClose, children }) {
  return (
    <div style={S.modalBackdrop} onClick={onClose}>
      <div style={S.modal} onClick={(e) => e.stopPropagation()}>
        <div style={S.modalHeader}>
          <span>{title}</span>
          <button style={S.modalClose} onClick={onClose}>x</button>
        </div>
        <div style={S.modalBody}>{children}</div>
      </div>
    </div>
  );
}

// ── Styles ──────────────────────────────────────────────────
const S = {
  root: {
    display: 'flex', flexDirection: 'column',
    height: '100vh', width: '100vw',
    background: T.bgPage, color: T.textPrimary,
    fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    overflow: 'hidden',
  },
  topBar: {
    flex: 'none',
    height: 56,
    display: 'flex', alignItems: 'center',
    padding: '0 16px',
    background: T.bgNav,
    borderBottom: `1px solid ${T.borderSubtle}`,
    gap: 18,
  },
  brandSlot: { display: 'flex', alignItems: 'baseline', gap: 10 },
  brandTitle: { fontSize: 17, fontWeight: 700, color: T.accentPrimary, letterSpacing: 0.4 },
  brandFirm: { fontSize: 12, color: T.textMuted },
  projectSlot: { display: 'flex', alignItems: 'center', gap: 8, marginLeft: 24 },
  projectName: {
    background: 'transparent', border: `1px solid transparent`,
    color: T.textPrimary, fontSize: 15, fontWeight: 600,
    padding: '4px 10px', borderRadius: 4, cursor: 'pointer',
    fontFamily: 'inherit',
  },
  nameInput: {
    background: T.bgInput, border: `1px solid ${T.borderFocus}`,
    color: T.textPrimary, fontSize: 15, fontWeight: 600,
    padding: '4px 10px', borderRadius: 4, outline: 'none',
    fontFamily: 'inherit', minWidth: 240,
  },
  metaBtn: {
    background: T.bgSurface, border: `1px solid ${T.border}`,
    color: T.textSecondary, fontSize: 11, fontWeight: 600,
    padding: '3px 10px', borderRadius: 4, cursor: 'pointer',
    fontFamily: 'inherit',
  },
  actionsSlot: { display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto' },
  btn: {
    background: T.bgSurface, border: `1px solid ${T.border}`,
    color: T.textPrimary, fontSize: 12, fontWeight: 600,
    padding: '6px 12px', borderRadius: 4, cursor: 'pointer',
    fontFamily: 'inherit',
  },
  btnPrimary: {
    background: T.accentPrimary, border: `1px solid ${T.accentPrimary}`,
    color: T.accentPrimaryText, fontSize: 12, fontWeight: 700,
    padding: '6px 14px', borderRadius: 4, cursor: 'pointer',
    fontFamily: 'inherit',
  },
  banner: {
    flex: 'none',
    padding: '8px 16px', background: T.warningBg, color: T.warningText,
    borderBottom: `1px solid ${T.borderSubtle}`,
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    fontSize: 13,
  },
  viewSelectorRow: {
    flex: 'none',
    padding: '6px 12px',
    display: 'flex', alignItems: 'center', gap: 12,
    background: T.bgPage,
    borderBottom: `1px solid ${T.borderSubtle}`,
  },
  searchInput: {
    background: T.bgInput, border: `1px solid ${T.border}`,
    color: T.textPrimary, fontSize: 12,
    padding: '5px 10px', borderRadius: 4, outline: 'none',
    width: 220, fontFamily: 'inherit',
  },
  layout: {
    flex: 1, minHeight: 0,
    display: 'flex', flexDirection: 'column',
    overflow: 'hidden',
    padding: 8,
  },
  ganttContent: {
    flex: 1, minHeight: 0,
    display: 'flex', flexDirection: 'column',
    overflow: 'hidden',
    background: T.bgCard,
    borderRadius: 6,
    border: `1px solid ${T.borderSubtle}`,
  },
  modalBackdrop: {
    position: 'fixed', inset: 0,
    background: 'rgba(0,0,0,0.55)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    zIndex: 9999,
  },
  modal: {
    background: T.bgModal, border: `1px solid ${T.border}`, borderRadius: 8,
    minWidth: 420, maxWidth: 560, maxHeight: '85vh',
    display: 'flex', flexDirection: 'column',
    boxShadow: '0 20px 50px rgba(0,0,0,0.5)',
  },
  modalHeader: {
    padding: '12px 16px',
    borderBottom: `1px solid ${T.borderSubtle}`,
    fontSize: 14, fontWeight: 700, color: T.textPrimary,
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
  },
  modalClose: {
    background: 'transparent', border: 'none',
    color: T.textMuted, fontSize: 16, cursor: 'pointer',
    fontFamily: 'inherit',
  },
  modalBody: { padding: 16, overflow: 'auto' },
  modalRow: { display: 'flex', alignItems: 'center', marginBottom: 10, gap: 12 },
  label: { width: 130, fontSize: 12, color: T.textSecondary, flex: 'none' },
  input: {
    flex: 1,
    background: T.bgInput, border: `1px solid ${T.border}`,
    color: T.textPrimary, fontSize: 13,
    padding: '6px 10px', borderRadius: 4, outline: 'none',
    fontFamily: 'inherit',
  },
  modalActions: {
    display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16,
  },
};
