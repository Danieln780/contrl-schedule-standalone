// =============================================================
// GanttDependencyArrows.jsx — SVG dependency arrow overlay
// =============================================================
// Renders paths between connected items using Manhattan routing
// (horizontal and vertical segments only, no diagonals).
//
// KEY DESIGN: For FS (Finish-to-Start) dependencies, the arrow
// exits the right edge of the source bar, jogs right, then
// drops/rises vertically to the target bar's left edge.
// It never loops below both bars — it takes the shortest
// clean orthogonal path.
// =============================================================

import React from 'react';
import { GANTT_COLORS } from './ganttStyles';
import { ROW_HEIGHT, HEADER_HEIGHT, dateToX } from './ganttUtils';

export default function GanttDependencyArrows({
  dependencies, visibleItems, dateRange, dayWidth,
}) {
  if (dependencies.length === 0 || visibleItems.length === 0) return null;

  // Build a lookup: itemId → { left, right, centerY, top, bottom }
  const itemPositions = {};
  visibleItems.forEach((item, idx) => {
    const startX = dateToX(new Date(item.startDate), dateRange.start, dayWidth);
    const endX = item.endDate
      ? dateToX(new Date(item.endDate), dateRange.start, dayWidth)
      : startX;
    const y = HEADER_HEIGHT + idx * ROW_HEIGHT;

    itemPositions[item.id] = {
      left: startX,
      right: Math.max(endX, startX + 4), // minimum 4px wide
      centerY: y + ROW_HEIGHT / 2,
      top: y,
      bottom: y + ROW_HEIGHT,
    };
  });

  return (
    <g className="gantt-dependency-arrows">
      {dependencies.map((dep) => {
        const from = itemPositions[dep.fromItemId];
        const to = itemPositions[dep.toItemId];

        // Skip if either item is not currently visible (collapsed)
        if (!from || !to) return null;

        const path = computeArrowPath(from, to, dep.type);
        if (!path) return null;

        return (
          <path
            key={dep.id}
            d={path}
            stroke={GANTT_COLORS.depArrow}
            strokeWidth={1.5}
            fill="none"
            markerEnd="url(#gantt-arrowhead)"
          />
        );
      })}
    </g>
  );
}

// =============================================================
// Manhattan routing for dependency arrows
// =============================================================
function computeArrowPath(from, to, depType) {
  const GAP = 14; // pixel gap between bar edge and arrow bend

  let exitX, exitY, entryX, entryY;

  switch (depType) {
    case 'FS': // Finish-to-Start
      exitX = from.right;
      exitY = from.centerY;
      entryX = to.left;
      entryY = to.centerY;
      break;
    case 'SS': // Start-to-Start
      exitX = from.left;
      exitY = from.centerY;
      entryX = to.left;
      entryY = to.centerY;
      break;
    case 'FF': // Finish-to-Finish
      exitX = from.right;
      exitY = from.centerY;
      entryX = to.right;
      entryY = to.centerY;
      break;
    case 'SF': // Start-to-Finish
      exitX = from.left;
      exitY = from.centerY;
      entryX = to.right;
      entryY = to.centerY;
      break;
    default:
      return null;
  }

  // ── FS routing (most common) ─────────────────────────────
  if (depType === 'FS') {
    if (entryX > exitX + GAP * 2) {
      const midX = (exitX + entryX) / 2;
      return `M ${exitX} ${exitY} H ${midX} V ${entryY} H ${entryX}`;
    } else {
      const jogX = Math.max(exitX, entryX) + GAP;
      return `M ${exitX} ${exitY} H ${jogX} V ${entryY} H ${entryX}`;
    }
  }

  if (depType === 'FF') {
    const farRight = Math.max(exitX, entryX) + GAP;
    return `M ${exitX} ${exitY} H ${farRight} V ${entryY} H ${entryX}`;
  }

  if (depType === 'SS') {
    const farLeft = Math.min(exitX, entryX) - GAP;
    return `M ${exitX} ${exitY} H ${farLeft} V ${entryY} H ${entryX}`;
  }

  if (depType === 'SF') {
    if (exitX < entryX - GAP * 2) {
      const midX = (exitX + entryX) / 2;
      return `M ${exitX} ${exitY} H ${midX} V ${entryY} H ${entryX}`;
    } else {
      const jogX = Math.min(exitX, entryX) - GAP;
      return `M ${exitX} ${exitY} H ${jogX} V ${entryY} H ${entryX}`;
    }
  }

  return null;
}
