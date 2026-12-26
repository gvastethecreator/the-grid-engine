import type { Layout, LayoutItem } from "../layout-types";
import type { LayoutConstraints } from "./constraints";
import { getFirstCollision } from "./collision";

/**
 * A free rectangle can slide to a board edge or a neighbour's edge.
 * Check those coordinates instead of walking every cell of a sparse board.
 * Inserts use reading order. Pushes prefer the nearest legal displacement.
 */
export function freeSlot(
  occupied: Layout,
  item: Pick<LayoutItem, "i" | "w" | "h">,
  limits: LayoutConstraints,
  from?: { x: number; y: number },
) {
  const { w, h } = item;
  const { cols, maxRows = Infinity, allowedRegion: region, stepX = 1, stepY = 1 } = limits;
  const left = Math.max(0, region?.x ?? 0);
  const top = Math.max(0, region?.y ?? 0);
  const right = Math.min(cols, region ? region.x + region.w : Infinity) - w;
  const bottom = Math.min(maxRows, region ? region.y + region.h : Infinity) - h;
  const up = (n: number, step: number) => Math.ceil(n / step) * step;
  const down = (n: number, step: number) => Math.floor(n / step) * step;
  const xs = new Set([up(left, stepX)]);
  const ys = new Set([up(top, stepY)]);
  if (from) {
    xs.add(from.x).add(down(right, stepX));
    ys.add(from.y).add(down(bottom, stepY));
  }
  for (const tile of occupied) {
    xs.add(up(tile.x + tile.w, stepX));
    ys.add(up(tile.y + tile.h, stepY));
    if (from) {
      xs.add(down(tile.x - w, stepX));
      ys.add(down(tile.y - h, stepY));
    }
  }

  function ordered(values: Set<number>, min: number, max: number, origin?: number) {
    return [...values]
      .filter((v) => Number.isFinite(v) && v >= min && v <= max)
      .sort((a, b) => origin === undefined ? a - b : Math.abs(a - origin) - Math.abs(b - origin));
  }
  const columns = ordered(xs, left, right, from?.x);
  let best: { x: number; y: number } | null = null;
  let distance = Infinity;
  for (const y of ordered(ys, top, bottom, from?.y)) {
    const dy = from ? Math.abs(y - from.y) : 0;
    if (dy >= distance) break;
    for (const x of columns) {
      const delta = dy + (from ? Math.abs(x - from.x) : 0);
      if (delta >= distance) break;
      if (getFirstCollision(occupied, { ...item, x, y })) continue;
      if (!from) return { x, y };
      best = { x, y };
      distance = delta;
      break;
    }
  }
  return best;
}
