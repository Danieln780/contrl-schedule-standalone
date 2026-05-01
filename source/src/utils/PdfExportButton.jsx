// =============================================================
// PdfExportButton.jsx — Reusable PDF export button component
// =============================================================
// Drop into any toolbar to add one-click PDF export. Pass a ref
// to the DOM element you want captured and this component handles
// the rest: loading state, error handling, and download trigger.
//
// Brand text in the PDF header is sourced from BRAND.firmName in
// theme/tokens.js (rebrand from one place).
// =============================================================

import React, { useState } from 'react';
import { captureElementToPdf } from './pdfExport';
import { T } from '../theme/tokens';

export default function PdfExportButton({
  targetRef,
  filename = 'export',
  title = '',
  orientation = 'landscape',
  label = 'Export PDF',
}) {
  const [exporting, setExporting] = useState(false);

  const handleExport = async () => {
    if (!targetRef?.current) {
      alert('Nothing to export. The content has not loaded yet.');
      return;
    }
    setExporting(true);
    try {
      await captureElementToPdf(targetRef.current, {
        filename,
        title,
        orientation,
      });
    } catch (err) {
      console.error('PDF export failed:', err);
      alert('PDF export failed: ' + err.message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <button
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '5px 14px',
        border: `1px solid ${T.border}`,
        borderRadius: 5,
        background: T.bgCard,
        cursor: exporting ? 'wait' : 'pointer',
        fontSize: 12,
        fontWeight: 600,
        color: T.textSecondary,
        fontFamily: 'inherit',
        transition: 'all 0.15s',
        opacity: exporting ? 0.6 : 1,
      }}
      onClick={handleExport}
      disabled={exporting}
      title="Export to PDF"
    >
      <span style={{ fontSize: 14 }}>{exporting ? '⏳' : '📄'}</span>
      {exporting ? 'Exporting...' : label}
    </button>
  );
}
