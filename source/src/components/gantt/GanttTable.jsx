// =============================================================
// GanttTable.jsx — Editable table with click-to-edit cells,
// resizable columns, and drag handles for row reordering
// =============================================================
// Displayed below the Gantt chart. Click any cell to edit it
// inline. Drag the grip handle on the left to reorder rows
// within the same parent level. Drag column edges to resize.
//
// Columns: Name | Type | Status | WBS | Start | End | Duration |
//          Delay | Float | Critical | Baseline cols | Progress |
//          Dependent On | Actions
//
// IMPORTANT: EditableCell is defined OUTSIDE GanttTable as its
// own component to prevent unmount/remount loops.
// =============================================================

import React, { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import ReactDOM from 'react-dom';
import { gs, GANTT_COLORS } from './ganttStyles';
import {
  formatDate, toInputDate, calcDuration, addDays,
  GANTT_STATUSES, STATUS_BADGE_COLORS, calcAutoProgress,
} from './ganttUtils';
import { T } from '../../theme/tokens';
import PredecessorModal from './PredecessorModal';

// Quick helper to extract a user-facing error message
const errMsg = (err) => err?.message || String(err);

// =============================================================
// Default column widths (in pixels) — user can drag to resize
// =============================================================
const DEFAULT_COL_WIDTHS = {
  drag:        30,
  name:        180,
  type:        70,
  status:      100,
  wbs:         80,
  start:       105,
  end:         105,
  duration:    55,
  delay:       55,
  float:       55,
  critical:    55,
  baseStart:   105,
  baseEnd:     105,
  variance:    60,
  progress:    85,
  dependentOn: 140,
  actions:     85,
};

// Column definitions (order matters for rendering)
const COLUMNS = [
  { key: 'drag',        label: '',             resizable: false, editOnly: true },
  { key: 'name',        label: 'Name',         resizable: true },
  { key: 'type',        label: 'Type',         resizable: true },
  { key: 'status',      label: 'Status',       resizable: true },
  { key: 'wbs',         label: 'WBS',          resizable: true },
  { key: 'start',       label: 'Start',        resizable: true },
  { key: 'end',         label: 'End',          resizable: true },
  { key: 'duration',    label: 'Dur.',         resizable: true },
  { key: 'delay',       label: 'Delay',        resizable: true },
  { key: 'float',       label: 'Float',        resizable: true },
  { key: 'critical',    label: 'Critical',     resizable: true },
  { key: 'baseStart',   label: 'Base Start',   resizable: true },
  { key: 'baseEnd',     label: 'Base End',     resizable: true },
  { key: 'variance',    label: 'Variance',     resizable: true },
  { key: 'progress',    label: 'Progress',     resizable: true },
  { key: 'dependentOn', label: 'Dependent On', resizable: true },
  { key: 'actions',     label: 'Actions',      resizable: false, editOnly: true },
];

// Default column visibility — which columns are shown by default
const DEFAULT_VISIBLE = new Set([
  'drag', 'name', 'type', 'status', 'start', 'end', 'duration',
  'float', 'critical', 'dependentOn', 'actions',
]);

// Load column visibility from localStorage
function loadColumnVisibility() {
  try {
    const stored = localStorage.getItem('gantt_column_visibility');
    if (stored) return new Set(JSON.parse(stored));
  } catch { /* ignore */ }
  return new Set(DEFAULT_VISIBLE);
}

// Save column visibility to localStorage
function saveColumnVisibility(visibleSet) {
  localStorage.setItem('gantt_column_visibility', JSON.stringify([...visibleSet]));
}

// =============================================================
// ResizableHeader — a <th> with a draggable right-edge handle
// =============================================================
function ResizableHeader({ column, width, onResize, children, style }) {
  const startXRef = useRef(0);
  const startWidthRef = useRef(0);

  const onMouseDown = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    startXRef.current = e.clientX;
    startWidthRef.current = width;

    const onMouseMove = (moveEvt) => {
      const delta = moveEvt.clientX - startXRef.current;
      const newWidth = Math.max(30, startWidthRef.current + delta);
      onResize(column.key, newWidth);
    };

    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }, [column.key, width, onResize]);

  return (
    <th style={{ ...gs.th, width, minWidth: 30, maxWidth: width, position: 'relative', ...style }}>
      {children}
      {column.resizable && (
        <div
          onMouseDown={onMouseDown}
          style={{
            position: 'absolute',
            right: -2,
            top: 0,
            bottom: 0,
            width: 5,
            cursor: 'col-resize',
            zIndex: 2,
            background: 'transparent',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.background = T.accentPrimary + '40'; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
        />
      )}
    </th>
  );
}

// =============================================================
// EditableCell — extracted as a stable component
// =============================================================
function EditableCell({
  itemId, field, currentValue, displayValue,
  type = 'text', style = {},
  canEdit,
  editingCell, editValue, setEditValue,
  startCellEdit, saveCellEdit, handleKeyDown,
}) {
  const isEditing = editingCell?.itemId === itemId && editingCell?.field === field;

  if (isEditing) {
    // Standard text/number/date input
    return (
      <input
        type={type}
        style={{ ...gs.editInput, ...style }}
        value={editValue}
        onChange={e => setEditValue(e.target.value)}
        onBlur={saveCellEdit}
        onKeyDown={handleKeyDown}
        autoFocus
        min={field === 'progress' ? 0 : undefined}
        max={field === 'progress' ? 100 : undefined}
      />
    );
  }

  // Display mode — click to edit
  return (
    <span
      style={{
        cursor: canEdit ? 'text' : 'default',
        padding: '2px 4px',
        borderRadius: 3,
        minHeight: 20,
        display: 'inline-block',
        minWidth: 30,
        ...(canEdit ? {
          borderBottom: `1px dashed ${T.accentPrimary}44`,
          transition: 'background 0.15s',
        } : {}),
      }}
      onClick={() => canEdit && startCellEdit(itemId, field, currentValue)}
    >
      {displayValue}
    </span>
  );
}

// =============================================================
// DependentOnCell — searchable dropdown to select predecessor
// =============================================================
function DependentOnCell({
  item, allItems, dependencies, canEdit,
  createDep, deleteDep,
}) {
  const [saving, setSaving] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const btnRef = useRef(null);
  const panelRef = useRef(null);
  const [panelPos, setPanelPos] = useState({ top: 0, left: 0, width: 0 });

  // Find the current FS dependency where this item is the "to" side
  const currentDep = dependencies.find(d => d.toItemId === item.id);
  const currentFromId = currentDep ? currentDep.fromItemId : '';
  const currentPred = currentFromId ? allItems.find(i => i.id === currentFromId) : null;

  // Build valid predecessor options
  const allOptions = useMemo(() => {
    return allItems.filter(i => {
      if (i.id === item.id) return false;
      if (i.parentId === item.id) return false;
      if (item.parentId && i.id === item.parentId) return false;
      return true;
    });
  }, [allItems, item]);

  // Smart ordering: siblings first, then others. Filter by search.
  const filteredOptions = useMemo(() => {
    const term = search.toLowerCase().trim();
    const siblings = allOptions.filter(i => i.parentId === item.parentId);
    const others = allOptions.filter(i => i.parentId !== item.parentId);
    if (!term) return { siblings, others };
    const filterFn = i => i.name.toLowerCase().includes(term);
    return {
      siblings: siblings.filter(filterFn),
      others: others.filter(filterFn),
    };
  }, [allOptions, item.parentId, search]);

  const openDropdown = useCallback(() => {
    if (btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      setPanelPos({
        top: rect.bottom + 2,
        left: rect.left,
        width: Math.max(rect.width, 220),
      });
    }
    setIsOpen(true);
    setSearch('');
  }, []);

  const handleSelect = async (newFromId) => {
    setIsOpen(false);
    setSearch('');
    if (newFromId === currentFromId) return;
    setSaving(true);
    try {
      if (currentDep) await deleteDep(currentDep.id);
      if (newFromId) {
        await createDep({
          fromItemId: newFromId,
          toItemId: item.id,
          type: 'FS',
        });
      }
    } catch (err) {
      alert('Dependency update failed: ' + errMsg(err));
    }
    setSaving(false);
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e) => {
      if (btnRef.current && btnRef.current.contains(e.target)) return;
      if (panelRef.current && panelRef.current.contains(e.target)) return;
      setIsOpen(false);
      setSearch('');
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleScroll = () => { setIsOpen(false); setSearch(''); };
    window.addEventListener('scroll', handleScroll, true);
    return () => window.removeEventListener('scroll', handleScroll, true);
  }, [isOpen]);

  if (!canEdit) {
    return <span style={{ fontSize: 12, color: T.textMuted }}>{currentPred ? currentPred.name : '—'}</span>;
  }

  return (
    <>
      <button
        ref={btnRef}
        style={{
          ...gs.editSelect,
          width: '100%',
          fontSize: 12,
          textAlign: 'left',
          cursor: 'pointer',
          opacity: saving ? 0.5 : 1,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          display: 'block',
          background: T.bgInput,
          border: `1px solid ${isOpen ? T.accentPrimary : T.border}`,
          borderRadius: 4,
          padding: '5px 8px',
          fontFamily: 'inherit',
          color: currentPred ? T.textPrimary : T.textMuted,
        }}
        onClick={() => isOpen ? setIsOpen(false) : openDropdown()}
        disabled={saving}
      >
        {currentPred ? currentPred.name : '— None —'}
      </button>

      {isOpen && ReactDOM.createPortal(
        <div
          ref={panelRef}
          style={{
            position: 'fixed',
            top: panelPos.top,
            left: panelPos.left,
            width: panelPos.width,
            maxHeight: 260,
            background: T.bgCard,
            border: `1px solid ${T.border}`,
            borderRadius: 6,
            boxShadow: '0 6px 20px rgba(0,0,0,0.18)',
            zIndex: 9999,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            fontSize: 13,
          }}
        >
          <div style={{ padding: '6px 8px', borderBottom: `1px solid ${T.borderSubtle}` }}>
            <input
              style={{
                width: '100%', padding: '5px 8px', fontSize: 12,
                border: `1px solid ${T.border}`, borderRadius: 4,
                fontFamily: 'inherit', background: T.bgInput,
                boxSizing: 'border-box',
              }}
              placeholder="Search items..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Escape') { setIsOpen(false); setSearch(''); }
              }}
            />
          </div>

          <div style={{ overflowY: 'auto', flex: 1 }}>
            <div
              style={depOptionStyle(false)}
              onClick={() => handleSelect(null)}
              onMouseEnter={(e) => { e.currentTarget.style.background = T.bgSurface; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
            >
              <span style={{ color: T.textMuted, fontStyle: 'italic' }}>— None —</span>
            </div>

            {filteredOptions.siblings.length > 0 && (
              <>
                {filteredOptions.others.length > 0 && (
                  <div style={depSectionHeader}>Same group</div>
                )}
                {filteredOptions.siblings.map(opt => (
                  <div
                    key={opt.id}
                    style={depOptionStyle(opt.id === currentFromId)}
                    onClick={() => handleSelect(opt.id)}
                    onMouseEnter={(e) => { e.currentTarget.style.background = T.bgSurface; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = opt.id === currentFromId ? 'rgba(255,89,0,0.08)' : 'transparent'; }}
                  >
                    {opt.type === 'milestone' ? '◆ ' : ''}{opt.name}
                  </div>
                ))}
              </>
            )}

            {filteredOptions.others.length > 0 && (
              <>
                {filteredOptions.siblings.length > 0 && (
                  <div style={depSectionHeader}>Other items</div>
                )}
                {filteredOptions.others.map(opt => (
                  <div
                    key={opt.id}
                    style={depOptionStyle(opt.id === currentFromId)}
                    onClick={() => handleSelect(opt.id)}
                    onMouseEnter={(e) => { e.currentTarget.style.background = T.bgSurface; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = opt.id === currentFromId ? 'rgba(255,89,0,0.08)' : 'transparent'; }}
                  >
                    {opt.type === 'milestone' ? '◆ ' : ''}{opt.name}
                  </div>
                ))}
              </>
            )}

            {filteredOptions.siblings.length === 0 && filteredOptions.others.length === 0 && search && (
              <div style={{ padding: '12px 10px', fontSize: 12, color: T.textMuted, textAlign: 'center' }}>
                No items match "{search}"
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

const depOptionStyle = (isSelected) => ({
  padding: '7px 10px',
  fontSize: 12,
  cursor: 'pointer',
  background: isSelected ? 'rgba(255,89,0,0.08)' : 'transparent',
  fontWeight: isSelected ? 600 : 400,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  transition: 'background 0.1s',
});

const depSectionHeader = {
  padding: '4px 10px',
  fontSize: 10,
  fontWeight: 700,
  color: T.textMuted,
  textTransform: 'uppercase',
  background: T.bgSurface,
  letterSpacing: '0.03em',
};

// =============================================================
// StatusCell — dropdown to change item status
// =============================================================
function StatusCell({ item, canEdit, updateItem }) {
  const [saving, setSaving] = useState(false);
  const badgeColors = STATUS_BADGE_COLORS[item.status] || STATUS_BADGE_COLORS.in_progress;
  const statusLabel = GANTT_STATUSES.find(s => s.value === item.status)?.label || item.status;

  const handleChange = async (e) => {
    const newStatus = e.target.value;
    setSaving(true);
    try {
      await updateItem(item.id, { status: newStatus });
    } catch (err) {
      alert('Status update failed: ' + errMsg(err));
    }
    setSaving(false);
  };

  if (!canEdit) {
    return (
      <span style={{
        display: 'inline-block', padding: '2px 8px', borderRadius: 4,
        fontSize: 11, fontWeight: 700,
        background: badgeColors.bg, color: badgeColors.text,
      }}>
        {statusLabel}
      </span>
    );
  }

  return (
    <select
      style={{
        ...gs.editSelect, width: '100%', fontSize: 11, fontWeight: 600,
        background: badgeColors.bg, color: badgeColors.text,
        borderColor: badgeColors.bg,
        opacity: saving ? 0.5 : 1,
      }}
      value={item.status}
      onChange={handleChange}
      disabled={saving}
    >
      {GANTT_STATUSES.map(s => (
        <option key={s.value} value={s.value}>{s.label}</option>
      ))}
    </select>
  );
}

// =============================================================
// ProgressCell — shows auto-calculated or manually overridden %
// =============================================================
function ProgressCell({ item, canEdit, cellProps }) {
  const isComplete = item.status === 'complete';
  const isCancelled = item.status === 'cancelled';

  let displayProgress;
  if (isComplete) {
    displayProgress = 100;
  } else if (isCancelled) {
    displayProgress = 0;
  } else if (item.progressOverride) {
    displayProgress = Math.round(item.progress);
  } else {
    displayProgress = calcAutoProgress(item.startDate, item.endDate);
  }

  const barColor = item.status === 'delayed' ? T.error
    : item.status === 'on_hold' ? '#F39C12'
    : item.status === 'complete' ? '#7FB069'
    : item.status === 'cancelled' ? '#B0B0B0'
    : T.accentPrimary;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <div style={gs.progressBar}>
        <div style={{
          ...gs.progressFill(displayProgress),
          background: barColor,
        }} />
      </div>
      <EditableCell
        {...cellProps}
        itemId={item.id}
        field="progress"
        currentValue={item.progress}
        displayValue={
          <span style={{ fontSize: 11 }}>
            {displayProgress}%
            {!item.progressOverride && !isComplete && !isCancelled && (
              <span style={{ color: T.textMuted, fontSize: 9 }} title="Auto-calculated from dates"> ⟳</span>
            )}
          </span>
        }
        type="number"
        style={{ width: 45 }}
      />
    </div>
  );
}

// =============================================================
// GanttTable — main table component
// =============================================================
export default function GanttTable({ canEdit = true, gantt, styleOverride }) {
  const {
    visibleItems, items, dependencies,
    selectedId, setSelectedId,
    updateItem, deleteItem, createItem, reorder,
    createDep, deleteDep,
    toggleExpand, expandedIds,
    toggleManualCritical,
  } = gantt;

  const [editingCell, setEditingCell] = useState(null);
  const [editValue, setEditValue] = useState('');
  const savingRef = useRef(false);

  const [addingSubTo, setAddingSubTo] = useState(null);
  const [subForm, setSubForm] = useState({});

  const [linkSourceId, setLinkSourceId] = useState(null);

  const [actionMenuId, setActionMenuId] = useState(null);
  const actionMenuRef = useRef(null);

  const [predModalItemId, setPredModalItemId] = useState(null);
  const predModalItem = predModalItemId ? items.find(i => i.id === predModalItemId) : null;

  useEffect(() => {
    if (!actionMenuId) return;
    const handleClick = (e) => {
      if (actionMenuRef.current && !actionMenuRef.current.contains(e.target)) {
        setActionMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [actionMenuId]);

  const [dragItemId, setDragItemId] = useState(null);
  const [dragOverId, setDragOverId] = useState(null);
  const dragRef = useRef(null);

  const [colWidths, setColWidths] = useState({ ...DEFAULT_COL_WIDTHS });

  const handleColResize = useCallback((colKey, newWidth) => {
    setColWidths(prev => ({ ...prev, [colKey]: newWidth }));
  }, []);

  const [colVisibility, setColVisibility] = useState(() => loadColumnVisibility());
  const [showColPicker, setShowColPicker] = useState(false);

  const toggleColumnVisibility = useCallback((colKey) => {
    setColVisibility(prev => {
      const next = new Set(prev);
      if (next.has(colKey)) next.delete(colKey);
      else next.add(colKey);
      saveColumnVisibility(next);
      return next;
    });
  }, []);

  const startCellEdit = useCallback((itemId, field, currentValue) => {
    if (!canEdit) return;
    setEditingCell({ itemId, field });
    if (field === 'startDate' || field === 'endDate') {
      setEditValue(toInputDate(currentValue));
    } else {
      setEditValue(currentValue ?? '');
    }
  }, [canEdit]);

  const saveCellEdit = useCallback(async () => {
    if (!editingCell) return;
    if (savingRef.current) return;
    savingRef.current = true;

    const { itemId, field } = editingCell;

    try {
      const data = {};
      if (field === 'startDate' || field === 'endDate') {
        data[field] = editValue || null;
      } else if (field === 'progress') {
        data[field] = Math.min(100, Math.max(0, Number(editValue) || 0));
        data.progressOverride = true;
      } else if (field === 'hours') {
        data[field] = editValue ? Number(editValue) : null;
      } else if (field === 'delayDays') {
        data[field] = editValue ? Number(editValue) : 0;
      } else if (field === 'duration') {
        const item = items.find(i => i.id === itemId);
        if (item && editValue) {
          const newEnd = addDays(item.startDate, Number(editValue));
          if (newEnd) {
            data.endDate = newEnd.toISOString();
          }
        }
      } else {
        data[field] = editValue;
      }
      await updateItem(itemId, data);
    } catch (err) {
      alert('Save failed: ' + errMsg(err));
    }

    setEditingCell(null);
    setEditValue('');
    savingRef.current = false;
  }, [editingCell, editValue, updateItem, items]);

  const cancelCellEdit = useCallback(() => {
    setEditingCell(null);
    setEditValue('');
  }, []);

  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Enter') saveCellEdit();
    if (e.key === 'Escape') cancelCellEdit();
    if (e.key === 'Tab') {
      e.preventDefault();
      saveCellEdit();
    }
  }, [saveCellEdit, cancelCellEdit]);

  // ── Drag Reorder Handlers ──────────────────────────────────
  const handleDragStart = useCallback((e, itemId) => {
    setDragItemId(itemId);
    dragRef.current = itemId;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', itemId.toString());
  }, []);

  const handleDragOver = useCallback((e, itemId) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragRef.current !== itemId) {
      setDragOverId(itemId);
    }
  }, []);

  const handleDragEnd = useCallback(() => {
    setDragItemId(null);
    setDragOverId(null);
  }, []);

  const handleDrop = useCallback(async (e, targetId) => {
    e.preventDefault();
    const sourceId = dragRef.current;
    if (!sourceId || sourceId === targetId) {
      handleDragEnd();
      return;
    }

    const sourceItem = visibleItems.find(i => i.id === sourceId);
    const targetItem = visibleItems.find(i => i.id === targetId);

    if (!sourceItem || !targetItem) {
      handleDragEnd();
      return;
    }

    if (sourceItem.parentId !== targetItem.parentId) {
      handleDragEnd();
      return;
    }

    const siblings = visibleItems.filter(i =>
      (i.parentId || null) === (sourceItem.parentId || null)
    );

    const ordered = siblings.filter(i => i.id !== sourceId);
    const targetIdx = ordered.findIndex(i => i.id === targetId);
    ordered.splice(targetIdx, 0, sourceItem);

    const reorderPayload = ordered.map((item, idx) => ({
      id: item.id,
      sortOrder: idx,
    }));

    try {
      await reorder(reorderPayload);
    } catch (err) {
      alert('Reorder failed: ' + errMsg(err));
    }
    handleDragEnd();
  }, [visibleItems, reorder, handleDragEnd]);

  // ── Add Subtask ────────────────────────────────────────────
  const startAddSub = (parentId) => {
    setAddingSubTo(parentId);
    const parent = visibleItems.find(i => i.id === parentId);
    setSubForm({
      name: '',
      startDate: toInputDate(parent?.startDate),
      endDate: toInputDate(parent?.endDate),
      delayDays: '',
    });
  };

  const saveAddSub = async () => {
    if (!subForm.name.trim()) return alert('Subtask name is required.');
    try {
      await createItem({
        type: 'subtask',
        parentId: addingSubTo,
        name: subForm.name,
        startDate: subForm.startDate,
        endDate: subForm.endDate,
        delayDays: subForm.delayDays ? Number(subForm.delayDays) : 0,
      });
      setAddingSubTo(null);
      setSubForm({});
    } catch (err) {
      alert('Failed: ' + errMsg(err));
    }
  };

  const handleDelete = async (id, name) => {
    if (!window.confirm(`Delete "${name}"? Children will also be deleted.`)) return;
    try {
      await deleteItem(id);
    } catch (err) {
      alert('Delete failed: ' + errMsg(err));
    }
  };

  // ── Link Mode: click source → click target → FS dependency ──
  const startLinkMode = (sourceId) => {
    setLinkSourceId(sourceId);
    setActionMenuId(null);
  };

  const handleRowClick = useCallback(async (itemId) => {
    if (linkSourceId) {
      if (linkSourceId === itemId) {
        setLinkSourceId(null);
        return;
      }
      try {
        await createDep({
          fromItemId: itemId,
          toItemId: linkSourceId,
          type: 'FS',
        });
      } catch (err) {
        alert('Link failed: ' + errMsg(err));
      }
      setLinkSourceId(null);
      return;
    }
    setSelectedId(itemId);
  }, [linkSourceId, createDep, setSelectedId]);

  const menuItemStyle = {
    display: 'block', width: '100%', padding: '7px 14px',
    background: 'none', border: 'none', textAlign: 'left',
    fontSize: 12, fontFamily: 'inherit', cursor: 'pointer',
    color: T.textPrimary, whiteSpace: 'nowrap',
  };

  const tableWrapperRef = useRef(null);
  useEffect(() => {
    if (!selectedId || !tableWrapperRef.current) return;
    const row = tableWrapperRef.current.querySelector(`[data-gantt-item-id="${selectedId}"]`);
    if (row) {
      row.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [selectedId]);

  if (visibleItems.length === 0) return null;

  const cellProps = {
    canEdit, editingCell, editValue, setEditValue,
    startCellEdit, saveCellEdit, handleKeyDown,
  };

  const visibleCols = COLUMNS.filter(col => {
    if (col.editOnly && !canEdit) return false;
    if (col.key === 'drag' || col.key === 'actions') return canEdit;
    return colVisibility.has(col.key);
  });

  return (
    <div style={{ ...styleOverride, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* Column Visibility Toggle */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 6, position: 'relative' }}>
        <button
          style={{
            ...gs.addBtnSecondary,
            fontSize: 11,
            padding: '4px 10px',
          }}
          onClick={() => setShowColPicker(!showColPicker)}
        >
          Columns ({visibleCols.filter(c => c.key !== 'drag' && c.key !== 'actions').length})
        </button>

        {showColPicker && (
          <div style={{
            position: 'absolute',
            top: '100%',
            right: 0,
            zIndex: 50,
            background: T.bgCard,
            border: `1px solid ${T.border}`,
            borderRadius: 8,
            boxShadow: '0 4px 16px rgba(0,0,0,0.15)',
            padding: 12,
            width: 220,
            maxHeight: 320,
            overflow: 'auto',
          }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: T.textSecondary, marginBottom: 8 }}>
              Show/Hide Columns
            </div>
            {COLUMNS.filter(c => c.key !== 'drag' && c.key !== 'actions').map(col => (
              <label
                key={col.key}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  padding: '3px 0', fontSize: 12, color: T.textPrimary,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={colVisibility.has(col.key)}
                  onChange={() => toggleColumnVisibility(col.key)}
                  style={{ accentColor: T.accentPrimary }}
                />
                {col.label}
              </label>
            ))}
            <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
              <button
                style={{ ...gs.addBtnSecondary, fontSize: 10, padding: '2px 8px' }}
                onClick={() => {
                  setColVisibility(new Set(DEFAULT_VISIBLE));
                  saveColumnVisibility(new Set(DEFAULT_VISIBLE));
                }}
              >
                Reset
              </button>
              <button
                style={{ ...gs.addBtnSecondary, fontSize: 10, padding: '2px 8px' }}
                onClick={() => {
                  const all = new Set(COLUMNS.filter(c => c.key !== 'drag' && c.key !== 'actions').map(c => c.key));
                  setColVisibility(all);
                  saveColumnVisibility(all);
                }}
              >
                Show All
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Link mode banner */}
      {linkSourceId && (
        <div style={{
          background: T.accentPrimary + '20', border: `1px solid ${T.accentPrimary}`,
          borderRadius: 6, padding: '8px 14px', marginBottom: 8,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          fontSize: 13, color: T.accentPrimary, fontWeight: 600,
        }}>
          <span>🔗 Link Mode — Click a row to set it as the predecessor of "{items.find(i => i.id === linkSourceId)?.name}"</span>
          <button
            onClick={() => setLinkSourceId(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: T.accentPrimary, fontWeight: 700, fontSize: 14 }}
          >✕ Cancel</button>
        </div>
      )}

      <div ref={tableWrapperRef} style={{ ...gs.tableWrapper, flex: 1, minHeight: 0 }}>
        <table style={{ ...gs.table, tableLayout: 'fixed' }}>
          <colgroup>
            {visibleCols.map(col => (
              <col key={col.key} style={{ width: colWidths[col.key] }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {visibleCols.map(col => (
                <ResizableHeader
                  key={col.key}
                  column={col}
                  width={colWidths[col.key]}
                  onResize={handleColResize}
                >
                  {col.label}
                </ResizableHeader>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleItems.map((item) => {
              const isSelected = selectedId === item.id;
              const isDragging = dragItemId === item.id;
              const isDragOver = dragOverId === item.id;
              const duration = calcDuration(item.startDate, item.endDate);
              const show = (key) => visibleCols.some(c => c.key === key);

              return (
                <React.Fragment key={item.id}>
                  <tr
                    data-gantt-item-id={item.id}
                    style={{
                      background: linkSourceId === item.id
                        ? T.accentPrimary + '18'
                        : linkSourceId
                          ? (item.id !== linkSourceId ? GANTT_COLORS.rowHoverBg : undefined)
                          : isDragOver
                            ? 'rgba(255,89,0,0.10)'
                            : isDragging
                              ? 'rgba(0,0,0,0.04)'
                              : isSelected
                                ? GANTT_COLORS.selectedRowBg
                                : undefined,
                      opacity: isDragging ? 0.5 : 1,
                      cursor: linkSourceId ? 'crosshair' : 'default',
                      borderTop: isDragOver ? `2px solid ${T.accentPrimary}` : undefined,
                    }}
                    onClick={() => handleRowClick(item.id)}
                    draggable={canEdit}
                    onDragStart={e => handleDragStart(e, item.id)}
                    onDragOver={e => handleDragOver(e, item.id)}
                    onDragEnd={handleDragEnd}
                    onDrop={e => handleDrop(e, item.id)}
                  >
                    {/* Drag handle */}
                    {canEdit && (
                      <td style={{ ...gs.td, textAlign: 'center', userSelect: 'none', overflow: 'hidden', padding: '0 2px' }}>
                        <span
                          style={{ cursor: 'grab', color: T.textMuted, fontSize: 13 }}
                          title="Drag to reorder"
                        >⠿</span>
                      </td>
                    )}

                    {/* Name — with expand/collapse toggle */}
                    <td style={{ ...gs.td, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <span style={{ paddingLeft: (item.indent || 0) * 20, display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                        {item.children && item.children.length > 0 ? (
                          <button
                            onClick={(e) => { e.stopPropagation(); toggleExpand(item.id); }}
                            style={{
                              background: 'none', border: 'none', cursor: 'pointer',
                              padding: '0 4px 0 0', fontSize: 12, color: T.textMuted,
                              lineHeight: 1, flexShrink: 0, fontFamily: 'inherit',
                            }}
                            title={expandedIds.has(item.id) ? 'Collapse' : 'Expand'}
                          >
                            {expandedIds.has(item.id) ? '▼' : '▶'}
                          </button>
                        ) : (
                          <span style={{ display: 'inline-block', width: 16, flexShrink: 0 }} />
                        )}
                        <EditableCell
                          {...cellProps}
                          itemId={item.id}
                          field="name"
                          currentValue={item.name}
                          displayValue={
                            item.type === 'phase' ? <strong>{item.name}</strong>
                            : item.type === 'milestone' ? <em>{item.name}</em>
                            : item.name
                          }
                        />
                      </span>
                    </td>

                    {/* Type — read-only */}
                    {show('type') && (
                    <td style={{ ...gs.td, overflow: 'hidden' }}>
                      <span style={gs.typeBadge(item.type)}>{item.type}</span>
                    </td>
                    )}

                    {/* Status — dropdown */}
                    {show('status') && (
                    <td style={{ ...gs.td, overflow: 'hidden' }}>
                      <StatusCell item={item} canEdit={canEdit} updateItem={updateItem} />
                    </td>
                    )}

                    {/* WBS — editable */}
                    {show('wbs') && (
                    <td style={{ ...gs.td, overflow: 'hidden', fontSize: 11, color: T.textMuted }}>
                      <EditableCell {...cellProps} itemId={item.id} field="wbsCode" currentValue={item.wbsCode} displayValue={item.wbsCode || '—'} />
                    </td>
                    )}

                    {/* Start Date */}
                    {show('start') && (
                    <td style={{ ...gs.td, overflow: 'hidden', whiteSpace: 'nowrap' }}>
                      <EditableCell {...cellProps} itemId={item.id} field="startDate" currentValue={item.startDate} displayValue={formatDate(item.startDate)} type="date" />
                    </td>
                    )}

                    {/* End Date */}
                    {show('end') && (
                    <td style={{ ...gs.td, overflow: 'hidden', whiteSpace: 'nowrap' }}>
                      {item.type === 'milestone' ? '—' : (
                        <EditableCell {...cellProps} itemId={item.id} field="endDate" currentValue={item.endDate} displayValue={formatDate(item.endDate)} type="date" />
                      )}
                    </td>
                    )}

                    {/* Duration */}
                    {show('duration') && (
                    <td style={{ ...gs.td, overflow: 'hidden' }}>
                      {item.type === 'milestone' ? '—' : (
                        <EditableCell {...cellProps} itemId={item.id} field="duration" currentValue={duration} displayValue={duration != null ? `${duration}d` : '—'} type="number" style={{ width: 50 }} />
                      )}
                    </td>
                    )}

                    {/* Delay */}
                    {show('delay') && (
                    <td style={{ ...gs.td, overflow: 'hidden' }}>
                      {item.type === 'milestone' ? '—' : (() => {
                        let displayDelay = item.delayDays || 0;
                        if (item.type === 'phase') {
                          const children = items.filter(i => i.parentId === item.id);
                          const childDelay = children.reduce((sum, c) => sum + (c.delayDays || 0), 0);
                          displayDelay = (item.delayDays || 0) + childDelay;
                        }
                        return (
                          <EditableCell {...cellProps} itemId={item.id} field="delayDays" currentValue={item.delayDays || 0}
                            displayValue={<span style={{ color: displayDelay > 0 ? T.error : T.textMuted, fontWeight: displayDelay > 0 ? 700 : 400 }}>{displayDelay > 0 ? `+${displayDelay}d` : '—'}</span>}
                            type="number" style={{ width: 50 }} />
                        );
                      })()}
                    </td>
                    )}

                    {/* Float */}
                    {show('float') && (
                    <td style={{ ...gs.td, overflow: 'hidden' }}>
                      {item.type === 'milestone' ? '—' : (() => {
                        const tf = item.totalFloat;
                        if (tf == null) return <span style={{ fontSize: 12, color: T.textMuted }}>—</span>;
                        const isCrit = tf <= 0.5;
                        return (
                          <span style={{ fontSize: 12, fontWeight: isCrit ? 700 : 400, color: isCrit ? T.error : T.textSecondary }}>
                            {tf}d
                          </span>
                        );
                      })()}
                    </td>
                    )}

                    {/* Critical */}
                    {show('critical') && (
                    <td style={{ ...gs.td, overflow: 'hidden', textAlign: 'center' }}>
                      {item.type === 'milestone' ? '—' : (() => {
                        const isEffCritical = item.isCritical || item.isManualCritical;
                        if (isEffCritical) {
                          return (
                            <span
                              style={{
                                display: 'inline-block',
                                fontSize: 10,
                                fontWeight: 700,
                                color: '#FFF',
                                background: item.isManualCritical ? '#E67E22' : T.error,
                                borderRadius: 4,
                                padding: '2px 6px',
                                letterSpacing: 0.3,
                                cursor: canEdit && item.isManualCritical ? 'pointer' : 'default',
                              }}
                              title={
                                item.isCritical && item.isManualCritical
                                  ? 'Critical (CPM + Manual) — Click to remove manual tag'
                                  : item.isManualCritical
                                  ? 'Manual Critical — Click to remove'
                                  : 'CPM Critical (auto-computed)'
                              }
                              onClick={canEdit && item.isManualCritical && toggleManualCritical
                                ? (e) => { e.stopPropagation(); toggleManualCritical(item.id, false); }
                                : undefined
                              }
                            >
                              {item.isManualCritical ? 'CP' : 'CPM'}
                            </span>
                          );
                        }
                        return (
                          <span
                            style={{
                              fontSize: 11,
                              color: canEdit ? T.textSecondary : T.textMuted,
                              cursor: canEdit ? 'pointer' : 'default',
                              padding: '2px 4px',
                              borderRadius: 3,
                            }}
                            title={canEdit ? 'Click to mark as critical path' : ''}
                            onClick={canEdit && toggleManualCritical
                              ? (e) => { e.stopPropagation(); toggleManualCritical(item.id, true); }
                              : undefined
                            }
                          >
                            {canEdit ? '+CP' : '—'}
                          </span>
                        );
                      })()}
                    </td>
                    )}

                    {/* Baseline Start */}
                    {show('baseStart') && (
                    <td style={{ ...gs.td, overflow: 'hidden', whiteSpace: 'nowrap', fontSize: 11, color: T.textMuted }}>
                      {formatDate(item.baselineStart)}
                    </td>
                    )}

                    {/* Baseline End */}
                    {show('baseEnd') && (
                    <td style={{ ...gs.td, overflow: 'hidden', whiteSpace: 'nowrap', fontSize: 11, color: T.textMuted }}>
                      {formatDate(item.baselineFinish)}
                    </td>
                    )}

                    {/* Variance */}
                    {show('variance') && (
                    <td style={{ ...gs.td, overflow: 'hidden' }}>
                      {(() => {
                        if (!item.baselineStart || !item.startDate) return <span style={{ color: T.textMuted }}>—</span>;
                        const live = new Date(item.startDate).getTime();
                        const base = new Date(item.baselineStart).getTime();
                        const days = Math.round((live - base) / (24 * 60 * 60 * 1000));
                        if (days === 0) return <span style={{ color: T.textMuted }}>0d</span>;
                        return (
                          <span style={{ fontSize: 12, fontWeight: 700, color: days > 0 ? T.error : '#27AE60' }}>
                            {days > 0 ? '+' : ''}{days}d
                          </span>
                        );
                      })()}
                    </td>
                    )}

                    {/* Progress */}
                    {show('progress') && (
                    <td style={{ ...gs.td, overflow: 'hidden' }}>
                      {item.type === 'milestone' ? '—' : (
                        <ProgressCell item={item} canEdit={canEdit} cellProps={cellProps} />
                      )}
                    </td>
                    )}

                    {/* Dependent On */}
                    {show('dependentOn') && (
                    <td style={{ ...gs.td, overflow: 'hidden' }}>
                      <DependentOnCell
                        item={item}
                        allItems={items}
                        dependencies={dependencies}
                        canEdit={canEdit}
                        createDep={createDep}
                        deleteDep={deleteDep}
                      />
                    </td>
                    )}

                    {/* Actions */}
                    {canEdit && (
                      <td style={{ ...gs.td, overflow: 'visible', position: 'relative' }}>
                        <button
                          style={{
                            ...gs.iconBtn,
                            fontSize: 18, fontWeight: 700, letterSpacing: 1,
                            padding: '2px 8px', lineHeight: 1,
                          }}
                          title="Actions"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActionMenuId(actionMenuId === item.id ? null : item.id);
                          }}
                        >
                          ⋮
                        </button>
                        {actionMenuId === item.id && (
                          <div
                            ref={actionMenuRef}
                            style={{
                              position: 'absolute', right: 0, top: '100%', zIndex: 100,
                              background: T.bgCard, border: `1px solid ${T.border}`,
                              borderRadius: 8, boxShadow: '0 4px 16px rgba(0,0,0,0.25)',
                              minWidth: 160, padding: '4px 0',
                            }}
                          >
                            <button
                              style={menuItemStyle}
                              onClick={(e) => {
                                e.stopPropagation();
                                setActionMenuId(null);
                                startCellEdit(item.id, 'name', item.name);
                              }}
                            >
                              ✏️ Edit Name
                            </button>

                            <button
                              style={menuItemStyle}
                              onClick={(e) => {
                                e.stopPropagation();
                                setActionMenuId(null);
                                setPredModalItemId(item.id);
                              }}
                            >
                              🔗 Manage Dependencies
                            </button>

                            <button
                              style={menuItemStyle}
                              onClick={(e) => {
                                e.stopPropagation();
                                startLinkMode(item.id);
                              }}
                            >
                              ⚡ Quick Link (click row)
                            </button>

                            {item.type === 'phase' && (
                              <button
                                style={menuItemStyle}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActionMenuId(null);
                                  startAddSub(item.id);
                                }}
                              >
                                ➕ Add Subtask
                              </button>
                            )}

                            <div style={{ height: 1, background: T.border, margin: '4px 8px' }} />

                            <button
                              style={{ ...menuItemStyle, color: T.error }}
                              onClick={(e) => {
                                e.stopPropagation();
                                setActionMenuId(null);
                                handleDelete(item.id, item.name);
                              }}
                            >
                              🗑️ Delete
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>

                  {/* Inline "Add Subtask" row */}
                  {addingSubTo === item.id && canEdit && (() => {
                    const showSub = (key) => visibleCols.some(c => c.key === key);
                    return (
                    <tr style={{ background: T.bgSurface }}>
                      {canEdit && <td style={gs.td}></td>}
                      <td style={gs.td}>
                        <input
                          style={{ ...gs.editInput, marginLeft: ((item.indent || 0) + 1) * 20 }}
                          placeholder="Subtask name..."
                          value={subForm.name}
                          onChange={e => setSubForm({ ...subForm, name: e.target.value })}
                          onKeyDown={e => { if (e.key === 'Enter') saveAddSub(); if (e.key === 'Escape') setAddingSubTo(null); }}
                          autoFocus
                        />
                      </td>
                      {showSub('type') && <td style={gs.td}><span style={gs.typeBadge('subtask')}>subtask</span></td>}
                      {showSub('status') && <td style={gs.td}><span style={{ ...gs.editSelect, fontSize: 11, padding: '2px 6px', background: STATUS_BADGE_COLORS.in_progress.bg, color: STATUS_BADGE_COLORS.in_progress.text, borderRadius: 4, display: 'inline-block' }}>In Progress</span></td>}
                      {showSub('wbs') && <td style={gs.td}>—</td>}
                      {showSub('start') && <td style={gs.td}><input type="date" style={gs.editInput} value={subForm.startDate} onChange={e => setSubForm({ ...subForm, startDate: e.target.value })} /></td>}
                      {showSub('end') && <td style={gs.td}><input type="date" style={gs.editInput} value={subForm.endDate} onChange={e => setSubForm({ ...subForm, endDate: e.target.value })} /></td>}
                      {showSub('duration') && <td style={gs.td}>—</td>}
                      {showSub('delay') && <td style={gs.td}><input type="number" style={{ ...gs.editInput, width: 45 }} value={subForm.delayDays} min={0} onChange={e => setSubForm({ ...subForm, delayDays: e.target.value })} placeholder="0" /></td>}
                      {showSub('float') && <td style={gs.td}>—</td>}
                      {showSub('critical') && <td style={gs.td}>—</td>}
                      {showSub('baseStart') && <td style={gs.td}>—</td>}
                      {showSub('baseEnd') && <td style={gs.td}>—</td>}
                      {showSub('variance') && <td style={gs.td}>—</td>}
                      {showSub('progress') && <td style={gs.td}>—</td>}
                      {showSub('dependentOn') && <td style={gs.td}>—</td>}
                      {canEdit && (
                        <td style={gs.td}>
                          <div style={{ display: 'flex', gap: 4 }}>
                            <button style={gs.saveBtn} onClick={saveAddSub}>Add</button>
                            <button style={gs.cancelBtn} onClick={() => setAddingSubTo(null)}>×</button>
                          </div>
                        </td>
                      )}
                    </tr>
                    );
                  })()}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* ── Predecessor Management Modal ─────────────────────── */}
      {predModalItem && (
        <PredecessorModal
          item={predModalItem}
          allItems={items}
          dependencies={dependencies}
          onClose={() => setPredModalItemId(null)}
          createDep={createDep}
          deleteDep={deleteDep}
        />
      )}
    </div>
  );
}
