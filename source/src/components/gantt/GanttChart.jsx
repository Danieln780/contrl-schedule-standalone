// =============================================================
// GanttChart.jsx — SVG-based Gantt timeline visualization
// =============================================================
// Split-panel layout: HTML task tree (left, sticky) + SVG
// timeline (right, scrollable). Supports:
//   - Bar dragging (move, resize left/right) for date editing
//   - Dependency arrows between items
//   - Link mode: click connector circle on a bar to start
//     linking, click another bar to create a FS dependency
//   - Phase separator lines between top-level phases
//   - Critical path highlighting
//   - Baseline overlay
// =============================================================

import React, { useRef, useState, useCallback, useMemo, useEffect } from 'react';
import { gs, GANTT_COLORS } from './ganttStyles';
import {
  ROW_HEIGHT, HEADER_HEIGHT,
  dateToX, snapDate, generateTimeHeaders, computeSvgWidth,
  wouldCreateCycle, STATUS_BAR_COLORS,
  toInputDate, calcDuration, addDays,
  GANTT_STATUSES, STATUS_BADGE_COLORS,
} from './ganttUtils';
import GanttDependencyArrows from './GanttDependencyArrows';
import PredecessorModal from './PredecessorModal';
import { T } from '../../theme/tokens';

// ── Module-scope constants ──────────────────────────────────
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export default function GanttChart({ canEdit = true, gantt, styleOverride }) {
  const {
    visibleItems, items, dateRange, dayWidth, zoom, dependencies,
    expandedIds, toggleExpand, selectedId, setSelectedId,
    updateItem, deleteItem, createDep, deleteDep, reorder,
    zoomIn, zoomOut, showCriticalPath,
    showBaseline, baselineItems,
    toggleManualCritical,
  } = gantt;

  const svgRef = useRef(null);
  const chartScrollerRef = useRef(null);

  // ── Drag state (bar move/resize) ───────────────────────────
  const [drag, setDrag] = useState(null);

  // ── Link mode state (dependency creation) ──────────────────
  const [linkFrom, setLinkFrom] = useState(null);
  const [linkMouse, setLinkMouse] = useState(null);

  // ── Bar edit popover state (double-click to edit) ──────────
  const [popover, setPopover] = useState(null);

  // ── Predecessor modal state (opened from bar popover) ─────
  const [predModalItemId, setPredModalItemId] = useState(null);
  const predModalItem = predModalItemId ? items.find(i => i.id === predModalItemId) : null;

  // ── Row drag reorder state (drag tasks up/down) ────────────
  const [rowDragId, setRowDragId] = useState(null);
  const [rowDragOverId, setRowDragOverId] = useState(null);
  const rowDragRef = useRef(null);

  const handleRowDragStart = useCallback((e, itemId) => {
    setRowDragId(itemId);
    rowDragRef.current = itemId;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', itemId.toString());
    if (e.target) e.target.style.opacity = '0.5';
  }, []);

  const handleRowDragOver = useCallback((e, itemId) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (rowDragRef.current !== itemId) {
      setRowDragOverId(itemId);
    }
  }, []);

  const handleRowDragEnd = useCallback((e) => {
    if (e?.target) e.target.style.opacity = '1';
    setRowDragId(null);
    setRowDragOverId(null);
  }, []);

  const handleRowDrop = useCallback(async (e, targetId) => {
    e.preventDefault();
    const sourceId = rowDragRef.current;
    if (!sourceId || sourceId === targetId) {
      handleRowDragEnd(e);
      return;
    }

    const sourceItem = visibleItems.find(i => i.id === sourceId);
    const targetItem = visibleItems.find(i => i.id === targetId);

    if (!sourceItem || !targetItem) {
      handleRowDragEnd(e);
      return;
    }

    if (sourceItem.parentId !== targetItem.parentId) {
      handleRowDragEnd(e);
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
      console.error('Reorder failed:', err);
    }
    handleRowDragEnd(e);
  }, [visibleItems, reorder, handleRowDragEnd]);

  // ── Dimensions ─────────────────────────────────────────────
  const svgWidth = computeSvgWidth(dateRange.start, dateRange.end, dayWidth);
  const bodyHeight = visibleItems.length * ROW_HEIGHT;
  const totalHeight = HEADER_HEIGHT + bodyHeight;

  // ── Time headers ───────────────────────────────────────────
  const { topLabels, bottomLabels } = generateTimeHeaders(
    dateRange.start, dateRange.end, dayWidth
  );

  // ── Today marker position ──────────────────────────────────
  const todayX = dateToX(new Date(), dateRange.start, dayWidth);

  // ── Phase separator indices ────────────────────────────────
  const phaseSeparators = useMemo(() => {
    const separators = [];
    for (let i = 0; i < visibleItems.length; i++) {
      const item = visibleItems[i];
      if (item.indent === 0 && item.type === 'phase' && i > 0) {
        separators.push(i);
      }
    }
    return separators;
  }, [visibleItems]);

  // ── Render helper ──────────────────────────────────────────
  const getBarPos = useCallback((item, rowIndex) => {
    let start = item.startDate ? new Date(item.startDate) : new Date();
    let end = item.endDate ? new Date(item.endDate) : null;

    if (drag && drag.itemId === item.id && drag.previewStart) {
      start = drag.previewStart;
      end = drag.previewEnd;
    }

    const x = dateToX(start, dateRange.start, dayWidth);
    const y = HEADER_HEIGHT + rowIndex * ROW_HEIGHT;
    const w = end ? dateToX(end, dateRange.start, dayWidth) - x : 0;

    return { x, y, w, start, end };
  }, [drag, dateRange, dayWidth]);

  // ── Get SVG-local coordinates from mouse event ─────────────
  const getSvgCoords = useCallback((e) => {
    if (!svgRef.current) return { x: 0, y: 0 };
    const svgRect = svgRef.current.getBoundingClientRect();
    return {
      x: e.clientX - svgRect.left + svgRef.current.parentElement.scrollLeft,
      y: e.clientY - svgRect.top + svgRef.current.parentElement.scrollTop,
    };
  }, []);

  // ── Bar Drag handlers ──────────────────────────────────────
  const handleMouseDown = useCallback((e, itemId, mode) => {
    if (!canEdit || linkFrom) return;
    e.stopPropagation();
    const item = visibleItems.find(i => i.id === itemId);
    if (!item) return;

    const coords = getSvgCoords(e);
    setDrag({
      itemId,
      mode,
      startX: coords.x,
      origStart: new Date(item.startDate),
      origEnd: item.endDate ? new Date(item.endDate) : null,
    });
  }, [canEdit, visibleItems, linkFrom, getSvgCoords]);

  const handleMouseMove = useCallback((e) => {
    if (linkFrom) {
      const coords = getSvgCoords(e);
      setLinkMouse(coords);
      return;
    }

    if (!drag) return;
    const coords = getSvgCoords(e);
    const deltaX = coords.x - drag.startX;
    const deltaDays = deltaX / dayWidth;

    let newStart = drag.origStart;
    let newEnd = drag.origEnd;

    if (drag.mode === 'move') {
      newStart = new Date(drag.origStart.getTime() + deltaDays * MS_PER_DAY);
      if (drag.origEnd) {
        newEnd = new Date(drag.origEnd.getTime() + deltaDays * MS_PER_DAY);
      }
    } else if (drag.mode === 'resizeLeft') {
      newStart = new Date(drag.origStart.getTime() + deltaDays * MS_PER_DAY);
      if (drag.origEnd && newStart >= drag.origEnd) {
        newStart = new Date(drag.origEnd.getTime() - MS_PER_DAY);
      }
    } else if (drag.mode === 'resizeRight') {
      newEnd = new Date(drag.origEnd.getTime() + deltaDays * MS_PER_DAY);
      if (newEnd <= drag.origStart) {
        newEnd = new Date(drag.origStart.getTime() + MS_PER_DAY);
      }
    }

    newStart = snapDate(newStart, zoom);
    if (newEnd) newEnd = snapDate(newEnd, zoom);

    setDrag(prev => ({ ...prev, previewStart: newStart, previewEnd: newEnd }));
  }, [drag, dayWidth, zoom, linkFrom, getSvgCoords]);

  const handleMouseUp = useCallback(async () => {
    if (linkFrom) return;

    if (!drag || (!drag.previewStart && !drag.previewEnd)) {
      setDrag(null);
      return;
    }

    try {
      const data = {};
      if (drag.previewStart) data.startDate = drag.previewStart.toISOString();
      if (drag.previewEnd) data.endDate = drag.previewEnd.toISOString();
      await updateItem(drag.itemId, data);
    } catch (err) {
      console.error('Drag update failed:', err);
    }
    setDrag(null);
  }, [drag, updateItem, linkFrom]);

  // ── Link Mode handlers ─────────────────────────────────────

  const startLink = useCallback((e, itemId) => {
    e.stopPropagation();
    const item = visibleItems.find(i => i.id === itemId);
    if (!item) return;

    const idx = visibleItems.indexOf(item);
    const pos = getBarPos(item, idx);
    const endX = item.endDate
      ? dateToX(new Date(item.endDate), dateRange.start, dayWidth)
      : pos.x;

    setLinkFrom({
      itemId,
      x: Math.max(endX, pos.x + 4),
      y: pos.y + ROW_HEIGHT / 2,
    });
    setLinkMouse(null);
  }, [visibleItems, dateRange, dayWidth, getBarPos]);

  const completeLink = useCallback(async (e, targetId) => {
    if (!linkFrom || linkFrom.itemId === targetId) {
      setLinkFrom(null);
      setLinkMouse(null);
      return;
    }

    if (wouldCreateCycle(dependencies, linkFrom.itemId, targetId)) {
      alert('Cannot create this dependency — it would create a circular reference.');
      setLinkFrom(null);
      setLinkMouse(null);
      return;
    }

    try {
      await createDep({
        fromItemId: linkFrom.itemId,
        toItemId: targetId,
        type: 'FS',
      });
    } catch (err) {
      alert('Link failed: ' + (err.message || String(err)));
    }

    setLinkFrom(null);
    setLinkMouse(null);
  }, [linkFrom, dependencies, createDep]);

  const handleSvgClick = useCallback(() => {
    if (linkFrom) {
      setLinkFrom(null);
      setLinkMouse(null);
    }
    if (popover) setPopover(null);
  }, [linkFrom, popover]);

  // ── Double-click handler: open edit popover ─────────────────
  const handleBarDoubleClick = useCallback((e, item) => {
    if (!canEdit || linkFrom) return;
    e.stopPropagation();

    const wrapperRect = chartScrollerRef.current?.getBoundingClientRect();
    if (!wrapperRect) return;

    setPopover({
      item,
      screenX: e.clientX - wrapperRect.left + (chartScrollerRef.current?.scrollLeft || 0),
      screenY: e.clientY - wrapperRect.top + (chartScrollerRef.current?.scrollTop || 0),
    });
  }, [canEdit, linkFrom]);

  // ── Delete key handler (when an item is selected) ────────────
  useEffect(() => {
    const handleKeyDown = async (e) => {
      if (e.key !== 'Delete') return;
      if (!canEdit || !selectedId) return;

      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      e.preventDefault();

      const item = items.find(i => i.id === selectedId);
      if (!item) return;

      if (item.type === 'phase') {
        const children = items.filter(i => i.parentId === item.id);
        const msg = children.length > 0
          ? `Delete phase "${item.name}" and its ${children.length} subtask(s)?\nAll dependencies will also be removed.`
          : `Delete phase "${item.name}"?\nAll dependencies will also be removed.`;
        if (!window.confirm(msg)) return;
      }

      try {
        await deleteItem(selectedId);
      } catch (err) {
        console.error('Delete failed:', err);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [canEdit, selectedId, items, deleteItem]);

  // ── Extracted SVG render helpers ──────────────────────────
  const renderBaselineOverlay = (item, blMap, pos, barY, barH, minBarWidth) => {
    const bl = blMap[item.id];
    if (!bl?.startDate) return null;
    const blX = dateToX(new Date(bl.startDate), dateRange.start, dayWidth);
    const blEnd = bl.endDate ? dateToX(new Date(bl.endDate), dateRange.start, dayWidth) : blX;
    const blW = Math.max(blEnd - blX, 4);
    const blY = barY + barH + 1;
    const blH = 4;

    const liveStart = new Date(item.startDate).getTime();
    const baseStart = new Date(bl.startDate).getTime();
    const varianceDays = Math.round((liveStart - baseStart) / MS_PER_DAY);

    return (
      <g style={{ pointerEvents: 'none' }}>
        <rect x={blX} y={blY} width={blW} height={blH} rx={2} fill="#888" opacity={0.5} />
        {varianceDays !== 0 && minBarWidth > 30 && (
          <text
            x={pos.x + minBarWidth + 4}
            y={barY + barH / 2 + 4}
            fontSize={9} fontWeight={700}
            fill={varianceDays > 0 ? '#E74C3C' : '#27AE60'}
            fontFamily="inherit"
          >
            {varianceDays > 0 ? '+' : ''}{varianceDays}d
          </text>
        )}
      </g>
    );
  };

  const renderDelayIndicator = (item, ganttItems, pos, barY, barH, minBarWidth) => {
    let displayDelay = item.delayDays || 0;
    if (item.type === 'phase') {
      const children = ganttItems.filter(i => i.parentId === item.id);
      const childDelay = children.reduce((sum, c) => sum + (c.delayDays || 0), 0);
      displayDelay = (item.delayDays || 0) + childDelay;
    }
    if (displayDelay <= 0) return null;

    const delayW = displayDelay * dayWidth;
    const delayX = pos.x + minBarWidth;

    return (
      <g style={{ pointerEvents: 'none' }}>
        <rect
          x={delayX} y={barY} width={delayW} height={barH}
          rx={3} fill="url(#delay-hatch)"
        />
        {delayW > 20 && (
          <text
            x={delayX + delayW / 2} y={barY + barH / 2 + 4}
            fontSize={9} fontWeight={700} fill="#FFF"
            textAnchor="middle" fontFamily="inherit"
          >
            +{displayDelay}d
          </text>
        )}
      </g>
    );
  };

  return (
    <div style={{ ...gs.chartWrapper, ...styleOverride }}>
      {/* Link mode indicator */}
      {linkFrom && (
        <div style={{
          padding: '6px 14px',
          background: GANTT_COLORS.linkModeHighlight,
          color: '#000',
          fontSize: 12,
          fontWeight: 700,
          textAlign: 'center',
        }}>
          Link Mode: Click a target bar to create a dependency. Click empty space to cancel.
        </div>
      )}

      <div
        ref={chartScrollerRef}
        style={{ ...gs.chartScroller, position: 'relative' }}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => { handleMouseUp(); if (linkFrom) { setLinkFrom(null); setLinkMouse(null); } }}
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            if (e.deltaY < 0) zoomIn();
            else zoomOut();
          }
        }}
      >
        {/* ── Left Panel: Task Tree ───────────────────── */}
        <div style={gs.leftPanel}>
          <div style={gs.leftHeader}>Task Name</div>
          {visibleItems.map((item, idx) => {
            const isSelected = selectedId === item.id;
            const hasChildren = item.children && item.children.length > 0;
            const isExpanded = expandedIds.has(item.id);
            const indent = (item.indent || 0) * 16;
            const isLinkSource = linkFrom && linkFrom.itemId === item.id;
            const hasSeparator = phaseSeparators.includes(idx);
            const leftCpDimmed = showCriticalPath && !(item.isCritical || item.isManualCritical);
            const isDragOver = rowDragOverId === item.id && rowDragId !== item.id;

            return (
              <div
                key={item.id}
                draggable={canEdit}
                onDragStart={e => handleRowDragStart(e, item.id)}
                onDragOver={e => handleRowDragOver(e, item.id)}
                onDragEnd={handleRowDragEnd}
                onDrop={e => handleRowDrop(e, item.id)}
                style={{
                  ...gs.leftRow,
                  ...(isSelected ? gs.leftRowSelected : {}),
                  ...(isLinkSource ? { background: 'rgba(239,255,85,0.25)' } : {}),
                  ...(leftCpDimmed ? { opacity: 0.35 } : {}),
                  ...(hasSeparator ? {
                    borderTop: `2.5px solid ${T.border}`,
                    marginTop: 2,
                  } : {}),
                  ...(isDragOver ? {
                    borderTop: `2px solid ${T.accentPrimary}`,
                    marginTop: -1,
                  } : {}),
                  paddingLeft: canEdit ? 4 + indent : 8 + indent,
                }}
                onClick={() => setSelectedId(item.id)}
              >
                {canEdit && (
                  <span
                    style={{
                      cursor: 'grab', fontSize: 10, color: T.textMuted,
                      padding: '0 3px', flexShrink: 0, userSelect: 'none',
                      opacity: 0.5,
                    }}
                    title="Drag to reorder"
                    onMouseDown={e => e.stopPropagation()}
                  >
                    ⠿
                  </span>
                )}

                {hasChildren ? (
                  <button
                    style={gs.expandBtn}
                    onClick={(e) => { e.stopPropagation(); toggleExpand(item.id); }}
                  >
                    {isExpanded ? '▾' : '▸'}
                  </button>
                ) : (
                  <span style={{ width: 20, flexShrink: 0 }} />
                )}

                {item.type === 'milestone' && (
                  <span style={{ color: GANTT_COLORS.milestoneShape, marginRight: 4, fontSize: 10 }}>◆</span>
                )}

                <span style={{
                  ...gs.itemName,
                  ...(item.type === 'phase' ? gs.phaseLabel : {}),
                  ...(item.type === 'subtask' ? gs.subtaskLabel : {}),
                  ...(item.type === 'milestone' ? gs.milestoneLabel : {}),
                }}>
                  {item.name}
                </span>
              </div>
            );
          })}
        </div>

        {/* ── Right Panel: SVG Timeline ───────────────── */}
        <div style={gs.rightPanel}>
          <svg
            ref={svgRef}
            width={svgWidth}
            height={totalHeight}
            style={{
              display: 'block',
              cursor: linkFrom ? 'crosshair' : drag ? 'grabbing' : 'default',
            }}
            onClick={handleSvgClick}
          >
            <defs>
              <marker id="gantt-arrowhead" markerWidth="8" markerHeight="6" refX="8" refY="3" orient="auto">
                <polygon points="0 0, 8 3, 0 6" fill={GANTT_COLORS.depArrow} />
              </marker>
              <marker id="gantt-link-arrowhead" markerWidth="8" markerHeight="6" refX="8" refY="3" orient="auto">
                <polygon points="0 0, 8 3, 0 6" fill={GANTT_COLORS.linkModeHighlight} />
              </marker>
              <pattern id="delay-hatch" width="6" height="6" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
                <rect width="6" height="6" fill="#E74C3C" opacity="0.7" />
                <line x1="0" y1="0" x2="0" y2="6" stroke="#C0392B" strokeWidth="2" />
              </pattern>
            </defs>

            {/* ── Time Header Background ──────────────── */}
            <rect x={0} y={0} width={svgWidth} height={HEADER_HEIGHT} fill={GANTT_COLORS.headerBg} />

            {topLabels.map((label, i) => (
              <g key={`top-${i}`}>
                <line x1={label.x} y1={0} x2={label.x} y2={HEADER_HEIGHT} stroke={T.border} strokeWidth={1} />
                <text x={label.x + label.width / 2} y={18} textAnchor="middle" fontSize={11} fontWeight={700} fill={T.textSecondary} fontFamily="inherit">
                  {label.text}
                </text>
              </g>
            ))}

            {bottomLabels.map((label, i) => (
              <g key={`bot-${i}`}>
                {label.isWeekend && (
                  <rect x={label.x} y={HEADER_HEIGHT} width={label.width} height={bodyHeight} fill={GANTT_COLORS.weekendBg} />
                )}
                <text x={label.x + label.width / 2} y={40} textAnchor="middle" fontSize={10} fill={label.isWeekend ? T.textMuted : T.textSecondary} fontFamily="inherit">
                  {label.text}
                </text>
              </g>
            ))}

            <line x1={0} y1={HEADER_HEIGHT} x2={svgWidth} y2={HEADER_HEIGHT} stroke={T.border} strokeWidth={1} />

            {/* ── Row grid lines ──────────────────────── */}
            {visibleItems.map((_, idx) => (
              <line key={`grid-${idx}`} x1={0} y1={HEADER_HEIGHT + (idx + 1) * ROW_HEIGHT} x2={svgWidth} y2={HEADER_HEIGHT + (idx + 1) * ROW_HEIGHT} stroke={GANTT_COLORS.gridLine} strokeWidth={0.5} />
            ))}

            {/* ── Phase separator lines (bold) ─────────── */}
            {phaseSeparators.map(idx => {
              const y = HEADER_HEIGHT + idx * ROW_HEIGHT;
              return (
                <line
                  key={`phase-sep-${idx}`}
                  x1={0} y1={y} x2={svgWidth} y2={y}
                  stroke={T.border}
                  strokeWidth={2.5}
                />
              );
            })}

            {/* ── Today line ──────────────────────────── */}
            {todayX > 0 && todayX < svgWidth && (
              <line x1={todayX} y1={HEADER_HEIGHT} x2={todayX} y2={totalHeight} stroke={GANTT_COLORS.todayLine} strokeWidth={2} strokeDasharray="4,3" />
            )}

            {/* ── Bars and Milestones ─────────────────── */}
            {visibleItems.map((item, idx) => {
              const pos = getBarPos(item, idx);
              const isSelected = selectedId === item.id;
              const isDragging = drag && drag.itemId === item.id;
              const isLinkSource = linkFrom && linkFrom.itemId === item.id;

              const cpDimmed = showCriticalPath && !(item.isCritical || item.isManualCritical);

              if (item.type === 'milestone') {
                const cx = pos.x;
                const cy = pos.y + ROW_HEIGHT / 2;
                const msFill = isLinkSource
                  ? GANTT_COLORS.linkModeHighlight
                  : (showCriticalPath && (item.isCritical || item.isManualCritical))
                    ? GANTT_COLORS.criticalBar
                    : (STATUS_BAR_COLORS[item.status]?.bar || item.color || GANTT_COLORS.milestoneShape);
                return (
                  <g key={item.id}
                     onClick={(e) => {
                       e.stopPropagation();
                       if (linkFrom) { completeLink(e, item.id); }
                       else setSelectedId(item.id);
                     }}
                     onDoubleClick={(e) => handleBarDoubleClick(e, item)}
                     style={{ cursor: linkFrom ? 'crosshair' : 'pointer', opacity: cpDimmed ? 0.3 : 1 }}
                  >
                    <rect
                      x={cx - 7} y={cy - 7} width={14} height={14}
                      transform={`rotate(45, ${cx}, ${cy})`}
                      fill={msFill}
                      stroke={isSelected ? T.accentPrimary : 'none'}
                      strokeWidth={isSelected ? 2 : 0}
                    />
                    {canEdit && !linkFrom && (
                      <rect x={cx - 10} y={cy - 10} width={20} height={20} fill="transparent" style={{ cursor: 'grab' }} onMouseDown={(e) => handleMouseDown(e, item.id, 'move')} />
                    )}
                    {canEdit && !linkFrom && (
                      <circle
                        cx={cx + 14} cy={cy} r={5}
                        fill={T.accentPrimary} opacity={0}
                        style={{ cursor: 'crosshair' }}
                        onMouseEnter={(e) => e.target.setAttribute('opacity', '0.8')}
                        onMouseLeave={(e) => e.target.setAttribute('opacity', '0')}
                        onMouseDown={(e) => { e.stopPropagation(); startLink(e, item.id); }}
                      />
                    )}
                  </g>
                );
              }

              // Phase or Subtask bar
              const barY = item.type === 'phase' ? pos.y + 6 : pos.y + 10;
              const barH = item.type === 'phase' ? ROW_HEIGHT - 12 : ROW_HEIGHT - 20;

              const statusColors = STATUS_BAR_COLORS[item.status] || null;
              const defaultColor = item.color || (item.type === 'phase' ? GANTT_COLORS.phaseBar : GANTT_COLORS.subtaskBar);
              const barColor = isLinkSource
                ? GANTT_COLORS.linkModeHighlight
                : (showCriticalPath && (item.isCritical || item.isManualCritical))
                  ? GANTT_COLORS.criticalBar
                  : (statusColors ? statusColors.bar : defaultColor);
              const barOpacity = statusColors ? statusColors.barOpacity : (item.type === 'phase' ? 0.85 : 0.7);
              const minBarWidth = Math.max(pos.w, 4);

              return (
                <g key={item.id}
                   onClick={(e) => {
                     e.stopPropagation();
                     if (linkFrom) { completeLink(e, item.id); }
                     else setSelectedId(item.id);
                   }}
                   onDoubleClick={(e) => handleBarDoubleClick(e, item)}
                   style={{ cursor: linkFrom ? 'crosshair' : 'pointer', opacity: cpDimmed ? 0.3 : 1 }}
                >
                  {isSelected && (
                    <rect x={0} y={pos.y} width={svgWidth} height={ROW_HEIGHT} fill={GANTT_COLORS.selectedRowBg} />
                  )}

                  <rect
                    x={pos.x} y={barY} width={minBarWidth} height={barH}
                    rx={3}
                    fill={barColor}
                    opacity={isDragging ? 0.5 : barOpacity}
                    stroke={isSelected ? T.accentPrimary : 'none'}
                    strokeWidth={isSelected ? 1.5 : 0}
                  />

                  {item.progress > 0 && pos.w > 0 && (
                    <rect x={pos.x} y={barY} width={minBarWidth * (item.progress / 100)} height={barH} rx={3} fill={GANTT_COLORS.progressFill} opacity={0.35} />
                  )}

                  {showBaseline && baselineItems[item.id] && renderBaselineOverlay(item, baselineItems, pos, barY, barH, minBarWidth)}

                  {isDragging && drag.previewStart && (
                    <rect
                      x={dateToX(drag.previewStart, dateRange.start, dayWidth)} y={barY}
                      width={drag.previewEnd ? dateToX(drag.previewEnd, dateRange.start, dayWidth) - dateToX(drag.previewStart, dateRange.start, dayWidth) : minBarWidth}
                      height={barH} rx={3} fill={barColor} opacity={0.85} stroke={T.accentPrimary} strokeWidth={2} strokeDasharray="3,2"
                    />
                  )}

                  {pos.w > 8 && (
                    <>
                      <line x1={pos.x + 3} y1={barY + 4} x2={pos.x + 3} y2={barY + barH - 4} stroke="rgba(255,255,255,0.5)" strokeWidth={1} style={{ pointerEvents: 'none' }} />
                      <line x1={pos.x + 5} y1={barY + 4} x2={pos.x + 5} y2={barY + barH - 4} stroke="rgba(255,255,255,0.5)" strokeWidth={1} style={{ pointerEvents: 'none' }} />
                      <line x1={pos.x + minBarWidth - 4} y1={barY + 4} x2={pos.x + minBarWidth - 4} y2={barY + barH - 4} stroke="rgba(255,255,255,0.5)" strokeWidth={1} style={{ pointerEvents: 'none' }} />
                      <line x1={pos.x + minBarWidth - 6} y1={barY + 4} x2={pos.x + minBarWidth - 6} y2={barY + barH - 4} stroke="rgba(255,255,255,0.5)" strokeWidth={1} style={{ pointerEvents: 'none' }} />
                    </>
                  )}

                  {canEdit && pos.w > 0 && !linkFrom && (
                    <>
                      <rect x={pos.x - 4} y={barY} width={10} height={barH} fill="transparent" style={{ cursor: 'col-resize' }} onMouseDown={(e) => handleMouseDown(e, item.id, 'resizeLeft')} />
                      <rect x={pos.x + 10} y={barY} width={Math.max(minBarWidth - 20, 4)} height={barH} fill="transparent" style={{ cursor: 'grab' }} onMouseDown={(e) => handleMouseDown(e, item.id, 'move')} />
                      <rect x={pos.x + minBarWidth - 6} y={barY} width={10} height={barH} fill="transparent" style={{ cursor: 'col-resize' }} onMouseDown={(e) => handleMouseDown(e, item.id, 'resizeRight')} />
                    </>
                  )}

                  {canEdit && !linkFrom && (
                    <circle
                      cx={pos.x + minBarWidth + 8}
                      cy={barY + barH / 2}
                      r={5}
                      fill={T.accentPrimary}
                      opacity={0}
                      style={{ cursor: 'crosshair' }}
                      onMouseEnter={(e) => e.target.setAttribute('opacity', '0.8')}
                      onMouseLeave={(e) => e.target.setAttribute('opacity', '0')}
                      onMouseDown={(e) => { e.stopPropagation(); startLink(e, item.id); }}
                    />
                  )}

                  {minBarWidth > 60 && (
                    <text x={pos.x + 6} y={barY + barH / 2 + 4} fontSize={10} fill={isLinkSource ? '#000' : '#FFFFFF'} fontFamily="inherit" fontWeight={600} style={{ pointerEvents: 'none' }}>
                      {item.name.length > Math.floor(minBarWidth / 7) ? item.name.slice(0, Math.floor(minBarWidth / 7)) + '...' : item.name}
                    </text>
                  )}

                  {renderDelayIndicator(item, items, pos, barY, barH, minBarWidth)}
                </g>
              );
            })}

            {/* ── Rubber-band line during link mode ────── */}
            {linkFrom && linkMouse && (
              <line
                x1={linkFrom.x} y1={linkFrom.y}
                x2={linkMouse.x} y2={linkMouse.y}
                stroke={GANTT_COLORS.linkModeHighlight}
                strokeWidth={2}
                strokeDasharray="6,3"
                markerEnd="url(#gantt-link-arrowhead)"
                style={{ pointerEvents: 'none' }}
              />
            )}

            {/* ── Dependency Arrows ────────────────────── */}
            <GanttDependencyArrows
              dependencies={dependencies}
              visibleItems={visibleItems}
              dateRange={dateRange}
              dayWidth={dayWidth}
            />
          </svg>
        </div>

        {/* ── Bar Edit Popover (HTML overlay) ────────────── */}
        {popover && (
          <BarEditPopover
            item={popover.item}
            x={popover.screenX}
            y={popover.screenY}
            items={items}
            updateItem={updateItem}
            deleteItem={deleteItem}
            canEdit={canEdit}
            onToggleManualCritical={async (itemId, enable) => {
              if (toggleManualCritical) {
                await toggleManualCritical(itemId, enable);
                setPopover(null);
              }
            }}
            onClose={() => setPopover(null)}
            onOpenDeps={(itemId) => {
              setPopover(null);
              setPredModalItemId(itemId);
            }}
          />
        )}
      </div>

      {/* ── Predecessor Management Modal (from bar popover) ── */}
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

// =============================================================
// BarEditPopover — HTML overlay that appears on double-click
// =============================================================
// Quick-edit form: name, dates/duration, status, progress,
// delay days, color, WBS, description. The "Manage Dependencies"
// button opens the predecessor modal.
// =============================================================
function BarEditPopover({ item, x, y, items, updateItem, deleteItem, canEdit, onToggleManualCritical, onClose, onOpenDeps }) {
  const [form, setForm] = useState({
    name: item.name,
    startDate: toInputDate(item.startDate),
    endDate: toInputDate(item.endDate),
    duration: item.endDate ? String(calcDuration(item.startDate, item.endDate) || '') : '',
    status: item.status || 'in_progress',
    progress: item.progress ?? 0,
    delayDays: item.delayDays || '',
    color: item.color || '',
    wbsCode: item.wbsCode || '',
    description: item.description || '',
  });
  const [showDetails, setShowDetails] = useState(false);
  const [saving, setSaving] = useState(false);
  const isMilestone = item.type === 'milestone';

  // Duration ↔ End Date sync
  const handleStartChange = (val) => {
    const upd = { startDate: val };
    if (!isMilestone && form.duration && val) {
      const end = addDays(val, Number(form.duration));
      if (end) upd.endDate = toInputDate(end);
    }
    setForm(f => ({ ...f, ...upd }));
  };

  const handleEndChange = (val) => {
    const upd = { endDate: val };
    if (form.startDate && val) {
      const dur = calcDuration(form.startDate, val);
      upd.duration = dur != null ? String(dur) : '';
    }
    setForm(f => ({ ...f, ...upd }));
  };

  const handleDurationChange = (val) => {
    const upd = { duration: val };
    if (form.startDate && val && Number(val) >= 0) {
      const end = addDays(form.startDate, Number(val));
      if (end) upd.endDate = toInputDate(end);
    }
    setForm(f => ({ ...f, ...upd }));
  };

  const handleField = (field) => (e) => setForm(f => ({ ...f, [field]: e.target.value }));

  const handleSave = async () => {
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      const data = {
        name: form.name,
        startDate: form.startDate,
        endDate: isMilestone ? null : (form.endDate || null),
        status: form.status,
        progress: form.progress != null && form.progress !== '' ? Math.min(100, Math.max(0, Number(form.progress))) : 0,
        progressOverride: form.progress != null && form.progress !== '',
        delayDays: form.delayDays ? Number(form.delayDays) : 0,
        color: form.color || null,
        wbsCode: form.wbsCode || null,
        description: form.description || null,
      };
      await updateItem(item.id, data);
      onClose();
    } catch (err) {
      alert('Save failed: ' + (err.message || String(err)));
    }
    setSaving(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') onClose();
    if (e.key === 'Enter' && e.ctrlKey) handleSave();
  };

  const popX = Math.max(10, Math.min(x - 140, 9999));
  const popY = Math.max(10, y + 10);

  return (
    <div
      style={{
        position: 'absolute',
        left: popX,
        top: popY,
        zIndex: 100,
        background: T.bgCard,
        border: `1px solid ${T.border}`,
        borderRadius: 10,
        boxShadow: '0 6px 24px rgba(0,0,0,0.18)',
        padding: 16,
        width: 320,
        fontSize: 13,
      }}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={handleKeyDown}
    >
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <span style={{ fontWeight: 700, fontSize: 14, color: T.textPrimary }}>
          Edit {item.type === 'milestone' ? 'Milestone' : item.type === 'phase' ? 'Phase' : 'Subtask'}
        </span>
        <button
          onClick={onClose}
          style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 16, color: T.textMuted, padding: '0 4px' }}
        >
          ✕
        </button>
      </div>

      {/* Name */}
      <div style={{ marginBottom: 10 }}>
        <label style={popLabel}>Name</label>
        <input
          style={popInput}
          value={form.name}
          onChange={handleField('name')}
          autoFocus
        />
      </div>

      {/* Status */}
      <div style={{ marginBottom: 10 }}>
        <label style={popLabel}>Status</label>
        <select
          style={{
            ...popInput,
            background: STATUS_BADGE_COLORS[form.status]?.bg || T.bgInput,
            color: STATUS_BADGE_COLORS[form.status]?.text || T.textPrimary,
            fontWeight: 600,
          }}
          value={form.status}
          onChange={handleField('status')}
        >
          {GANTT_STATUSES.map(s => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
      </div>

      {/* Critical Path — CPM indicator + Manual Toggle */}
      {item.type !== 'milestone' && (() => {
        const isEffCritical = item.isCritical || item.isManualCritical;
        return (
          <div style={{
            marginBottom: 10,
            padding: '6px 10px',
            borderRadius: 6,
            background: isEffCritical ? '#E74C3C18' : T.bgSurface,
            border: `1px solid ${isEffCritical ? '#E74C3C50' : T.borderSubtle}`,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{
                  display: 'inline-block', width: 8, height: 8, borderRadius: '50%',
                  background: isEffCritical ? '#E74C3C' : T.textMuted,
                }} />
                <span style={{
                  fontSize: 11, fontWeight: 700,
                  color: isEffCritical ? '#E74C3C' : T.textMuted,
                }}>
                  {item.isManualCritical && item.isCritical ? 'CRITICAL PATH (CPM + Manual)'
                   : item.isManualCritical ? 'CRITICAL PATH (Manual)'
                   : item.isCritical ? 'CRITICAL PATH (CPM)'
                   : 'Not Critical'}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                {item.totalFloat != null && (
                  <span style={{ fontSize: 10, color: T.textSecondary }}>
                    Float: <strong style={{ color: isEffCritical ? '#E74C3C' : T.textPrimary }}>{item.totalFloat}d</strong>
                  </span>
                )}
                {item.freeFloat != null && (
                  <span style={{ fontSize: 10, color: T.textSecondary }}>
                    Free: <strong>{item.freeFloat}d</strong>
                  </span>
                )}
              </div>
            </div>

            {canEdit && (
              <div style={{
                marginTop: 6, paddingTop: 6,
                borderTop: `1px solid ${T.borderSubtle}`,
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              }}>
                <span style={{ fontSize: 11, color: T.textSecondary }}>
                  Manual Critical Path
                </span>
                <button
                  onClick={() => onToggleManualCritical(item.id, !item.isManualCritical)}
                  style={{
                    padding: '3px 10px',
                    borderRadius: 4,
                    fontSize: 11,
                    fontWeight: 700,
                    fontFamily: 'inherit',
                    cursor: 'pointer',
                    border: item.isManualCritical
                      ? '1px solid #C0392B'
                      : `1px solid ${T.border}`,
                    background: item.isManualCritical
                      ? '#E74C3C'
                      : T.bgSurface,
                    color: item.isManualCritical
                      ? '#FFF'
                      : T.textSecondary,
                    transition: 'all 0.15s',
                  }}
                >
                  {item.isManualCritical ? 'Remove from CP' : 'Mark Critical'}
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {/* Manage Dependencies button */}
      <button
        style={{
          width: '100%', padding: '7px 0', marginBottom: 10,
          background: T.bgSurface, border: `1px solid ${T.border}`,
          borderRadius: 5, cursor: 'pointer', fontSize: 12,
          fontWeight: 600, fontFamily: 'inherit', color: T.accentPrimary,
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
          transition: 'background 0.15s',
        }}
        onClick={() => onOpenDeps(item.id)}
        onMouseEnter={(e) => { e.currentTarget.style.background = T.accentPrimary + '14'; }}
        onMouseLeave={(e) => { e.currentTarget.style.background = T.bgSurface; }}
      >
        🔗 Manage Dependencies
      </button>

      {/* Dates + Duration */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        <div style={{ flex: 1 }}>
          <label style={popLabel}>{isMilestone ? 'Date' : 'Start'}</label>
          <input
            type="date" style={popInput}
            value={form.startDate}
            onChange={e => handleStartChange(e.target.value)}
          />
        </div>
        {!isMilestone && (
          <>
            <div style={{ flex: 1 }}>
              <label style={popLabel}>End</label>
              <input
                type="date" style={popInput}
                value={form.endDate}
                onChange={e => handleEndChange(e.target.value)}
              />
            </div>
            <div style={{ flex: 0.5 }}>
              <label style={popLabel}>Days</label>
              <input
                type="number" style={popInput}
                value={form.duration} min={0}
                onChange={e => handleDurationChange(e.target.value)}
              />
            </div>
          </>
        )}
      </div>

      {/* Progress + Delay + Color */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        {!isMilestone && (
          <div style={{ flex: 0.5 }}>
            <label style={popLabel}>Progress %</label>
            <input
              type="number" style={popInput}
              value={form.progress}
              min={0} max={100}
              onChange={handleField('progress')}
              placeholder="0"
            />
          </div>
        )}
        {!isMilestone && (
          <div style={{ flex: 0.5 }}>
            <label style={popLabel}>Delay Days</label>
            <input
              type="number" style={popInput}
              value={form.delayDays}
              min={0}
              onChange={handleField('delayDays')}
              placeholder="0"
            />
          </div>
        )}
        <div style={{ flex: 0.4 }}>
          <label style={popLabel}>Color</label>
          <input
            type="color"
            style={{ ...popInput, height: 30, padding: 2, cursor: 'pointer' }}
            value={form.color || '#FF5900'}
            onChange={handleField('color')}
          />
        </div>
      </div>

      {/* Details (collapsible) */}
      <div style={{ marginBottom: 10 }}>
        <button
          style={{
            background: 'none', border: 'none', cursor: 'pointer',
            fontSize: 12, fontWeight: 600, color: T.accentPrimary,
            padding: '4px 0', display: 'flex', alignItems: 'center', gap: 4,
          }}
          onClick={() => setShowDetails(d => !d)}
        >
          <span style={{ fontSize: 10 }}>{showDetails ? '▾' : '▸'}</span>
          Details
        </button>

        {showDetails && (
          <div style={{
            borderTop: `1px solid ${T.borderSubtle}`,
            paddingTop: 8,
            marginTop: 4,
            display: 'flex', flexDirection: 'column', gap: 8,
          }}>
            <div>
              <label style={popLabel}>WBS Code</label>
              <input style={popInput} value={form.wbsCode} onChange={handleField('wbsCode')} placeholder="1.2.3" />
            </div>
            <div>
              <label style={popLabel}>Description</label>
              <textarea
                style={{ ...popInput, height: 48, resize: 'vertical' }}
                value={form.description}
                onChange={handleField('description')}
                placeholder="Task notes..."
              />
            </div>
          </div>
        )}
      </div>

      {/* Actions */}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button style={gs.cancelBtn} onClick={onClose}>Cancel</button>
        <button
          style={{ ...gs.saveBtn, opacity: saving ? 0.6 : 1 }}
          onClick={handleSave}
          disabled={saving}
        >
          {saving ? 'Saving...' : 'Save'}
        </button>
      </div>

      {/* Delete button */}
      <div style={{ marginTop: 10, borderTop: `1px solid ${T.borderSubtle}`, paddingTop: 8 }}>
        <button
          style={{
            ...gs.deleteBtn,
            width: '100%',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
            opacity: saving ? 0.5 : 1,
          }}
          disabled={saving}
          onClick={async () => {
            if (item.type === 'phase') {
              const childCount = (items || []).filter(i => i.parentId === item.id).length;
              const msg = childCount > 0
                ? `Delete phase "${item.name}" and its ${childCount} subtask(s)?\nAll dependencies will also be removed.`
                : `Delete phase "${item.name}"?\nAll dependencies will also be removed.`;
              if (!window.confirm(msg)) return;
            }
            try {
              await deleteItem(item.id);
              onClose();
            } catch (err) {
              alert('Delete failed: ' + (err.message || String(err)));
            }
          }}
        >
          🗑 Delete {item.type === 'phase' ? 'Phase' : item.type === 'milestone' ? 'Milestone' : 'Subtask'}
        </button>
      </div>

      <div style={{ marginTop: 8, fontSize: 10, color: T.textMuted, textAlign: 'center' }}>
        Ctrl+Enter to save · Esc to cancel · Del to delete
      </div>
    </div>
  );
}

// ── Popover local styles ──────────────────────────────────────
const popLabel = {
  display: 'block', fontSize: 11, fontWeight: 600,
  color: T.textSecondary, marginBottom: 2,
};
const popInput = {
  width: '100%', padding: '5px 8px', border: `1px solid ${T.border}`,
  borderRadius: 5, fontSize: 12, fontFamily: 'inherit',
  background: T.bgInput, boxSizing: 'border-box',
};
