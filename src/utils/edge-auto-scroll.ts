/** Pointer and viewport in the same coordinates; `edge` is the hot zone width and `maxSpeed` the top speed. */
export interface EdgeAutoScrollInput {
  pointer: { x: number; y: number };
  viewport: { left: number; top: number; right: number; bottom: number };
  edge: number;
  maxSpeed: number;
}

export const DEFAULT_EDGE_AUTO_SCROLL = 48;
export const DEFAULT_MAX_AUTO_SCROLL_SPEED = 24;

/**
 * Scroll step for a pointer near the viewport edges: 0 outside the `edge` zone, growing
 * linearly to `maxSpeed` at the border. Negative values scroll left/up.
 */
export function resolveEdgeAutoScroll(input: EdgeAutoScrollInput): { dx: number; dy: number } {
  const { pointer, viewport, edge, maxSpeed } = input;
  let dx = 0;
  let dy = 0;
  const speed = Math.max(0, maxSpeed);
  const zone = Math.max(1, edge);

  if (pointer.x < viewport.left + zone) {
    const t = Math.max(0, Math.min(1, 1 - (pointer.x - viewport.left) / zone));
    dx = -speed * t;
  } else if (pointer.x > viewport.right - zone) {
    const t = Math.max(0, Math.min(1, 1 - (viewport.right - pointer.x) / zone));
    dx = speed * t;
  }

  if (pointer.y < viewport.top + zone) {
    const t = Math.max(0, Math.min(1, 1 - (pointer.y - viewport.top) / zone));
    dy = -speed * t;
  } else if (pointer.y > viewport.bottom - zone) {
    const t = Math.max(0, Math.min(1, 1 - (viewport.bottom - pointer.y) / zone));
    dy = speed * t;
  }

  dx = Math.max(-speed, Math.min(speed, dx));
  dy = Math.max(-speed, Math.min(speed, dy));
  return { dx, dy };
}
