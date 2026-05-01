// =============================================================
// PredecessorModal.jsx — Full dependency management (both directions)
// =============================================================
// Opened from the bar edit popover or table action menu.
// Top: Predecessors grid (editable type/lag/remove)
// Middle: Successors grid (editable type/lag/remove)
// Bottom: Add dependencies with direction toggle + search
// Cross-highlighting between all sections
// =============================================================

import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import ReactDOM from 'react-dom';
import { T } from '../../theme/tokens';
import { gs } from './ganttStyles';
import { formatDate, wouldCreateCycle, GANTT_STATUSES, STATUS_BADGE_COLORS } from './ganttUtils';

// Dependency type labels
const DEP_TYPES = [
  { value: 'FS', label: 'Finish → Start', short: 'FS' },
  { value: 'SS', label: 'Start → Start',  short: 'SS' },
  { value: 'FF', label: 'Finish → Finish', short: 'FF' },
  { value: 'SF', label: 'Start → Finish',  short: 'SF' },
];

// ── Shared style constants ──
const ghostIconBtnStyle = {
  background: 'none', border: 'none', cursor: 'pointer',
  fontSize: 18, color: T.textMuted, padding: '4px 8px',
  borderRadius: 4, lineHeight: 1,
};

const emptyStateStyle = {
  padding: 20, textAlign: 'center', color: T.textMuted, fontSize: 12,
};

const badgeStyle = {
  display: 'inline-block', padding: '1px 6px', borderRadius: 3,
  fontSize: 10, fontWeight: 600,
};

export default function PredecessorModal({
  item,              // The task we're editing dependencies for
  allItems,          // All gantt items (flat)
  dependencies,      // All dependencies
  onClose,           // Close the modal
  createDep,         // (data) => void/Promise
  deleteDep,         // (id) => void/Promise
}) {
  // ── State ──────────────────────────────────────────────────
  const [search, setSearch] = useState('');
  const [selectedPredIds, setSelectedPredIds] = useState(new Set());
  const [selectedSuccIds, setSelectedSuccIds] = useState(new Set());
  const [highlightedItemId, setHighlightedItemId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [addDirection, setAddDirection] = useState('predecessor'); // 'predecessor' | 'successor'
  const searchRef = useRef(null);

  // ── Current predecessors (deps where this item is the successor) ──
  const currentPredDeps = useMemo(() => {
    return dependencies.filter(d => d.toItemId === item.id);
  }, [dependencies, item.id]);

  // ── Current successor deps (deps where this item is the predecessor) ──
  const currentSuccDeps = useMemo(() => {
    return dependencies.filter(d => d.fromItemId === item.id);
  }, [dependencies, item.id]);

  // IDs of items already linked (either direction)
  const linkedItemIds = useMemo(() => {
    const ids = new Set();
    currentPredDeps.forEach(d => ids.add(d.fromItemId));
    currentSuccDeps.forEach(d => ids.add(d.toItemId));
    return ids;
  }, [currentPredDeps, currentSuccDeps]);

  // Item IDs highlighted from top section selections
  const topHighlightedItemIds = useMemo(() => {
    const ids = new Set();
    for (const dep of currentPredDeps) {
      if (selectedPredIds.has(dep.id)) ids.add(dep.fromItemId);
    }
    for (const dep of currentSuccDeps) {
      if (selectedSuccIds.has(dep.id)) ids.add(dep.toItemId);
    }
    return ids;
  }, [currentPredDeps, currentSuccDeps, selectedPredIds, selectedSuccIds]);

  // ── Build grouped list for bottom section ──────────────────
  const groupedItems = useMemo(() => {
    const term = search.toLowerCase().trim();
    const phases = allItems.filter(i => i.type === 'phase');
    const phaseMap = {};
    for (const phase of phases) {
      phaseMap[phase.id] = { phase, children: [] };
    }

    for (const task of allItems) {
      if (task.id === item.id) continue;
      if (task.parentId === item.id) continue;
      if (item.parentId && task.id === item.parentId) continue;

      if (task.parentId && phaseMap[task.parentId]) {
        phaseMap[task.parentId].children.push(task);
      }
    }

    const result = [];
    for (const phase of phases) {
      if (phase.id === item.id) continue;
      const group = phaseMap[phase.id];
      const phaseMatches = !term || phase.name.toLowerCase().includes(term);
      const matchingChildren = group.children.filter(c =>
        !term || c.name.toLowerCase().includes(term)
          || (c.wbsCode && c.wbsCode.toLowerCase().includes(term))
      );

      if (phaseMatches || matchingChildren.length > 0) {
        result.push({
          phase,
          children: phaseMatches ? group.children : matchingChildren,
        });
      }
    }

    const orphans = allItems.filter(i =>
      i.id !== item.id && !i.parentId && i.type !== 'phase'
      && (!term || i.name.toLowerCase().includes(term))
    );
    if (orphans.length > 0) {
      result.push({ phase: { id: '__orphan', name: 'Ungrouped' }, children: orphans });
    }

    return result;
  }, [allItems, item, search]);

  // ── Generic dep handlers (work for both pred and succ) ─────

  const toggleSelect = useCallback((depId, section) => {
    const setter = section === 'pred' ? setSelectedPredIds : setSelectedSuccIds;
    setter(prev => {
      const next = new Set(prev);
      if (next.has(depId)) next.delete(depId);
      else next.add(depId);
      return next;
    });
  }, []);

  const selectAll = useCallback((section) => {
    if (section === 'pred') {
      setSelectedPredIds(new Set(currentPredDeps.map(d => d.id)));
    } else {
      setSelectedSuccIds(new Set(currentSuccDeps.map(d => d.id)));
    }
  }, [currentPredDeps, currentSuccDeps]);

  const clearSelection = useCallback((section) => {
    if (section === 'pred') setSelectedPredIds(new Set());
    else setSelectedSuccIds(new Set());
  }, []);

  const removeDeps = useCallback(async (ids, section) => {
    if (ids.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      for (const depId of ids) {
        await deleteDep(depId);
      }
      const setter = section === 'pred' ? setSelectedPredIds : setSelectedSuccIds;
      setter(prev => {
        const next = new Set(prev);
        ids.forEach(id => next.delete(id));
        return next;
      });
    } catch (err) {
      setError('Remove failed: ' + (err.message || String(err)));
    }
    setSaving(false);
  }, [deleteDep]);

  const updateDep = useCallback(async (dep, overrides) => {
    setSaving(true);
    setError(null);
    try {
      await deleteDep(dep.id);
      await createDep({
        fromItemId: dep.fromItemId,
        toItemId: dep.toItemId,
        type: dep.type || 'FS',
        lagDays: dep.lagDays || 0,
        ...overrides,
      });
    } catch (err) {
      setError('Update failed: ' + (err.message || String(err)));
    }
    setSaving(false);
  }, [deleteDep, createDep]);

  // ── Add from bottom list ───────────────────────────────────
  const addDependency = useCallback(async (targetItemId) => {
    if (linkedItemIds.has(targetItemId)) return;

    // Determine from/to based on direction
    const fromId = addDirection === 'predecessor' ? targetItemId : item.id;
    const toId   = addDirection === 'predecessor' ? item.id : targetItemId;

    // Circular dependency check
    if (wouldCreateCycle(dependencies, fromId, toId)) {
      setError('Cannot add — would create a circular dependency!');
      setTimeout(() => setError(null), 4000);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await createDep({ fromItemId: fromId, toItemId: toId, type: 'FS', lagDays: 0 });
    } catch (err) {
      setError('Add failed: ' + (err.message || String(err)));
    }
    setSaving(false);
  }, [linkedItemIds, addDirection, dependencies, item.id, createDep]);

  // Close on Escape
  useEffect(() => {
    const handleKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  // Focus search on open
  useEffect(() => {
    if (searchRef.current) searchRef.current.focus();
  }, []);

  // ── Helpers ──
  const getItem = (id) => allItems.find(i => i.id === id);

  const statusBadge = (status) => {
    const colors = STATUS_BADGE_COLORS[status] || STATUS_BADGE_COLORS.in_progress;
    const label = GANTT_STATUSES.find(s => s.value === status)?.label || status;
    return (
      <span style={{ ...badgeStyle, background: colors.bg, color: colors.text }}>
        {label}
      </span>
    );
  };

  // ── Render ─────────────────────────────────────────────────
  return ReactDOM.createPortal(
    <div
      style={gs.modalOverlay}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{
        background: T.bgCard,
        borderRadius: 12,
        width: 700,
        maxWidth: '95vw',
        maxHeight: '90vh',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '0 12px 48px rgba(0,0,0,0.3)',
        overflow: 'hidden',
      }}>
        {/* ── Header ─────────────────────────────────────────── */}
        <div style={{
          padding: '16px 20px',
          borderBottom: `1px solid ${T.border}`,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, color: T.textPrimary }}>
              Manage Dependencies
            </div>
            <div style={{ fontSize: 12, color: T.textMuted, marginTop: 2 }}>
              {item.wbsCode && <span style={{ color: T.accentPrimary, fontWeight: 600, marginRight: 6 }}>{item.wbsCode}</span>}
              {item.name}
              {item.type !== 'subtask' && (
                <span style={{ marginLeft: 6, ...gs.typeBadge(item.type), padding: '1px 5px', fontSize: 9 }}>
                  {item.type}
                </span>
              )}
            </div>
          </div>
          <button
            onClick={onClose}
            style={ghostIconBtnStyle}
            title="Close (Esc)"
          >
            ✕
          </button>
        </div>

        {/* ── Error banner ───────────────────────────────────── */}
        {error && (
          <div style={{
            background: T.errorBg, color: T.errorText,
            padding: '8px 20px', fontSize: 12, fontWeight: 600,
            borderBottom: `1px solid ${T.overdueBorder}`,
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          }}>
            <span>{error}</span>
            <button
              onClick={() => setError(null)}
              style={{ background: 'none', border: 'none', color: T.errorText, cursor: 'pointer', fontWeight: 700 }}
            >✕</button>
          </div>
        )}

        {/* ── Body (scrollable) ──────────────────────────────── */}
        <div style={{ flex: 1, overflow: 'auto' }}>

          {/* ═══ PREDECESSORS ═══════════════════════════════════ */}
          <DepSection
            label="Predecessors"
            tooltip="Tasks that must happen before this one"
            deps={currentPredDeps}
            selectedIds={selectedPredIds}
            section="pred"
            getLinkedItem={(dep) => getItem(dep.fromItemId)}
            highlightedItemId={highlightedItemId}
            topHighlightedItemIds={topHighlightedItemIds}
            toggleSelect={toggleSelect}
            selectAll={selectAll}
            clearSelection={clearSelection}
            removeDeps={removeDeps}
            updateDep={updateDep}
            statusBadge={statusBadge}
            saving={saving}
          />

          {/* ═══ SUCCESSORS ════════════════════════════════════ */}
          <DepSection
            label="Successors"
            tooltip="Tasks that depend on this one"
            deps={currentSuccDeps}
            selectedIds={selectedSuccIds}
            section="succ"
            getLinkedItem={(dep) => getItem(dep.toItemId)}
            highlightedItemId={highlightedItemId}
            topHighlightedItemIds={topHighlightedItemIds}
            toggleSelect={toggleSelect}
            selectAll={selectAll}
            clearSelection={clearSelection}
            removeDeps={removeDeps}
            updateDep={updateDep}
            statusBadge={statusBadge}
            saving={saving}
          />

          {/* ── Divider ── */}
          <div style={{ height: 1, background: T.border, margin: '0 20px' }} />

          {/* ═══ BOTTOM: Add Dependencies ═════════════════════ */}
          <div style={{ padding: '12px 20px 16px' }}>
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              marginBottom: 10,
            }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: T.textSecondary }}>
                Add Dependencies
              </div>

              {/* Direction toggle */}
              <div style={{
                display: 'flex', borderRadius: 6, overflow: 'hidden',
                border: `1px solid ${T.border}`,
              }}>
                <button
                  style={{
                    ...dirBtnStyle,
                    ...(addDirection === 'predecessor' ? dirBtnActiveStyle : {}),
                  }}
                  onClick={() => setAddDirection('predecessor')}
                  title="Add selected task as a predecessor (it finishes before this task starts)"
                >
                  ← Predecessor
                </button>
                <button
                  style={{
                    ...dirBtnStyle,
                    ...(addDirection === 'successor' ? dirBtnActiveStyle : {}),
                    borderLeft: `1px solid ${T.border}`,
                  }}
                  onClick={() => setAddDirection('successor')}
                  title="Add selected task as a successor (it starts after this task finishes)"
                >
                  Successor →
                </button>
              </div>
            </div>

            {/* Direction hint */}
            <div style={{
              fontSize: 11, color: T.textMuted, marginBottom: 8, fontStyle: 'italic',
            }}>
              {addDirection === 'predecessor'
                ? `Adding as predecessor: selected task → ${item.name}`
                : `Adding as successor: ${item.name} → selected task`
              }
            </div>

            {/* Search */}
            <input
              ref={searchRef}
              type="text"
              placeholder="Search tasks by name or WBS..."
              style={{ ...gs.formInput, marginBottom: 10 }}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />

            {/* Grouped task list */}
            <div style={{
              border: `1px solid ${T.border}`, borderRadius: 8,
              maxHeight: 280, overflow: 'auto',
            }}>
              {groupedItems.length === 0 ? (
                <div style={emptyStateStyle}>
                  {search ? `No tasks match "${search}"` : 'No available tasks'}
                </div>
              ) : (
                groupedItems.map((group) => (
                  <div key={group.phase.id}>
                    {/* Phase header */}
                    <div style={{
                      padding: '5px 10px',
                      fontSize: 11, fontWeight: 700,
                      color: T.textMuted, textTransform: 'uppercase',
                      letterSpacing: '0.03em',
                      background: T.bgSurface,
                      borderBottom: `1px solid ${T.borderSubtle}`,
                      position: 'sticky', top: 0, zIndex: 1,
                    }}>
                      {group.phase.name}
                      {group.phase.wbsCode && (
                        <span style={{ color: T.accentPrimary, marginLeft: 6, fontSize: 10 }}>
                          {group.phase.wbsCode}
                        </span>
                      )}
                    </div>

                    {/* Phase itself as an option */}
                    {group.phase.id !== '__orphan' && group.phase.id !== item.id && (
                      <TaskRow
                        task={group.phase}
                        isAlreadyLinked={linkedItemIds.has(group.phase.id)}
                        isHighlightedFromTop={topHighlightedItemIds.has(group.phase.id)}
                        highlightedItemId={highlightedItemId}
                        setHighlightedItemId={setHighlightedItemId}
                        onAdd={addDependency}
                        saving={saving}
                        indent={0}
                        addDirection={addDirection}
                      />
                    )}

                    {/* Children */}
                    {group.children.map((task) => (
                      <TaskRow
                        key={task.id}
                        task={task}
                        isAlreadyLinked={linkedItemIds.has(task.id)}
                        isHighlightedFromTop={topHighlightedItemIds.has(task.id)}
                        highlightedItemId={highlightedItemId}
                        setHighlightedItemId={setHighlightedItemId}
                        onAdd={addDependency}
                        saving={saving}
                        indent={1}
                        addDirection={addDirection}
                      />
                    ))}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* ── Footer ─────────────────────────────────────────── */}
        <div style={{
          padding: '12px 20px',
          borderTop: `1px solid ${T.border}`,
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          background: T.bgSurface,
        }}>
          <span style={{ fontSize: 11, color: T.textMuted }}>
            {currentPredDeps.length} predecessor{currentPredDeps.length !== 1 ? 's' : ''} · {currentSuccDeps.length} successor{currentSuccDeps.length !== 1 ? 's' : ''}
          </span>
          <button style={gs.cancelBtn} onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

// =============================================================
// DepSection — reusable editable grid for predecessors OR successors
// =============================================================
function DepSection({
  label, tooltip, deps, selectedIds, section,
  getLinkedItem, highlightedItemId, topHighlightedItemIds,
  toggleSelect, selectAll, clearSelection,
  removeDeps, updateDep,
  statusBadge, saving,
}) {
  const allSelected = deps.length > 0 && selectedIds.size === deps.length;

  return (
    <div style={{ padding: '14px 20px 10px' }}>
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        marginBottom: 8,
      }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: T.textSecondary }} title={tooltip}>
          {label} ({deps.length})
        </div>
        {deps.length > 0 && (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <button
              style={{ ...linkBtn, fontSize: 11 }}
              onClick={() => allSelected ? clearSelection(section) : selectAll(section)}
            >
              {allSelected ? 'Deselect All' : 'Select All'}
            </button>
            {selectedIds.size > 0 && (
              <button
                style={{
                  ...gs.deleteBtn, fontSize: 11, padding: '3px 10px',
                  opacity: saving ? 0.5 : 1,
                }}
                onClick={() => removeDeps([...selectedIds], section)}
                disabled={saving}
              >
                Remove {selectedIds.size} Selected
              </button>
            )}
          </div>
        )}
      </div>

      {deps.length === 0 ? (
        <div style={{ ...emptyStateStyle, padding: '12px 0', fontStyle: 'italic' }}>
          No {label.toLowerCase()} — add from the list below
        </div>
      ) : (
        <div style={{
          border: `1px solid ${T.border}`, borderRadius: 8, overflow: 'hidden',
        }}>
          {/* Table header */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: '28px 1fr 90px 70px 80px 36px',
            background: T.bgSurface,
            padding: '6px 10px',
            fontSize: 10, fontWeight: 700, color: T.textMuted,
            textTransform: 'uppercase', letterSpacing: '0.04em',
            borderBottom: `1px solid ${T.border}`,
          }}>
            <span></span>
            <span>{label === 'Predecessors' ? 'Predecessor' : 'Successor'}</span>
            <span>Type</span>
            <span>Lag</span>
            <span>Status</span>
            <span></span>
          </div>

          {/* Dependency rows */}
          {deps.map((dep) => {
            const linkedItem = getLinkedItem(dep);
            if (!linkedItem) return null;

            const isSelected = selectedIds.has(dep.id);
            const isHighlightedFromBottom = highlightedItemId === linkedItem.id;
            const isHighlighted = isSelected || isHighlightedFromBottom;

            return (
              <div
                key={dep.id}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '28px 1fr 90px 70px 80px 36px',
                  padding: '7px 10px',
                  alignItems: 'center',
                  borderBottom: `1px solid ${T.borderSubtle}`,
                  background: isHighlighted ? 'rgba(255, 89, 0, 0.10)' : 'transparent',
                  transition: 'background 0.15s',
                  cursor: 'pointer',
                }}
                onClick={() => toggleSelect(dep.id, section)}
              >
                {/* Checkbox */}
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => toggleSelect(dep.id, section)}
                  onClick={(e) => e.stopPropagation()}
                  style={{ accentColor: T.accentPrimary, cursor: 'pointer' }}
                />

                {/* Linked item name + WBS */}
                <div style={{ overflow: 'hidden' }}>
                  <div style={{
                    fontSize: 12, fontWeight: 500, color: T.textPrimary,
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>
                    {linkedItem.wbsCode && (
                      <span style={{ color: T.accentPrimary, fontWeight: 600, marginRight: 4, fontSize: 11 }}>
                        {linkedItem.wbsCode}
                      </span>
                    )}
                    {linkedItem.name}
                  </div>
                </div>

                {/* Dep Type dropdown */}
                <select
                  style={{
                    ...gs.editSelect, fontSize: 11, padding: '3px 4px',
                    width: 80, background: T.bgInput,
                    opacity: saving ? 0.5 : 1,
                  }}
                  value={dep.type || 'FS'}
                  onChange={(e) => {
                    e.stopPropagation();
                    updateDep(dep, { type: e.target.value });
                  }}
                  onClick={(e) => e.stopPropagation()}
                  disabled={saving}
                >
                  {DEP_TYPES.map(dt => (
                    <option key={dt.value} value={dt.value}>{dt.short} — {dt.label}</option>
                  ))}
                </select>

                {/* Lag days */}
                <input
                  type="number"
                  style={{
                    ...gs.editInput, width: 55, fontSize: 11, padding: '3px 6px',
                    textAlign: 'center',
                    opacity: saving ? 0.5 : 1,
                  }}
                  value={dep.lagDays || 0}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    e.stopPropagation();
                    const val = parseInt(e.target.value, 10);
                    if (!isNaN(val)) updateDep(dep, { lagDays: val });
                  }}
                  disabled={saving}
                  title="Lag days (negative = lead)"
                />

                {/* Status */}
                {statusBadge(linkedItem.status)}

                {/* Remove button */}
                <button
                  style={{
                    background: 'none', border: 'none', cursor: 'pointer',
                    color: '#E74C3C', fontSize: 14, padding: '2px 4px',
                    borderRadius: 4, lineHeight: 1,
                    opacity: saving ? 0.3 : 0.6,
                    transition: 'opacity 0.15s',
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    removeDeps([dep.id], section);
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.opacity = '1'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.opacity = '0.6'; }}
                  disabled={saving}
                  title="Remove dependency"
                >
                  ✕
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// =============================================================
// TaskRow — single row in the bottom "available tasks" list
// =============================================================
function TaskRow({
  task, isAlreadyLinked, isHighlightedFromTop,
  highlightedItemId, setHighlightedItemId,
  onAdd, saving, indent, addDirection,
}) {
  const isHovered = highlightedItemId === task.id;
  const statusColors = STATUS_BADGE_COLORS[task.status] || STATUS_BADGE_COLORS.in_progress;

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '1fr 80px 100px 80px',
        padding: '6px 10px',
        paddingLeft: 10 + indent * 16,
        alignItems: 'center',
        borderBottom: `1px solid ${T.borderSubtle}`,
        background: isAlreadyLinked
          ? 'rgba(81, 207, 102, 0.08)'
          : isHighlightedFromTop
            ? 'rgba(255, 89, 0, 0.10)'
            : isHovered
              ? 'rgba(255, 89, 0, 0.06)'
              : 'transparent',
        transition: 'background 0.12s',
        cursor: isAlreadyLinked ? 'default' : 'pointer',
      }}
      onMouseEnter={() => setHighlightedItemId(task.id)}
      onMouseLeave={() => setHighlightedItemId(null)}
      onClick={() => !isAlreadyLinked && onAdd(task.id)}
    >
      {/* Task name + WBS */}
      <div style={{ overflow: 'hidden' }}>
        <div style={{
          fontSize: 12, color: T.textPrimary,
          fontWeight: task.type === 'phase' ? 700 : 400,
          fontStyle: task.type === 'milestone' ? 'italic' : 'normal',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>
          {task.type === 'milestone' && '◆ '}
          {task.wbsCode && (
            <span style={{ color: T.accentPrimary, fontWeight: 600, marginRight: 4, fontSize: 11 }}>
              {task.wbsCode}
            </span>
          )}
          {task.name}
        </div>
      </div>

      {/* Dates */}
      <div style={{ fontSize: 10, color: T.textMuted }}>
        {formatDate(task.startDate)}
      </div>

      {/* Status badge */}
      <span style={{
        ...badgeStyle,
        background: statusColors.bg, color: statusColors.text,
        width: 'fit-content',
      }}>
        {GANTT_STATUSES.find(s => s.value === task.status)?.label || task.status}
      </span>

      {/* Add / Linked badge */}
      {isAlreadyLinked ? (
        <span style={{
          fontSize: 10, fontWeight: 600, color: T.success,
          display: 'flex', alignItems: 'center', gap: 2,
        }}>
          ✓ Linked
        </span>
      ) : (
        <button
          style={{
            background: T.accentPrimary, color: T.white, border: 'none',
            padding: '3px 10px', borderRadius: 4, cursor: 'pointer',
            fontSize: 10, fontWeight: 600, fontFamily: 'inherit',
            opacity: saving ? 0.4 : (isHovered ? 1 : 0),
            transition: 'opacity 0.15s',
            whiteSpace: 'nowrap',
          }}
          onClick={(e) => {
            e.stopPropagation();
            onAdd(task.id);
          }}
          disabled={saving}
        >
          {addDirection === 'predecessor' ? '+ Pred' : '+ Succ'}
        </button>
      )}
    </div>
  );
}

// ── Styles ──
const linkBtn = {
  background: 'none', border: 'none', cursor: 'pointer',
  color: T.accentPrimary, fontSize: 11, fontWeight: 600,
  fontFamily: 'inherit', padding: '2px 4px', textDecoration: 'underline',
};

const dirBtnStyle = {
  padding: '4px 12px', fontSize: 11, fontWeight: 600,
  cursor: 'pointer', border: 'none',
  background: T.bgSurface, color: T.textMuted,
  fontFamily: 'inherit', transition: 'all 0.15s',
};

const dirBtnActiveStyle = {
  background: T.accentPrimary, color: T.white,
};
