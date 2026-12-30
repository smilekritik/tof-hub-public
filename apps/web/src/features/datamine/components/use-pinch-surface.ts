import { useCallback } from 'react';

type Point = { clientX: number; clientY: number };

export function pinchFrame(a: Point, b: Point) {
  return {
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
    distance: Math.max(1, Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY)),
  };
}

// The surface is the zoomed child of a native two-axis scroller. Leave single
// touches to the browser, including momentum, taps and scroll chaining.
export function usePinchSurface(scale: number, commit: (scale: number) => void, base = 1) {
  return useCallback((surface: HTMLDivElement | null) => {
    const view = surface?.parentElement;
    if (!surface || !view) return;
    let gesture: { start: ReturnType<typeof pinchFrame>; bounds: DOMRect } | undefined;
    let frame = 0;
    let next = scale, dx = 0, dy = 0;

    const start = (event: TouchEvent) => {
      const [a, b] = event.touches;
      if (!b || !view.contains(a.target as Node) || !view.contains(b.target as Node)) return;
      if (event.cancelable) event.preventDefault();
      if (!gesture && event.touches.length === 2) {
        gesture = { start: pinchFrame(a, b), bounds: surface.getBoundingClientRect() };
      }
    };
    const preview = () => {
      frame = 0;
      if (!gesture) return;
      // Translate in pre-zoom units. Only composite during the gesture, never
      // re-layout thousands of cells or re-render the table on each touchmove.
      const zoom = base * scale;
      surface.style.transform = `translate(${dx / zoom}px, ${dy / zoom}px) scale(${next / scale})`;
    };
    const move = (event: TouchEvent) => {
      if (!gesture || event.touches.length !== 2) return;
      if (event.cancelable) event.preventDefault();
      const { start, bounds } = gesture;
      const current = pinchFrame(event.touches[0], event.touches[1]);
      next = Math.min(2.5, Math.max(0.4, scale * current.distance / start.distance));
      dx = current.x - bounds.left - (start.x - bounds.left) * next / scale;
      dy = current.y - bounds.top - (start.y - bounds.top) * next / scale;
      if (!frame) frame = requestAnimationFrame(preview);
    };
    const finish = (event: TouchEvent) => {
      if (!gesture) return;
      if (event.cancelable) event.preventDefault();
      cancelAnimationFrame(frame);
      frame = 0;
      const { bounds } = gesture;
      gesture = undefined;
      surface.style.transform = '';
      if (event.type !== 'touchcancel') {
        surface.style.zoom = String(base * next);
        const after = surface.getBoundingClientRect();
        view.scrollLeft += after.left - bounds.left - dx;
        view.scrollTop += after.top - bounds.top - dy;
        commit(next);
      }
      dx = dy = 0;
      next = scale;
    };
    const opts = { passive: false };
    view.addEventListener('touchstart', start, opts);
    view.addEventListener('touchmove', move, opts);
    view.addEventListener('touchend', finish, opts);
    view.addEventListener('touchcancel', finish);
    return () => {
      cancelAnimationFrame(frame);
      surface.style.transform = '';
      view.removeEventListener('touchstart', start);
      view.removeEventListener('touchmove', move);
      view.removeEventListener('touchend', finish);
      view.removeEventListener('touchcancel', finish);
    };
  }, [scale, commit, base]);
}
