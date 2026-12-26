/**
 * Grid Engine - Auto-Layout System
 *
 * Automatic layout using packing strategies. Every strategy reserves static
 * occupancy first and returns an explicit resolution instead of an overlapping
 * or geometrically invalid layout.
 */

import type { Layout, LayoutInput, LayoutItem } from "../layout-types";
import {
  cloneLayout,
  cloneLayoutItem,
  evaluateLayoutCandidate,
  type LayoutResolution,
} from "./collision";

/** How `autoLayout` arranges items. */
export type AutoLayoutStrategy =
  | "compact"
  | "balanced"
  | "rows"
  | "columns"
  | "masonry"
  | "grid";

/** `strategy` and `cols` are required; `maxRows`, `preserveSizes`, and the minimum item sizes refine the result. */
export interface AutoLayoutOptions {
  strategy: AutoLayoutStrategy;
  cols: number;
  maxRows?: number;
  preserveSizes?: boolean;
  minItemWidth?: number;
  minItemHeight?: number;
}

interface Occupancy {
  cols: number;
  maxRows: number | null;
  cells: Set<string>;
  firstRows: Map<string, number>;
  maxOccupiedY: number;
}

function cellKey(x: number, y: number): string {
  return `${x},${y}`;
}

function finiteRowLimit(maxRows: number | undefined): number | null {
  if (typeof maxRows !== "number" || !Number.isFinite(maxRows)) return null;
  return Math.max(0, Math.floor(maxRows));
}

function createOccupancy(cols: number, maxRows?: number): Occupancy {
  return {
    cols,
    maxRows: finiteRowLimit(maxRows),
    cells: new Set<string>(),
    firstRows: new Map(),
    maxOccupiedY: 0,
  };
}

function itemFits(occupancy: Occupancy, x: number, y: number, w: number, h: number): boolean {
  if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(w) && Number.isFinite(h))) {
    return false;
  }
  if (x < 0 || y < 0 || w < 1 || h < 1) return false;
  if (x + w > occupancy.cols) return false;
  if (occupancy.maxRows !== null && y + h > occupancy.maxRows) return false;

  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      if (occupancy.cells.has(cellKey(x + dx, y + dy))) return false;
    }
  }
  return true;
}

function markOccupied(occupancy: Occupancy, x: number, y: number, w: number, h: number): void {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      occupancy.cells.add(cellKey(x + dx, y + dy));
    }
  }
  occupancy.maxOccupiedY = Math.max(occupancy.maxOccupiedY, y + h);
}

function findFirstFit(
  occupancy: Occupancy,
  w: number,
  h: number,
  preferX?: number,
): { x: number; y: number } | null {
  const maxY =
    occupancy.maxRows !== null
      ? Math.max(0, occupancy.maxRows - h)
      : occupancy.maxOccupiedY + Math.max(h, 1);

  const tryRow = (y: number): { x: number; y: number } | null => {
    if (preferX !== undefined && itemFits(occupancy, preferX, y, w, h)) {
      return { x: preferX, y };
    }
    for (let x = 0; x <= occupancy.cols - w; x++) {
      if (itemFits(occupancy, x, y, w, h)) return { x, y };
    }
    return null;
  };

  // Occupancy only grows. Rows skipped for this size cannot become usable later.
  const size = cellKey(w, h);
  for (let y = occupancy.firstRows.get(size) ?? 0; y <= maxY; y++) {
    const found = tryRow(y);
    if (found) {
      occupancy.firstRows.set(size, y);
      return found;
    }
  }

  return null;
}

function itemArea(item: LayoutItem): number {
  return item.w * item.h;
}

function constrainedSize(
  item: LayoutItem,
  cols: number,
  preserveSizes: boolean,
  options: AutoLayoutOptions,
): { w: number; h: number } | null {
  const minW = Math.max(1, item.minW ?? 1);
  const minH = Math.max(1, item.minH ?? 1);
  const maxW = Math.min(cols, item.maxW ?? cols);
  const maxH = item.maxH ?? Number.POSITIVE_INFINITY;

  if (preserveSizes) {
    const w = item.w;
    const h = item.h;
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1) return null;
    if (w > cols) return null;
    if (w < minW || h < minH || w > maxW || h > maxH) return null;
    return { w, h };
  }

  const preferredW = options.minItemWidth && options.minItemWidth > 0 ? options.minItemWidth : item.w;
  const preferredH = options.minItemHeight && options.minItemHeight > 0 ? options.minItemHeight : item.h;
  const w = Math.max(minW, Math.min(maxW, Math.round(preferredW) || minW));
  const h = Math.max(minH, Math.min(Number.isFinite(maxH) ? maxH : preferredH, Math.round(preferredH) || minH));
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1) return null;
  return { w, h };
}

function placeItems(
  items: LayoutItem[],
  occupancy: Occupancy,
  preserveSizes: boolean,
  options: AutoLayoutOptions,
  preferColumn?: (item: LayoutItem, index: number) => number | undefined,
): Layout | null {
  const placed: Layout = [];

  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (!item) continue;
    const size = constrainedSize(item, occupancy.cols, preserveSizes, options);
    if (!size) return null;
    const preferX = preferColumn?.(item, index);
    const slot = findFirstFit(occupancy, size.w, size.h, preferX);
    if (!slot) return null;
    const next = cloneLayoutItem(item);
    next.x = slot.x;
    next.y = slot.y;
    next.w = size.w;
    next.h = size.h;
    markOccupied(occupancy, next.x, next.y, next.w, next.h);
    placed.push(next);
  }

  return placed;
}

function shortestColumnX(columnXs: number[], heights: number[]): number {
  let best = 0;
  for (let i = 1; i < heights.length; i++) {
    if ((heights[i] ?? 0) < (heights[best] ?? 0)) best = i;
  }
  return columnXs[best] ?? 0;
}

function columnOrigins(cols: number, count: number): number[] {
  const n = Math.max(1, Math.min(cols, count));
  const width = Math.max(1, Math.floor(cols / n));
  const origins: number[] = [];
  for (let i = 0; i < n; i++) origins.push(i * width);
  return origins;
}

function compactStrategy(
  items: LayoutItem[],
  occupancy: Occupancy,
  preserveSizes: boolean,
  options: AutoLayoutOptions,
): Layout | null {
  const packed = [...items].toSorted((a, b) => itemArea(b) - itemArea(a));
  return placeItems(packed, occupancy, preserveSizes, options);
}

function rowsStrategy(
  items: LayoutItem[],
  occupancy: Occupancy,
  preserveSizes: boolean,
  options: AutoLayoutOptions,
): Layout | null {
  return placeItems(items, occupancy, preserveSizes, options);
}

function balancedStrategy(
  items: LayoutItem[],
  occupancy: Occupancy,
  preserveSizes: boolean,
  options: AutoLayoutOptions,
): Layout | null {
  const packed = [...items].toSorted((a, b) => itemArea(b) - itemArea(a));
  return placeItems(packed, occupancy, preserveSizes, options);
}

function columnsStrategy(
  items: LayoutItem[],
  occupancy: Occupancy,
  preserveSizes: boolean,
  options: AutoLayoutOptions,
): Layout | null {
  const origins = columnOrigins(occupancy.cols, Math.min(items.length, occupancy.cols));
  const heights = origins.map(() => 0);
  return placeItems(items, occupancy, preserveSizes, options, () =>
    shortestColumnX(origins, heights),
  );
}

function masonryStrategy(
  items: LayoutItem[],
  occupancy: Occupancy,
  preserveSizes: boolean,
  options: AutoLayoutOptions,
): Layout | null {
  const numCols = Math.min(occupancy.cols, Math.max(1, Math.floor(occupancy.cols / 2) || 1));
  const origins = columnOrigins(occupancy.cols, numCols);
  const heights = origins.map(() => 0);
  return placeItems(items, occupancy, preserveSizes, options, () =>
    shortestColumnX(origins, heights),
  );
}

function gridStrategy(
  items: LayoutItem[],
  occupancy: Occupancy,
  preserveSizes: boolean,
  options: AutoLayoutOptions,
): Layout | null {
  if (preserveSizes) {
    return placeItems(items, occupancy, true, options);
  }

  const cellW = Math.max(1, options.minItemWidth || Math.floor(occupancy.cols / 4) || 1);
  const cellH = Math.max(1, options.minItemHeight || 2);
  const snapped = items.map((item) => {
    const clone = cloneLayoutItem(item);
    clone.w = Math.max(1, Math.round(item.w / cellW) * cellW || cellW);
    clone.h = Math.max(1, Math.round(item.h / cellH) * cellH || cellH);
    clone.w = Math.min(clone.w, occupancy.cols);
    return clone;
  });
  return placeItems(snapped, occupancy, true, options);
}

function restoreInputOrder(original: Layout, placed: Layout): Layout {
  const byId = new Map(placed.map((item) => [item.i, item]));
  return original.map((item) => byId.get(item.i) ?? cloneLayoutItem(item));
}

/** Rearranges `layout` with a strategy and returns a `LayoutResolution` (`rejected` for invalid `cols`). Input order is kept. */
export function autoLayout(layout: LayoutInput, options: AutoLayoutOptions): LayoutResolution {
  const cols = options.cols;
  if (!Number.isFinite(cols) || cols < 1) {
    return {
      status: "rejected",
      layout: cloneLayout(layout),
      changedIds: [],
      unresolvedIds: layout.map((item) => item.i),
      reason: "constraint",
    };
  }

  const preserveSizes = options.preserveSizes !== false;
  const items = cloneLayout(layout);
  const occupancy = createOccupancy(cols, options.maxRows);
  const staticItems = items.filter((item) => item.static);
  const movableItems = items.filter((item) => !item.static);

  for (const item of staticItems) {
    const size = constrainedSize(item, cols, true, options);
    if (!size || !itemFits(occupancy, item.x, item.y, size.w, size.h)) {
      return {
        status: "rejected",
        layout: cloneLayout(layout),
        changedIds: [],
        unresolvedIds: [item.i],
        reason: "static",
      };
    }
    markOccupied(occupancy, item.x, item.y, size.w, size.h);
  }

  let placedMovable: Layout | null;
  switch (options.strategy) {
    case "balanced":
      placedMovable = balancedStrategy(movableItems, occupancy, preserveSizes, options);
      break;
    case "rows":
      placedMovable = rowsStrategy(movableItems, occupancy, preserveSizes, options);
      break;
    case "columns":
      placedMovable = columnsStrategy(movableItems, occupancy, preserveSizes, options);
      break;
    case "masonry":
      placedMovable = masonryStrategy(movableItems, occupancy, preserveSizes, options);
      break;
    case "grid":
      placedMovable = gridStrategy(movableItems, occupancy, preserveSizes, options);
      break;
    default:
      placedMovable = compactStrategy(movableItems, occupancy, preserveSizes, options);
  }

  if (!placedMovable) {
    return {
      status: "rejected",
      layout: cloneLayout(layout),
      changedIds: [],
      unresolvedIds: movableItems.map((item) => item.i),
      reason: "constraint",
    };
  }

  const candidate = restoreInputOrder(items, [...staticItems, ...placedMovable]);
  return evaluateLayoutCandidate(layout, candidate, {
    allowOverlap: false,
    cols,
    maxRows: options.maxRows,
  });
}

function calculateLayoutScore(layout: Layout): number {
  if (layout.length === 0) return 0;

  const maxX = Math.max(...layout.map((item) => item.x + item.w));
  const maxY = Math.max(...layout.map((item) => item.y + item.h));
  const totalArea = layout.reduce((sum, item) => sum + item.w * item.h, 0);
  const boundsArea = maxX * maxY;
  const compactness = boundsArea > 0 ? totalArea / boundsArea : 0;
  const areas = layout.map((item) => item.w * item.h);
  const avgArea = areas.reduce((sum, area) => sum + area, 0) / areas.length;
  const variance = areas.reduce((sum, area) => sum + (area - avgArea) ** 2, 0) / areas.length;
  const uniformity = avgArea > 0 ? Math.max(0, 1 - variance / (avgArea * avgArea)) : 0;
  const aspectRatio = maxY > 0 ? maxX / maxY : 1;
  const aspectScore = 1 - Math.abs(aspectRatio - 1);
  return compactness * 0.5 + uniformity * 0.3 + aspectScore * 0.2;
}

/** Scores every strategy on `layout` and returns the best one with its score. */
export function findOptimalStrategy(
  layout: Layout,
  cols: number,
): { strategy: AutoLayoutStrategy; score: number; status: LayoutResolution["status"] } {
  const strategies: AutoLayoutStrategy[] = [
    "compact",
    "balanced",
    "rows",
    "columns",
    "masonry",
    "grid",
  ];

  let bestStrategy: AutoLayoutStrategy = "compact";
  let bestScore = Number.NEGATIVE_INFINITY;
  let foundValid = false;

  for (const strategy of strategies) {
    const optimized = autoLayout(layout, { strategy, cols });
    if (optimized.status === "rejected") continue;
    const score = calculateLayoutScore(optimized.layout);
    if (!foundValid || score > bestScore) {
      bestScore = score;
      bestStrategy = strategy;
      foundValid = true;
    }
  }

  return {
    strategy: bestStrategy,
    score: foundValid ? bestScore : 0,
    status: foundValid ? "applied" : "rejected",
  };
}

export type { LayoutResolution };
