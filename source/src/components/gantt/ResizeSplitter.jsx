// =============================================================
// ResizeSplitter.jsx — Draggable horizontal divider between panels
// Uses pointer capture for reliable cross-element dragging
// =============================================================
import { useRef, useState } from 'react';
import { T } from '../../theme/tokens';

const SPLITTER_HEIGHT = 12; // total hit-zone height

export const SPLITTER_PX = SPLITTER_HEIGHT;

export default function ResizeSplitter({ onDragDelta }) {
  const [active, setActive] = useState(false);
  const draggingRef = useRef(false);
  const lastYRef = useRef(0);
  const barRef = useRef(null);

  const onPointerDown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    draggingRef.current = true;
    lastYRef.current = e.clientY;
    setActive(true);

    // Capture pointer so we get all move/up events even outside the element
    barRef.current?.setPointerCapture(e.pointerId);

    // Prevent text selection while dragging
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'row-resize';
  };

  const onPointerMove = (e) => {
    if (!draggingRef.current) return;
    const deltaY = e.clientY - lastYRef.current;
    lastYRef.current = e.clientY;
    if (deltaY !== 0) {
      onDragDelta(deltaY);
    }
  };

  const onPointerUp = (e) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setActive(false);
    barRef.current?.releasePointerCapture(e.pointerId);
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
  };

  return (
    <div
      ref={barRef}
      style={{
        height: SPLITTER_HEIGHT,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'row-resize',
        flexShrink: 0,
        userSelect: 'none',
        zIndex: 5,
        touchAction: 'none', // required for pointer capture
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onMouseEnter={() => { if (!draggingRef.current) setActive(true); }}
      onMouseLeave={() => { if (!draggingRef.current) setActive(false); }}
    >
      <div style={{
        width: active ? 64 : 48,
        height: 3,
        borderRadius: 2,
        background: active ? T.accentPrimary : T.border,
        transition: 'background 0.15s, width 0.15s',
      }} />
    </div>
  );
}
