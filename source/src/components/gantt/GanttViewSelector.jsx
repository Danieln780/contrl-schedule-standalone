// =============================================================
// GanttViewSelector.jsx — View tab bar for switching Gantt views
// =============================================================
// Tabs: Master | Critical Path | 2-Week Lookahead
// Controls the currentView state in useGanttState.
// =============================================================

import React from 'react';
import { T } from '../../theme/tokens';

const VIEWS = [
  { key: 'master',    label: 'Master' },
  { key: 'critical',  label: 'Critical Path' },
  { key: 'lookahead', label: '2-Week Lookahead' },
];

export default function GanttViewSelector({ currentView, setCurrentView }) {
  return (
    <div style={styles.container}>
      {VIEWS.map(v => {
        const isActive = currentView === v.key;
        return (
          <button
            key={v.key}
            style={{
              ...styles.tab,
              ...(isActive ? styles.tabActive : {}),
            }}
            onClick={() => setCurrentView(v.key)}
          >
            {v.key === 'critical' && (
              <span style={{ color: isActive ? '#FFF' : '#E74C3C', marginRight: 4 }}>●</span>
            )}
            {v.label}
          </button>
        );
      })}
    </div>
  );
}

// ── Styles ──────────────────────────────────────────────────
const styles = {
  container: {
    display: 'flex',
    gap: 2,
    marginBottom: 6,
    background: T.bgSurface,
    borderRadius: 8,
    padding: 3,
    border: `1px solid ${T.borderSubtle}`,
    width: 'fit-content',
  },
  tab: {
    padding: '6px 16px',
    border: 'none',
    borderRadius: 6,
    fontSize: 12,
    fontWeight: 600,
    fontFamily: 'inherit',
    cursor: 'pointer',
    background: 'transparent',
    color: T.textSecondary,
    transition: 'all 0.15s',
  },
  tabActive: {
    background: T.accentPrimary,
    color: '#FFF',
    boxShadow: '0 1px 3px rgba(0,0,0,0.15)',
  },
};
