import { applyEdgeAutoScroll, findScrollableAncestor } from "./edge-auto-scroll-dom";

export interface EdgeAutoScrollSession {
  tick: (pointer: { x: number; y: number }) => void;
  stop: () => void;
}

export function createEdgeAutoScrollSession(input: {
  getOrigin: () => HTMLElement | null;
  onScrolled?: (pointer: { x: number; y: number }, delta: { dx: number; dy: number }) => void;
}): EdgeAutoScrollSession {
  let parent: HTMLElement | null = null;
  let latest: { x: number; y: number } | null = null;
  let raf: number | null = null;

  const stop = () => {
    parent = null;
    latest = null;
    if (raf !== null) {
      cancelAnimationFrame(raf);
      raf = null;
    }
  };

  const tick = (pointer: { x: number; y: number }) => {
    latest = pointer;
    if (!parent) {
      parent = findScrollableAncestor(input.getOrigin());
    }
    if (!parent) return;
    const delta = applyEdgeAutoScroll(pointer, parent);
    if (delta.dx === 0 && delta.dy === 0) return;
    input.onScrolled?.(pointer, delta);
    if (raf !== null) return;
    raf = requestAnimationFrame(() => {
      raf = null;
      if (!latest) return;
      tick(latest);
    });
  };

  return { tick, stop };
}
