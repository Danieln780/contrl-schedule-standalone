// =============================================================
// pdfExport.js — Shared PDF export utility using html2canvas + jspdf
// =============================================================
// Generic function to capture any DOM element to a multi-page PDF.
// Temporarily expands scrollable containers for full capture, adds
// a branded header (firm name / title / date) and page number footers.
// Brand name defaults to BRAND.firmName from theme/tokens.js — caller
// can override per-export via opts.brandName.
//
// Usage:
//   import { captureElementToPdf } from '../utils/pdfExport';
//   await captureElementToPdf(domElement, {
//     filename: 'gantt-schedule',
//     title: 'Gantt Schedule — My Project',
//   });
// =============================================================

import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { BRAND } from '../theme/tokens';

export async function captureElementToPdf(element, opts = {}) {
  const {
    filename    = 'export',
    title       = '',
    orientation = 'landscape',
    pageSize    = 'a4',
    margin      = 10,
    brandName   = BRAND.firmName,
    brandColor  = BRAND.primaryColor || '#FF5900',
    scale       = 2,
  } = opts;

  const saved = {
    overflow:  element.style.overflow,
    maxHeight: element.style.maxHeight,
    height:    element.style.height,
    flex:      element.style.flex,
  };
  element.style.overflow  = 'visible';
  element.style.maxHeight = 'none';
  element.style.height    = 'auto';
  element.style.flex      = 'none';

  const scrollChildren = element.querySelectorAll('*');
  const childSaved = [];
  scrollChildren.forEach(child => {
    const cs = window.getComputedStyle(child);
    if (cs.overflow === 'auto' || cs.overflow === 'hidden' || cs.overflowY === 'auto' || cs.overflowY === 'hidden') {
      childSaved.push({
        el: child,
        overflow:  child.style.overflow,
        overflowY: child.style.overflowY,
        maxHeight: child.style.maxHeight,
        height:    child.style.height,
        flex:      child.style.flex,
      });
      child.style.overflow  = 'visible';
      child.style.overflowY = 'visible';
      child.style.maxHeight = 'none';
      child.style.height    = 'auto';
      child.style.flex      = 'none';
    }
  });

  try {
    const canvas = await html2canvas(element, {
      scale,
      useCORS: true,
      logging: false,
      backgroundColor: '#212529',
      scrollX: 0,
      scrollY: -window.scrollY,
    });

    const pdf = new jsPDF({ orientation, unit: 'mm', format: pageSize });

    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const contentW = pageW - margin * 2;
    const headerH = 14;
    const footerH = 8;
    const dateStr = new Date().toLocaleDateString('en-US', {
      year: 'numeric', month: 'long', day: 'numeric',
    });

    const drawHeader = (doc) => {
      doc.setFontSize(10);
      doc.setTextColor(brandColor);
      doc.text(brandName, margin, margin + 4);

      if (title) {
        doc.setFontSize(12);
        doc.setTextColor('#FFFFFF');
        doc.text(title, margin + 30, margin + 4);
      }

      doc.setFontSize(8);
      doc.setTextColor('#ADB5BD');
      doc.text(dateStr, pageW - margin, margin + 4, { align: 'right' });

      doc.setDrawColor(brandColor);
      doc.setLineWidth(0.3);
      doc.line(margin, margin + 7, pageW - margin, margin + 7);
    };

    const drawFooter = (doc, pageNum, totalPages) => {
      doc.setFontSize(7);
      doc.setTextColor('#6C757D');
      doc.text(
        `Page ${pageNum} of ${totalPages}`,
        pageW / 2, pageH - 4,
        { align: 'center' },
      );
    };

    const imgData = canvas.toDataURL('image/png');
    const imgW = contentW;
    const imgH = (canvas.height / canvas.width) * contentW;

    const firstAvail = pageH - margin - headerH - footerH;
    const otherAvail = pageH - margin * 2 - footerH;

    let temp = imgH;
    let totalPages = 1;
    temp -= firstAvail;
    while (temp > 0) { totalPages++; temp -= otherAvail; }

    const pxPerMm = canvas.height / imgH;

    const addSlice = (doc, srcCanvas, srcYPx, sliceHPx, destY) => {
      if (sliceHPx <= 0) return;
      const sliceCanvas = document.createElement('canvas');
      sliceCanvas.width = srcCanvas.width;
      sliceCanvas.height = Math.ceil(sliceHPx);
      const ctx = sliceCanvas.getContext('2d');
      ctx.drawImage(
        srcCanvas,
        0, Math.floor(srcYPx), srcCanvas.width, Math.ceil(sliceHPx),
        0, 0, srcCanvas.width, Math.ceil(sliceHPx),
      );
      const sliceData = sliceCanvas.toDataURL('image/png');
      const sliceMmH = (sliceHPx / srcCanvas.height) * imgH;
      doc.addImage(sliceData, 'PNG', margin, destY, contentW, sliceMmH);
    };

    let remaining = imgH;
    let srcY = 0;
    let pageNum = 1;

    drawHeader(pdf);
    const firstSlice = Math.min(remaining, firstAvail);
    addSlice(pdf, canvas, 0, firstSlice * pxPerMm, margin + headerH);
    drawFooter(pdf, pageNum, totalPages);
    remaining -= firstSlice;
    srcY = firstSlice * pxPerMm;

    while (remaining > 0.5) {
      pdf.addPage();
      pageNum++;
      const slice = Math.min(remaining, otherAvail);
      addSlice(pdf, canvas, srcY, slice * pxPerMm, margin);
      drawFooter(pdf, pageNum, totalPages);
      remaining -= slice;
      srcY += slice * pxPerMm;
    }

    pdf.setProperties({ title: title || filename, creator: brandName });
    pdf.save(`${filename}.pdf`);

  } finally {
    element.style.overflow  = saved.overflow;
    element.style.maxHeight = saved.maxHeight;
    element.style.height    = saved.height;
    element.style.flex      = saved.flex;

    childSaved.forEach(({ el, ...orig }) => {
      el.style.overflow  = orig.overflow;
      el.style.overflowY = orig.overflowY;
      el.style.maxHeight = orig.maxHeight;
      el.style.height    = orig.height;
      el.style.flex      = orig.flex;
    });
  }
}
