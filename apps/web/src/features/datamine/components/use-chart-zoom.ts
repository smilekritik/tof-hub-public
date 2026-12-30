import { useCallback, useEffect, useLayoutEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { pinchFrame } from './use-pinch-surface';

type Transform = { scale: number; translateX: number; translateY: number };
type Point = { clientX: number; clientY: number };

// Both chart renderers fit their 1800 × 760 artwork inside a centered viewport.
const aspect = 1800 / 760;
function chartPan(view: HTMLElement, scale: number, x: number, y: number) {
  const width = Math.min(view.clientWidth, view.clientHeight * aspect) * scale;
  const limitX = Math.max(0, (width - view.clientWidth) / 2);
  const limitY = Math.max(0, (width / aspect - view.clientHeight) / 2);
  return {
    translateX: Math.max(-limitX, Math.min(limitX, x)),
    translateY: Math.max(-limitY, Math.min(limitY, y)),
  };
}

export function useChartZoom<T extends Transform>(open: boolean, setZoomModal: Dispatch<SetStateAction<T>>) {
  const viewport = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const view = viewport.current;
    if (!view || !open) return;
    // On portrait phones the fitted graph is only ~140px tall. Start at the latest stages.
    if (view.clientWidth < 640 && view.clientHeight > view.clientWidth) {
      const scale = Math.min(3, 940 / view.clientWidth, view.clientHeight / view.clientWidth * aspect);
      const offset = chartPan(view, scale, -view.clientWidth * scale, 0);
      setZoomModal(prev => ({...prev, scale, ...offset}));
    }
    const resize = new ResizeObserver(() => {
      setZoomModal(prev => ({...prev, ...chartPan(view, prev.scale, prev.translateX, prev.translateY)}));
    });
    resize.observe(view);
    return () => resize.disconnect();
  }, [open, setZoomModal]);
  const changeZoom = useCallback((factor: number) => {
    const view = viewport.current;
    if (!view) return;
    setZoomModal(prev => {
      const scale = Math.max(0.5, Math.min(4, prev.scale * factor));
      const ratio = scale / prev.scale;
      return {...prev, scale, ...chartPan(view, scale, prev.translateX * ratio, prev.translateY * ratio)};
    });
  }, [setZoomModal]);
  useEffect(() => {
    const element = viewport.current;
    if (!element || !open) return;
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || !e.deltaY) return;
      e.preventDefault();
      changeZoom(e.deltaY < 0 ? 1.15 : 1 / 1.15);
    };
    element.addEventListener('wheel', wheel, {passive: false});
    return () => element.removeEventListener('wheel', wheel);
  }, [open, changeZoom]);


  const pointers = useRef(new Map<number, Point>());
  useEffect(() => {
    const active = pointers.current;
    return () => active.clear();
  }, [open]);

  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || pointers.current.size >= 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, {clientX:e.clientX, clientY:e.clientY});
  };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const view = e.currentTarget;
    const points = pointers.current;
    const previous = points.get(e.pointerId);
    if (!previous) return;
    const current = {clientX:e.clientX, clientY:e.clientY};
    points.set(e.pointerId, current);
    const other = [...points.entries()].find(([id]) => id !== e.pointerId)?.[1];
    const from = pinchFrame(previous, other ?? previous);
    const to = pinchFrame(current, other ?? current);
    const bounds = view.getBoundingClientRect();
    const x = from.x - bounds.left - bounds.width / 2;
    const y = from.y - bounds.top - bounds.height / 2;
    setZoomModal(prev => {
      const scale = Math.min(4, Math.max(0.5, prev.scale * to.distance / from.distance));
      const ratio = scale / prev.scale;
      const offset = chartPan(view, scale,
        x + to.x - from.x + (prev.translateX - x) * ratio,
        y + to.y - from.y + (prev.translateY - y) * ratio);
      return {...prev, scale, ...offset};
    });
  };
  const release = (e: React.PointerEvent<HTMLDivElement>) => { pointers.current.delete(e.pointerId); };
  const handleZoomKey = (e: React.KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === '+' || e.key === '=') changeZoom(1.25);
    else if (e.key === '-') changeZoom(0.8);
    else if (/^Arrow(Left|Right|Up|Down)$/.test(e.key)) {
      const x = e.key === 'ArrowLeft' ? 40 : e.key === 'ArrowRight' ? -40 : 0;
      const y = e.key === 'ArrowUp' ? 40 : e.key === 'ArrowDown' ? -40 : 0;
      const view = viewport.current;
      if (view) setZoomModal(prev => ({...prev, ...chartPan(view, prev.scale, prev.translateX + x, prev.translateY + y)}));
    } else return;
    e.preventDefault();
  };

  return {
    changeZoom, handleZoomKey,
    viewportProps: {
      ref: viewport, onPointerDown: down, onPointerMove: move, onPointerUp: release,
      onLostPointerCapture: release, onPointerCancel: release,
    },
  };
}
