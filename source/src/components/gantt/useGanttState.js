// =============================================================
// useGanttState.js — In-memory state for the standalone Gantt
// =============================================================
// All Gantt data lives in React state — no backend, no fetch().
// Every mutation runs `runCPM` (forward/backward CPM pass) THEN
// `recalcParents` (phase rollups) so derived values are always
// up to date. The result is pushed back to the parent via
// onChange(project) and to localStorage via autoBackup.
//
// PUBLIC API (consumed by GanttToolbar / GanttChart / GanttTable
// and the Phase C App shell):
//
//   Inputs:
//     project                 — { meta, items, dependencies, baselines, settings }
//     onChange(project)       — called after each mutation with new project
//
//   Returned data:
//     items, dependencies, baselines
//     treeItems, visibleItems, lookaheadItems, lookaheadDateRange
//     dateRange, dayWidth
//
//   View / UI state:
//     zoom, setZoom(z)
//     dayWidth, zoomIn(), zoomOut(), setDayWidth(px)
//     expandedIds, toggleExpand(id), expandAll(), collapseAll()
//     selectedId, setSelectedId(id)
//     showCriticalPath, setShowCriticalPath(bool)
//     currentView, setCurrentView('master'|'critical'|'lookahead')
//     searchTerm, setSearchTerm(str)
//
//   Item mutators:
//     addItem(data)           — data: {type, name, startDate, endDate, parentId?, ...}
//     updateItem(id, patch)
//     removeItem(id)          — also removes children + linked deps
//     reorder(orderedItems)   — orderedItems: [{id, sortOrder, parentId?}]
//     toggleManualCritical(id, enable)
//
//   Dependency mutators:
//     addDependency(data)     — data: {fromItemId, toItemId, type='FS', lagDays=0}
//     removeDependency(id)
//
//   Baselines:
//     baselines, activeBaselineId, baselineItems, showBaseline
//     createBaseline(name)
//     setActiveBaseline(id|null)
//     deleteBaseline(id)
//     setShowBaseline(bool)
//
//   Undo stack:
//     undo(), undoCount, undoLabel
//
//   Convenience aliases (to keep prop shapes stable for the
//   ported components, which originally called createDep/deleteDep
//   /createItem/deleteItem):
//     createItem  = addItem
//     deleteItem  = removeItem
//     createDep   = addDependency
//     deleteDep   = removeDependency
// =============================================================

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { runCPM, recalcParents } from '../../lib/cpm';
import { nextId } from '../../lib/ids';
import { autoBackup } from '../../lib/storage';
import {
  buildTree, flattenTree, computeDateRange, DAY_WIDTH,
  ZOOM_MIN, ZOOM_MAX,
} from './ganttUtils';

const MAX_UNDO = 50;

// Re-run CPM then recalcParents in the canonical order, swallowing
// any "circular dependency" error so the UI can surface it elsewhere.
function rebuild(items, deps) {
  let next;
  try {
    next = runCPM(items, deps);
  } catch (err) {
    // CPM threw (cycle) — fall back to original items so the UI
    // doesn't blank out. The caller should validate cycles up-front.
    console.warn('[useGanttState] runCPM failed:', err.message);
    next = items.map((it) => ({ ...it }));
  }
  return recalcParents(next);
}

export default function useGanttState(project, onChange) {
  // ── Raw data (kept in sync with the project prop) ──────────
  const [items, setItems] = useState(() => rebuild(project?.items || [], project?.dependencies || []));
  const [dependencies, setDependencies] = useState(() => project?.dependencies || []);
  const [baselines, setBaselines] = useState(() => project?.baselines || []);

  // Sync from incoming project prop (e.g., new project loaded)
  const lastProjectRef = useRef(project);
  useEffect(() => {
    if (project !== lastProjectRef.current) {
      lastProjectRef.current = project;
      setItems(rebuild(project?.items || [], project?.dependencies || []));
      setDependencies(project?.dependencies || []);
      setBaselines(project?.baselines || []);
    }
  }, [project]);

  // ── UI state ───────────────────────────────────────────────
  const [zoom, setZoom] = useState('week');
  const [customDayWidth, setCustomDayWidth] = useState(null);
  const [expandedIds, setExpandedIds] = useState(() => {
    const phaseIds = (project?.items || []).filter(i => i.type === 'phase').map(i => i.id);
    return new Set(phaseIds);
  });
  const [selectedId, setSelectedId] = useState(null);
  const [showCriticalPath, setShowCriticalPath] = useState(false);
  const [currentView, setCurrentView] = useState(project?.settings?.viewMode || 'master');
  const [searchTerm, setSearchTerm] = useState('');

  // ── Baselines UI state ─────────────────────────────────────
  const [activeBaselineId, setActiveBaselineId] = useState(null);
  const [showBaseline, setShowBaseline] = useState(false);

  // Map of itemId → baseline snapshot for the currently active baseline
  const baselineItems = useMemo(() => {
    if (!activeBaselineId) return {};
    const baseline = baselines.find(b => b.id === activeBaselineId);
    if (!baseline) return {};
    const map = {};
    for (const bi of (baseline.items || [])) {
      map[bi.ganttItemId] = bi;
    }
    return map;
  }, [activeBaselineId, baselines]);

  // ── Undo stack ─────────────────────────────────────────────
  const undoStackRef = useRef([]);
  const [undoCount, setUndoCount] = useState(0);
  const [undoLabel, setUndoLabel] = useState(null);

  const pushUndo = useCallback((entry) => {
    undoStackRef.current = [
      ...undoStackRef.current.slice(-(MAX_UNDO - 1)),
      entry,
    ];
    setUndoCount(undoStackRef.current.length);
    setUndoLabel(entry.label);
  }, []);

  const undo = useCallback(() => {
    const stack = undoStackRef.current;
    if (stack.length === 0) return null;
    const entry = stack[stack.length - 1];
    undoStackRef.current = stack.slice(0, -1);
    setUndoCount(undoStackRef.current.length);
    setUndoLabel(
      undoStackRef.current.length > 0
        ? undoStackRef.current[undoStackRef.current.length - 1].label
        : null
    );
    try {
      entry.undo();
      return entry.label;
    } catch (err) {
      console.error('[Gantt Undo] Failed:', err);
      return null;
    }
  }, []);

  // ── Persistence: notify parent + auto-backup after every commit ──
  const commit = useCallback((nextItems, nextDeps, nextBaselines) => {
    const curBaselines = nextBaselines !== undefined
      ? nextBaselines
      : (lastProjectRef.current?.baselines ?? []);
    const newProject = {
      ...(lastProjectRef.current || {}),
      meta: lastProjectRef.current?.meta || { name: 'Untitled' },
      items: nextItems,
      dependencies: nextDeps,
      baselines: curBaselines,
      settings: lastProjectRef.current?.settings || {},
    };
    lastProjectRef.current = newProject;
    autoBackup(newProject);
    if (typeof onChange === 'function') onChange(newProject);
  }, [onChange]);

  // ── Derived state ──────────────────────────────────────────
  const treeItems = useMemo(() => buildTree(items), [items]);

  const allVisibleItems = useMemo(
    () => flattenTree(treeItems, expandedIds),
    [treeItems, expandedIds]
  );

  // Search-filtered visible items
  const visibleItems = useMemo(() => {
    if (!searchTerm.trim()) return allVisibleItems;
    const term = searchTerm.toLowerCase().trim();
    const matchingIds = new Set();
    const parentIds = new Set();
    for (const item of items) {
      const fields = [item.name, item.wbsCode, item.description].filter(Boolean);
      if (fields.some(f => String(f).toLowerCase().includes(term))) {
        matchingIds.add(item.id);
        if (item.parentId) parentIds.add(item.parentId);
      }
    }
    return allVisibleItems.filter(item =>
      matchingIds.has(item.id) || parentIds.has(item.id)
    );
  }, [allVisibleItems, items, searchTerm]);

  // Lookahead (2-week window from today)
  const lookaheadItems = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const endWindow = new Date(today.getTime() + 14 * 86400000);

    const matchIds = new Set();
    const parentIds = new Set();
    for (const item of items) {
      if (!item.startDate) continue;
      const s = new Date(item.startDate);
      const e = item.endDate ? new Date(item.endDate) : s;
      if (s <= endWindow && e >= today) {
        matchIds.add(item.id);
        if (item.parentId) parentIds.add(item.parentId);
      }
    }
    for (const item of items) if (parentIds.has(item.id)) matchIds.add(item.id);
    return allVisibleItems.filter(i => matchIds.has(i.id));
  }, [items, allVisibleItems]);

  const lookaheadDateRange = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return {
      start: new Date(today.getTime() - 2 * 86400000),
      end:   new Date(today.getTime() + 16 * 86400000),
    };
  }, []);

  const dateRange = useMemo(() => computeDateRange(items), [items]);
  const dayWidth = customDayWidth !== null ? customDayWidth : DAY_WIDTH[zoom];

  // ── Zoom controls ──────────────────────────────────────────
  const handleSetZoom = useCallback((z) => {
    setZoom(z);
    setCustomDayWidth(null);
  }, []);

  const zoomIn = useCallback(() => {
    setCustomDayWidth(prev => {
      const cur = prev !== null ? prev : DAY_WIDTH[zoom];
      return Math.min(ZOOM_MAX, cur + 4);
    });
  }, [zoom]);

  const zoomOut = useCallback(() => {
    setCustomDayWidth(prev => {
      const cur = prev !== null ? prev : DAY_WIDTH[zoom];
      return Math.max(ZOOM_MIN, cur - 4);
    });
  }, [zoom]);

  const setDayWidth = useCallback((val) => {
    setCustomDayWidth(Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, val)));
  }, []);

  // ── Expand / Collapse ──────────────────────────────────────
  const toggleExpand = useCallback((id) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const expandAll = useCallback(() => {
    const phaseIds = items.filter(i => i.type === 'phase').map(i => i.id);
    setExpandedIds(new Set(phaseIds));
  }, [items]);

  const collapseAll = useCallback(() => {
    setExpandedIds(new Set());
  }, []);

  // ── Item mutators ──────────────────────────────────────────

  const addItem = useCallback((data) => {
    const newItem = {
      id: nextId(items),
      type: data.type || 'subtask',
      name: data.name || 'Untitled',
      startDate: data.startDate || null,
      endDate: data.endDate || null,
      parentId: data.parentId ?? null,
      sortOrder: data.sortOrder ?? items.filter(i => (i.parentId ?? null) === (data.parentId ?? null)).length,
      status: data.status || 'in_progress',
      progress: data.progress ?? 0,
      progressOverride: data.progressOverride ?? false,
      delayDays: data.delayDays ?? 0,
      hours: data.hours ?? null,
      wbsCode: data.wbsCode || null,
      description: data.description || null,
      color: data.color || null,
      isManualCritical: data.isManualCritical ?? false,
      isCritical: false,
    };
    const nextItems = rebuild([...items, newItem], dependencies);
    pushUndo({
      label: `Add ${newItem.type} "${newItem.name}"`,
      undo: () => {
        const reverted = rebuild(items, dependencies);
        setItems(reverted);
        commit(reverted, dependencies);
      },
    });
    setItems(nextItems);
    commit(nextItems, dependencies);
    return newItem;
  }, [items, dependencies, commit, pushUndo]);

  const updateItem = useCallback((id, patch) => {
    const prev = items.find(i => i.id === id);
    if (!prev) return null;

    const merged = items.map(i => (i.id === id ? { ...i, ...patch } : i));
    const nextItems = rebuild(merged, dependencies);

    pushUndo({
      label: `Edit "${prev.name}"`,
      undo: () => {
        const reverted = rebuild(items, dependencies);
        setItems(reverted);
        commit(reverted, dependencies);
      },
    });
    setItems(nextItems);
    commit(nextItems, dependencies);
    return nextItems.find(i => i.id === id) || null;
  }, [items, dependencies, commit, pushUndo]);

  const removeItem = useCallback((id) => {
    const prev = items.find(i => i.id === id);
    if (!prev) return;

    // Cascade: collect this item + all descendants (deep)
    const toDelete = new Set([id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const it of items) {
        if (it.parentId != null && toDelete.has(it.parentId) && !toDelete.has(it.id)) {
          toDelete.add(it.id);
          changed = true;
        }
      }
    }

    const filteredItems = items.filter(i => !toDelete.has(i.id));
    const filteredDeps = dependencies.filter(d => !toDelete.has(d.fromItemId) && !toDelete.has(d.toItemId));
    const nextItems = rebuild(filteredItems, filteredDeps);

    pushUndo({
      label: `Delete "${prev.name}"`,
      undo: () => {
        const reverted = rebuild(items, dependencies);
        setItems(reverted);
        setDependencies(dependencies);
        commit(reverted, dependencies);
      },
    });

    setItems(nextItems);
    setDependencies(filteredDeps);
    setSelectedId(curSel => (curSel === id ? null : curSel));
    commit(nextItems, filteredDeps);
  }, [items, dependencies, commit, pushUndo]);

  const reorder = useCallback((orderedItems) => {
    if (!orderedItems || orderedItems.length === 0) return;
    const orderMap = {};
    for (const o of orderedItems) orderMap[o.id] = o;

    const merged = items.map(i => {
      const o = orderMap[i.id];
      if (!o) return i;
      return {
        ...i,
        sortOrder: o.sortOrder ?? i.sortOrder,
        parentId: o.parentId !== undefined ? o.parentId : i.parentId,
      };
    });
    const nextItems = rebuild(merged, dependencies);

    pushUndo({
      label: 'Reorder items',
      undo: () => {
        const reverted = rebuild(items, dependencies);
        setItems(reverted);
        commit(reverted, dependencies);
      },
    });
    setItems(nextItems);
    commit(nextItems, dependencies);
  }, [items, dependencies, commit, pushUndo]);

  // Toggle manual critical path with chain propagation through successors + parent/child
  const toggleManualCritical = useCallback((id, enable) => {
    const prev = items.find(i => i.id === id);
    if (!prev) return;

    let merged;
    if (enable) {
      // BFS through dep successors + parent/child phase chain
      const adj = {};
      const childrenOf = {};
      const itemMap = {};
      for (const it of items) {
        adj[it.id] = [];
        itemMap[it.id] = it;
        if (it.parentId) {
          if (!childrenOf[it.parentId]) childrenOf[it.parentId] = [];
          childrenOf[it.parentId].push(it.id);
        }
      }
      for (const dep of dependencies) {
        if (adj[dep.fromItemId]) adj[dep.fromItemId].push(dep.toItemId);
      }
      const toMark = new Set([id]);
      const queue = [...(adj[id] || [])];
      const visited = new Set([id]);
      if (itemMap[id]?.type === 'phase' && childrenOf[id]) {
        for (const cid of childrenOf[id]) if (!visited.has(cid)) queue.push(cid);
      }
      while (queue.length) {
        const cur = queue.shift();
        if (visited.has(cur)) continue;
        visited.add(cur);
        toMark.add(cur);
        if (itemMap[cur]?.type === 'phase' && childrenOf[cur]) {
          for (const cid of childrenOf[cur]) if (!visited.has(cid)) queue.push(cid);
        }
        for (const sid of adj[cur] || []) if (!visited.has(sid)) queue.push(sid);
      }
      // Bubble up parents of marked items
      for (const mid of [...toMark]) {
        const it = itemMap[mid];
        if (it && it.parentId && itemMap[it.parentId]) toMark.add(it.parentId);
      }
      merged = items.map(i => toMark.has(i.id) ? { ...i, isManualCritical: true } : i);
    } else {
      merged = items.map(i => (i.id === id ? { ...i, isManualCritical: false } : i));
    }

    const nextItems = rebuild(merged, dependencies);
    pushUndo({
      label: enable
        ? `Mark "${prev.name}" critical path`
        : `Remove "${prev.name}" from critical path`,
      undo: () => {
        const reverted = rebuild(items, dependencies);
        setItems(reverted);
        commit(reverted, dependencies);
      },
    });
    setItems(nextItems);
    commit(nextItems, dependencies);
  }, [items, dependencies, commit, pushUndo]);

  // ── Dependency mutators ────────────────────────────────────

  const addDependency = useCallback((data) => {
    const newDep = {
      id: nextId(dependencies),
      fromItemId: data.fromItemId,
      toItemId: data.toItemId,
      type: data.type || 'FS',
      lagDays: data.lagDays || 0,
    };
    const nextDeps = [...dependencies, newDep];
    const nextItems = rebuild(items, nextDeps);
    pushUndo({
      label: 'Add dependency',
      undo: () => {
        const revertedItems = rebuild(items, dependencies);
        setItems(revertedItems);
        setDependencies(dependencies);
        commit(revertedItems, dependencies);
      },
    });
    setItems(nextItems);
    setDependencies(nextDeps);
    commit(nextItems, nextDeps);
    return newDep;
  }, [items, dependencies, commit, pushUndo]);

  const removeDependency = useCallback((id) => {
    const dep = dependencies.find(d => d.id === id);
    if (!dep) return;
    const nextDeps = dependencies.filter(d => d.id !== id);
    const nextItems = rebuild(items, nextDeps);
    pushUndo({
      label: 'Remove dependency',
      undo: () => {
        const revertedItems = rebuild(items, dependencies);
        setItems(revertedItems);
        setDependencies(dependencies);
        commit(revertedItems, dependencies);
      },
    });
    setItems(nextItems);
    setDependencies(nextDeps);
    commit(nextItems, nextDeps);
  }, [items, dependencies, commit, pushUndo]);

  // ── Baselines ──────────────────────────────────────────────

  const createBaseline = useCallback((name) => {
    const snapshot = items.map(it => ({
      ganttItemId: it.id,
      startDate: it.startDate || null,
      endDate: it.endDate || null,
      progress: it.progress || 0,
    }));
    const newBaseline = {
      id: nextId(baselines),
      name: name || `Baseline ${new Date().toLocaleDateString()}`,
      createdAt: new Date().toISOString(),
      isLocked: false,
      items: snapshot,
    };
    const nextBaselines = [...baselines, newBaseline];
    setBaselines(nextBaselines);
    commit(items, dependencies, nextBaselines);
    return newBaseline;
  }, [items, dependencies, baselines, commit]);

  const setActiveBaseline = useCallback((id) => {
    setActiveBaselineId(id);
    if (!id) {
      setShowBaseline(false);
    } else {
      setShowBaseline(true);
    }
  }, []);

  const deleteBaseline = useCallback((id) => {
    const nextBaselines = baselines.filter(b => b.id !== id);
    if (activeBaselineId === id) {
      setActiveBaselineId(null);
      setShowBaseline(false);
    }
    setBaselines(nextBaselines);
    commit(items, dependencies, nextBaselines);
  }, [baselines, activeBaselineId, items, dependencies, commit]);

  // ── Public API ─────────────────────────────────────────────
  return {
    // Data
    items, dependencies, baselines,
    treeItems, visibleItems,
    lookaheadItems, lookaheadDateRange,
    dateRange, dayWidth,

    // UI state
    zoom, setZoom: handleSetZoom,
    expandedIds, toggleExpand, expandAll, collapseAll,
    selectedId, setSelectedId,
    showCriticalPath, setShowCriticalPath,
    currentView, setCurrentView,
    searchTerm, setSearchTerm,

    // Zoom controls
    zoomIn, zoomOut, setDayWidth,

    // Item mutators
    addItem, updateItem, removeItem, reorder, toggleManualCritical,
    // Aliases used by ported components:
    createItem: addItem,
    deleteItem: removeItem,

    // Dependency mutators
    addDependency, removeDependency,
    createDep: addDependency,
    deleteDep: removeDependency,

    // Baselines
    activeBaselineId, baselineItems, showBaseline,
    createBaseline, setActiveBaseline, deleteBaseline, setShowBaseline,

    // Undo
    undo, undoCount, undoLabel,
  };
}
