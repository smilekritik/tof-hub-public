'use client';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** Fit a native export canvas without changing its typography or artwork. */
export function ScaledEncounterCard({ width, height, children }: { width: number; height: number; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const update = () => setScale(node.clientWidth / width);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [width]);
  return <div ref={root} style={{ width: '100%', minWidth: 0, aspectRatio: `${width} / ${height}`, position: 'relative', overflow: 'hidden', borderRadius: 8 }}>
    <div style={{ position: 'relative', width, height, transform: `scale(${scale})`, transformOrigin: 'top left' }}>{children}</div>
  </div>;
}
