// =============================================================
// GanttToolbar.jsx — Zoom, add buttons, view, baselines, PDF
// =============================================================
// Includes:
//   - Zoom presets (Day/Week/Month)
//   - Zoom in/out buttons (+/−) and slider for fine control
//   - Expand/Collapse all
//   - Add phase / milestone buttons
//   - Critical Path toggle
//   - Baseline controls (save, switch, hide/show)
//   - Undo button
//   - PDF Export
// =============================================================

import React from 'react';
import { gs } from './ganttStyles';
import { ZOOM_MIN, ZOOM_MAX } from './ganttUtils';
import { T } from '../../theme/tokens';
import PdfExportButton from '../../utils/PdfExportButton';

export default function GanttToolbar({ canEdit = true, gantt, onAdd, ganttContentRef, projectName }) {
  const {
    zoom, setZoom, expandAll, collapseAll,
    items, dayWidth, zoomIn, zoomOut, setDayWidth,
    showCriticalPath, setShowCriticalPath,
    baselines, activeBaselineId, showBaseline,
    createBaseline, setActiveBaseline, setShowBaseline,
    undo, undoCount, undoLabel,
  } = gantt;

  return (
    <div style={gs.toolbar}>
      {/* Zoom presets */}
      <div style={gs.toolbarGroup}>
        {['day', 'week', 'month'].map(z => (
          <button
            key={z}
            style={{ ...gs.zoomBtn, ...(zoom === z ? gs.zoomBtnActive : {}) }}
            onClick={() => setZoom(z)}
          >
            {z.charAt(0).toUpperCase() + z.slice(1)}
          </button>
        ))}
      </div>

      <div style={gs.toolbarSeparator} />

      {/* Zoom +/− and slider */}
      <div style={{ ...gs.toolbarGroup, gap: 6 }}>
        <button
          style={zoomBtnStyle}
          onClick={zoomOut}
          title="Zoom out"
        >
          −
        </button>

        <input
          type="range"
          min={ZOOM_MIN}
          max={ZOOM_MAX}
          value={dayWidth}
          onChange={(e) => setDayWidth(Number(e.target.value))}
          style={sliderStyle}
          title={`${dayWidth}px/day`}
        />

        <button
          style={zoomBtnStyle}
          onClick={zoomIn}
          title="Zoom in"
        >
          +
        </button>

        <span style={{
          fontSize: 11, color: T.textMuted, minWidth: 45, textAlign: 'center',
        }}>
          {dayWidth}px/d
        </span>
      </div>

      <div style={gs.toolbarSeparator} />

      {/* Expand / Collapse */}
      <div style={gs.toolbarGroup}>
        <button style={gs.addBtnSecondary} onClick={expandAll}>
          Expand All
        </button>
        <button style={gs.addBtnSecondary} onClick={collapseAll}>
          Collapse All
        </button>
      </div>

      {/* Undo button (visible when there are undoable actions) */}
      {undoCount > 0 && (
        <>
          <div style={gs.toolbarSeparator} />
          <button
            style={{
              ...gs.addBtnSecondary,
              fontSize: 11,
              padding: '4px 12px',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
            }}
            onClick={() => { try { undo(); } catch { /* handled in hook */ } }}
            title={undoLabel ? `Undo: ${undoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)'}
          >
            <span style={{ fontSize: 13 }}>↩</span>
            Undo
            <span style={{
              fontSize: 9, fontWeight: 700,
              background: T.accentPrimary, color: T.white,
              borderRadius: 8, padding: '1px 5px',
              minWidth: 14, textAlign: 'center',
            }}>
              {undoCount}
            </span>
          </button>
        </>
      )}

      {/* Critical Path toggle */}
      {items.length > 0 && (
        <>
          <div style={gs.toolbarSeparator} />
          <button
            style={{
              ...gs.zoomBtn,
              ...(showCriticalPath ? {
                background: '#E74C3C',
                color: '#FFF',
                border: '1px solid #C0392B',
              } : {}),
            }}
            onClick={() => setShowCriticalPath(!showCriticalPath)}
            title="Toggle critical path highlighting"
          >
            Critical Path
          </button>
        </>
      )}

      {/* Baseline controls */}
      {items.length > 0 && (
        <>
          <div style={gs.toolbarSeparator} />
          <div style={{ ...gs.toolbarGroup, gap: 6 }}>
            {/* Baseline selector dropdown */}
            <select
              style={{
                ...gs.zoomBtn,
                padding: '4px 8px',
                fontSize: 11,
                minWidth: 120,
                ...(activeBaselineId ? {
                  border: `1px solid ${T.accentPrimary}`,
                  color: T.accentPrimary,
                } : {}),
              }}
              value={activeBaselineId || ''}
              onChange={(e) => {
                const id = e.target.value ? Number(e.target.value) : null;
                setActiveBaseline(id);
              }}
            >
              <option value="">Baselines</option>
              {(baselines || []).map(b => (
                <option key={b.id} value={b.id}>
                  {b.name}{b.isLocked ? ' (locked)' : ''}
                </option>
              ))}
            </select>

            {/* Show/hide baseline toggle (only when baseline active) */}
            {activeBaselineId && (
              <button
                style={{
                  ...gs.zoomBtn,
                  fontSize: 11,
                  padding: '4px 10px',
                  ...(showBaseline ? {
                    background: T.accentPrimary,
                    color: '#FFF',
                    border: `1px solid ${T.accentPrimary}`,
                  } : {}),
                }}
                onClick={() => setShowBaseline(!showBaseline)}
                title="Toggle baseline overlay"
              >
                {showBaseline ? 'Hide' : 'Show'}
              </button>
            )}

            {/* Save new baseline */}
            {canEdit && (
              <button
                style={{ ...gs.addBtnSecondary, fontSize: 11, padding: '4px 10px' }}
                onClick={() => {
                  const name = prompt('Baseline name:', `Baseline ${new Date().toLocaleDateString()}`);
                  if (name) {
                    try {
                      createBaseline(name);
                    } catch (err) {
                      alert('Failed: ' + err.message);
                    }
                  }
                }}
                title="Save current schedule as a baseline"
              >
                Save Baseline
              </button>
            )}
          </div>
        </>
      )}

      {canEdit && (
        <>
          <div style={gs.toolbarSeparator} />

          {/* Add buttons */}
          <div style={gs.toolbarGroup}>
            <button style={gs.addBtn} onClick={() => onAdd && onAdd('phase')}>
              + Phase
            </button>
            <button style={gs.addBtnSecondary} onClick={() => onAdd && onAdd('milestone')}>
              + Milestone
            </button>
          </div>
        </>
      )}

      {/* PDF Export */}
      {items.length > 0 && ganttContentRef && (
        <>
          <div style={gs.toolbarSeparator} />
          <PdfExportButton
            targetRef={ganttContentRef}
            filename={`gantt-${(projectName || 'schedule').replace(/\s+/g, '-').toLowerCase()}`}
            title={`Gantt Schedule — ${projectName || 'Project'}`}
          />
        </>
      )}
    </div>
  );
}

// ── Local styles for zoom buttons and slider ─────────────────
const zoomBtnStyle = {
  width: 28, height: 28,
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  border: `1px solid ${T.border}`, borderRadius: 5,
  background: T.bgCard, cursor: 'pointer',
  fontSize: 16, fontWeight: 700, color: T.textSecondary,
  fontFamily: 'inherit', lineHeight: 1,
};

const sliderStyle = {
  width: 100,
  height: 4,
  cursor: 'pointer',
  accentColor: T.accentPrimary,
};
