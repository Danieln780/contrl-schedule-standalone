// CPM scheduler engine — pure functions ported from arch-db-server/src/plugins/gantt/ganttService.js.
// All Prisma calls removed; functions take items + dependencies arrays and return new arrays.

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const toDate = (v) => (v instanceof Date ? new Date(v) : v ? new Date(v) : null);

const cloneItem = (it) => ({
  ...it,
  startDate: toDate(it.startDate),
  endDate: toDate(it.endDate),
  baselineStart: toDate(it.baselineStart),
  baselineFinish: toDate(it.baselineFinish),
});

const buildGraphMaps = (items, deps) => {
  const itemMap = {};
  const adj = {};
  const pred = {};
  const childrenOf = {};
  for (const item of items) {
    itemMap[item.id] = item;
    adj[item.id] = [];
    pred[item.id] = [];
    if (item.parentId) {
      if (!childrenOf[item.parentId]) childrenOf[item.parentId] = [];
      childrenOf[item.parentId].push(item.id);
    }
  }
  for (const dep of deps) {
    if (!itemMap[dep.fromItemId] || !itemMap[dep.toItemId]) continue;
    adj[dep.fromItemId].push(dep.toItemId);
    pred[dep.toItemId].push(dep.fromItemId);
  }
  return { itemMap, adj, pred, childrenOf };
};

const wouldCreateCycle = (existingDeps, fromItemId, toItemId) => {
  const adj = {};
  for (const dep of existingDeps) {
    if (!adj[dep.fromItemId]) adj[dep.fromItemId] = [];
    adj[dep.fromItemId].push(dep.toItemId);
  }
  if (!adj[fromItemId]) adj[fromItemId] = [];
  adj[fromItemId].push(toItemId);

  const visited = new Set();
  const queue = [toItemId];
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === fromItemId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    for (const s of adj[current] || []) {
      if (!visited.has(s)) queue.push(s);
    }
  }
  return false;
};

// Forward pass + backward pass + float + isCritical.
// Returns a NEW items array (originals not mutated).
export function runCPM(rawItems, rawDeps) {
  const items = (rawItems || []).map(cloneItem);
  const deps = rawDeps || [];
  if (items.length === 0) return [];

  const itemMap = {};
  for (const it of items) itemMap[it.id] = it;

  const adj = {};
  const predecessors = {};
  const inDegree = {};
  for (const it of items) {
    adj[it.id] = [];
    predecessors[it.id] = [];
    inDegree[it.id] = 0;
  }
  for (const dep of deps) {
    if (!itemMap[dep.fromItemId] || !itemMap[dep.toItemId]) continue;
    adj[dep.fromItemId].push(dep.toItemId);
    predecessors[dep.toItemId].push({
      fromId: dep.fromItemId,
      type: dep.type || 'FS',
      lagDays: dep.lagDays || 0,
    });
    inDegree[dep.toItemId] = (inDegree[dep.toItemId] || 0) + 1;
  }

  const queue = [];
  for (const it of items) if (inDegree[it.id] === 0) queue.push(it.id);
  const sorted = [];
  while (queue.length > 0) {
    const current = queue.shift();
    sorted.push(current);
    for (const succ of adj[current]) {
      inDegree[succ]--;
      if (inDegree[succ] === 0) queue.push(succ);
    }
  }
  if (sorted.length !== items.length) {
    throw new Error('Circular dependency detected. Remove a dependency to fix this.');
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Forward pass — phases are anchors and not shifted.
  for (const id of sorted) {
    const item = itemMap[id];
    const preds = predecessors[id];
    if (preds.length === 0) continue;
    if (item.type === 'phase') continue;

    let earliestStart = null;
    for (const pred of preds) {
      const predItem = itemMap[pred.fromId];
      const lagMs = (pred.lagDays || 0) * MS_PER_DAY;
      const delayMs = (predItem.delayDays || 0) * MS_PER_DAY;

      let critSlipMs = 0;
      if ((predItem.isCritical || predItem.isManualCritical) && predItem.status !== 'complete') {
        const predEnd = predItem.endDate || predItem.startDate;
        if (predEnd && today > predEnd) critSlipMs = today.getTime() - predEnd.getTime();
      }

      let constraintDate;
      switch (pred.type) {
        case 'FS':
          constraintDate = new Date((predItem.endDate || predItem.startDate).getTime() + lagMs + delayMs + critSlipMs);
          break;
        case 'SS':
          constraintDate = new Date(predItem.startDate.getTime() + lagMs + delayMs + critSlipMs);
          break;
        case 'FF': {
          const predEnd = predItem.endDate || predItem.startDate;
          const requiredEnd = new Date(predEnd.getTime() + lagMs + delayMs + critSlipMs);
          if (item.endDate) {
            const duration = item.endDate.getTime() - item.startDate.getTime();
            constraintDate = new Date(requiredEnd.getTime() - duration);
          } else {
            constraintDate = requiredEnd;
          }
          break;
        }
        case 'SF': {
          const requiredEnd = new Date(predItem.startDate.getTime() + lagMs + delayMs + critSlipMs);
          if (item.endDate) {
            const duration = item.endDate.getTime() - item.startDate.getTime();
            constraintDate = new Date(requiredEnd.getTime() - duration);
          } else {
            constraintDate = requiredEnd;
          }
          break;
        }
        default:
          constraintDate = null;
      }
      if (constraintDate && (!earliestStart || constraintDate > earliestStart)) {
        earliestStart = constraintDate;
      }
    }

    if (earliestStart && earliestStart > item.startDate) {
      if (item.endDate) {
        const duration = item.endDate.getTime() - item.startDate.getTime();
        item.endDate = new Date(earliestStart.getTime() + duration);
      }
      item.startDate = earliestStart;
    }
  }

  // ES / EF.
  for (const id of sorted) {
    const item = itemMap[id];
    item.earlyStart = new Date(item.startDate);
    item.earlyFinish = item.endDate ? new Date(item.endDate) : new Date(item.startDate);
  }

  // Project end.
  let projectEnd = new Date(0);
  for (const it of items) {
    const ef = itemMap[it.id].earlyFinish;
    if (ef > projectEnd) projectEnd = new Date(ef);
  }

  // Successor map for backward pass.
  const successors = {};
  for (const id of sorted) successors[id] = [];
  for (const dep of deps) {
    if (!itemMap[dep.fromItemId] || !itemMap[dep.toItemId]) continue;
    successors[dep.fromItemId].push({
      toId: dep.toItemId,
      type: dep.type || 'FS',
      lagDays: dep.lagDays || 0,
    });
  }

  // Backward pass.
  for (let i = sorted.length - 1; i >= 0; i--) {
    const id = sorted[i];
    const item = itemMap[id];
    const succs = successors[id];

    if (succs.length === 0) {
      item.lateFinish = new Date(projectEnd);
    } else {
      let latestFinish = null;
      for (const succ of succs) {
        const succItem = itemMap[succ.toId];
        const lagMs = (succ.lagDays || 0) * MS_PER_DAY;
        let constraintLF;
        switch (succ.type) {
          case 'FS':
            constraintLF = new Date(succItem.lateStart.getTime() - lagMs);
            break;
          case 'SS':
            constraintLF = new Date(
              succItem.lateStart.getTime() - lagMs +
                (item.earlyFinish.getTime() - item.earlyStart.getTime())
            );
            break;
          case 'FF':
            constraintLF = new Date(succItem.lateFinish.getTime() - lagMs);
            break;
          case 'SF':
            constraintLF = new Date(
              succItem.lateFinish.getTime() - lagMs +
                (item.earlyFinish.getTime() - item.earlyStart.getTime())
            );
            break;
          default:
            constraintLF = new Date(projectEnd);
        }
        if (!latestFinish || constraintLF < latestFinish) latestFinish = constraintLF;
      }
      item.lateFinish = latestFinish || new Date(projectEnd);
    }

    const duration = item.earlyFinish.getTime() - item.earlyStart.getTime();
    item.lateStart = new Date(item.lateFinish.getTime() - duration);
  }

  // Float + critical.
  for (const id of sorted) {
    const item = itemMap[id];
    item.totalFloat = (item.lateStart.getTime() - item.earlyStart.getTime()) / MS_PER_DAY;

    const succs = successors[id];
    if (succs.length === 0) {
      item.freeFloat = (projectEnd.getTime() - item.earlyFinish.getTime()) / MS_PER_DAY;
    } else {
      let minSuccES = Infinity;
      for (const succ of succs) {
        const succItem = itemMap[succ.toId];
        const lagMs = (succ.lagDays || 0) * MS_PER_DAY;
        const succES = succItem.earlyStart.getTime() - lagMs;
        if (succES < minSuccES) minSuccES = succES;
      }
      item.freeFloat = (minSuccES - item.earlyFinish.getTime()) / MS_PER_DAY;
    }

    item.totalFloat = Math.round(item.totalFloat * 10) / 10;
    item.freeFloat = Math.round(item.freeFloat * 10) / 10;
    item.isCritical = item.totalFloat <= 0.5;
  }

  // Phase rollup of critical flag.
  const phases = items.filter((i) => i.type === 'phase');
  for (const phase of phases) {
    const children = items.filter((c) => c.parentId === phase.id);
    const hasCriticalChild = children.some(
      (c) => itemMap[c.id].isCritical || itemMap[c.id].isManualCritical
    );
    if (hasCriticalChild) {
      itemMap[phase.id].isCritical = true;
      itemMap[phase.id].totalFloat = 0;
      itemMap[phase.id].freeFloat = 0;
    }
  }

  return items;
}

// Returns a Set of item ids that should be marked manual-critical when
// rootId is toggled on. BFS through dependency successors + parent/child phase chain.
export function propagateManualCritical(rawItems, rawDeps, rootId) {
  const items = rawItems || [];
  const deps = rawDeps || [];
  const { itemMap, adj, childrenOf } = buildGraphMaps(items, deps);
  if (!itemMap[rootId]) return new Set();

  const toMark = new Set([rootId]);
  const queue = [...(adj[rootId] || [])];
  const visited = new Set([rootId]);

  if (itemMap[rootId].type === 'phase' && childrenOf[rootId]) {
    for (const childId of childrenOf[rootId]) if (!visited.has(childId)) queue.push(childId);
  }

  while (queue.length > 0) {
    const id = queue.shift();
    if (visited.has(id)) continue;
    visited.add(id);
    toMark.add(id);

    if (itemMap[id]?.type === 'phase' && childrenOf[id]) {
      for (const childId of childrenOf[id]) if (!visited.has(childId)) queue.push(childId);
    }
    for (const succId of adj[id] || []) if (!visited.has(succId)) queue.push(succId);
  }

  for (const id of [...toMark]) {
    const item = itemMap[id];
    if (item && item.parentId && itemMap[item.parentId]) toMark.add(item.parentId);
  }

  return toMark;
}

// Compares current items to a baseline snapshot. Returns variance entries
// for items present in both, with day deltas for start and finish.
export function compareBaseline(rawItems, baselineItems) {
  const items = rawItems || [];
  const baseline = baselineItems || [];
  const baseMap = {};
  for (const b of baseline) {
    const key = b.ganttItemId ?? b.id;
    baseMap[key] = b;
  }

  const variance = [];
  for (const it of items) {
    const base = baseMap[it.id];
    if (!base) continue;

    const itStart = toDate(it.startDate);
    const itEnd = toDate(it.endDate);
    const baseStart = toDate(base.startDate);
    const baseEnd = toDate(base.endDate);

    const startVarDays =
      itStart && baseStart
        ? Math.round((itStart.getTime() - baseStart.getTime()) / MS_PER_DAY)
        : 0;
    const finishVarDays =
      itEnd && baseEnd
        ? Math.round((itEnd.getTime() - baseEnd.getTime()) / MS_PER_DAY)
        : 0;

    variance.push({
      id: it.id,
      name: it.name,
      currentStart: itStart,
      currentEnd: itEnd,
      baselineStart: baseStart,
      baselineEnd: baseEnd,
      startVarianceDays: startVarDays,
      finishVarianceDays: finishVarDays,
      slipped: startVarDays > 0 || finishVarDays > 0,
    });
  }
  return variance;
}

// Rolls each phase's start/end to encompass its children, and progress to
// the average of children. Returns a new items array.
export function recalcParents(rawItems) {
  const items = (rawItems || []).map(cloneItem);
  const phases = items.filter((i) => i.type === 'phase');

  for (const phase of phases) {
    const children = items.filter((c) => c.parentId === phase.id);
    if (children.length === 0) continue;

    const startTimes = children.map((c) => (c.startDate ? c.startDate.getTime() : null)).filter((v) => v != null);
    const endTimes = children
      .map((c) => (c.endDate ? c.endDate.getTime() : c.startDate ? c.startDate.getTime() : null))
      .filter((v) => v != null);
    if (startTimes.length === 0) continue;

    const minStart = new Date(Math.min(...startTimes));
    const maxEnd = endTimes.length > 0 ? new Date(Math.max(...endTimes)) : null;

    phase.startDate = minStart;
    if (maxEnd) phase.endDate = maxEnd;

    const progresses = children.map((c) => c.progress || 0);
    if (progresses.length > 0) {
      phase.progress = Math.round(progresses.reduce((a, b) => a + b, 0) / progresses.length);
    }
  }
  return items;
}

export { wouldCreateCycle };

// Inline self-test — A -> B -> C, FS, no lag, each 5-day duration starting 2026-01-01.
export function __test__() {
  const d = (s) => new Date(s);
  const items = [
    { id: 1, type: 'task', name: 'A', startDate: d('2026-01-01'), endDate: d('2026-01-06') },
    { id: 2, type: 'task', name: 'B', startDate: d('2026-01-01'), endDate: d('2026-01-06') },
    { id: 3, type: 'task', name: 'C', startDate: d('2026-01-01'), endDate: d('2026-01-06') },
  ];
  const deps = [
    { fromItemId: 1, toItemId: 2, type: 'FS', lagDays: 0 },
    { fromItemId: 2, toItemId: 3, type: 'FS', lagDays: 0 },
  ];
  const out = runCPM(items, deps);
  const byId = Object.fromEntries(out.map((x) => [x.id, x]));

  const aOk = byId[1].earlyStart.toISOString().startsWith('2026-01-01');
  const bOk = byId[2].earlyStart.getTime() === d('2026-01-06').getTime();
  const cOk = byId[3].earlyStart.getTime() === d('2026-01-11').getTime();
  const allCritical = out.every((x) => x.isCritical === true);
  const aFloatZero = byId[1].totalFloat === 0;

  const pass = aOk && bOk && cOk && allCritical && aFloatZero;
  return {
    pass,
    detail: {
      aEarlyStart: byId[1].earlyStart.toISOString(),
      bEarlyStart: byId[2].earlyStart.toISOString(),
      cEarlyStart: byId[3].earlyStart.toISOString(),
      aTotalFloat: byId[1].totalFloat,
      bTotalFloat: byId[2].totalFloat,
      cTotalFloat: byId[3].totalFloat,
      criticality: out.map((x) => ({ id: x.id, isCritical: x.isCritical })),
    },
  };
}
