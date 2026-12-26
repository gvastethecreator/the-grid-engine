import type { CollisionMode, CompactType, LayoutItem, ResizeNeighbors } from "../layout-types";
import {
  cloneLayoutItem,
  collectChangedIds,
  evaluateLayoutCandidate,
  evaluateLocalCandidate,
  type LayoutResolution,
} from "./collision";

/** The operation a constraint check runs for; `custom` callbacks receive it. */
export type ConstraintOperation =
  | "drag"
  | "resize"
  | "keyboard"
  | "programmatic"
  | "drop"
  | "transfer";

/**
 * Grid-wide placement rules: `cols` and `maxRows` bound the item, `stepX`/`stepY` snap it,
 * `aspectRatio` fixes w/h, `allowedRegion` confines it, and `custom` has the last word.
 */
export interface LayoutConstraints {
  cols: number;
  maxRows?: number;
  stepX?: number;
  stepY?: number;
  aspectRatio?: number;
  allowedRegion?: { x: number; y: number; w: number; h: number };
  custom?: (item: LayoutItem, operation: ConstraintOperation) => LayoutItem | null;
}

/** Input of {@link applyLayoutConstraints}: the item, the grid rules, and optional per-item overrides. */
export interface ApplyConstraintsInput {
  item: LayoutItem;
  constraints: LayoutConstraints;
  operation: ConstraintOperation;
  itemConstraints?: Partial<Omit<LayoutConstraints, "cols" | "custom">> & {
    custom?: LayoutConstraints["custom"];
  };
}

/** Per-item constraint overrides, keyed by item id. */
export type ItemConstraintsMap = Record<
  string,
  NonNullable<ApplyConstraintsInput["itemConstraints"]>
>;

/**
 * Every rule a layout operation needs, built once per grid: bounds, compaction,
 * collision mode, constraints, swap rules, and the preview budgets of drag and resize
 * frames.
 */
export interface LayoutPolicy {
  cols: number;
  /** Finite row limit; omitted or Infinity means unbounded. */
  maxRows?: number;
  /** Compaction. Omitted lets `insert` use its mode default (vertical for push-like modes). */
  compactType?: CompactType;
  collisionMode: CollisionMode;
  /**
   * What a neighbour does when a resize grows into it (default `"push"`). `"shrink"`: it
   * gives up cells down to its minimum (1×1 by default); static and `isResizable: false`
   * items give none, and the resize stops there. No effect in `overlap` and `none`.
   */
  resizeNeighbors?: ResizeNeighbors;
  /** Grid-wide constraints. */
  constraints?: Pick<LayoutConstraints, "stepX" | "stepY" | "aspectRatio" | "allowedRegion" | "custom">;
  /** Per-item constraint overrides. */
  itemConstraints?: ItemConstraintsMap;
  /** Collision iterations per drag or resize frame (default 50). Stop has no limit. */
  collisionMaxIterations?: number;
  /** Items pushed per drag or resize frame (default 50). Stop has no limit. */
  collisionMaxPushItems?: number;
  /** `swap` mode: exchange position and size when the two items differ in size (default true). */
  adaptiveSwap?: boolean;
  /** `swap` mode: minimum overlap (0–1) to start swapping with an item. */
  swapEnterThreshold?: number;
  /** `swap` mode: minimum overlap (0–1) to keep the active swap candidate. */
  swapExitThreshold?: number;
}

/** The `LayoutConstraints` a policy applies to every item. */
export function layoutPolicyConstraints(policy: LayoutPolicy): LayoutConstraints {
  return { cols: policy.cols, maxRows: policy.maxRows, ...policy.constraints };
}

/** Whether the policy's collision mode lets items overlap. */
export function layoutPolicyAllowsOverlap(policy: LayoutPolicy): boolean {
  return policy.collisionMode === "overlap" || policy.collisionMode === "none";
}

function snap(value: number, step: number | undefined): number {
  if (typeof step !== "number" || !Number.isFinite(step) || step <= 0) return value;
  return Math.round(value / step) * step;
}

function rejectItem(item: LayoutItem): LayoutResolution {
  return {
    status: "rejected",
    layout: [cloneLayoutItem(item)],
    changedIds: [],
    unresolvedIds: [item.i],
    reason: "constraint",
  };
}

function gcdInteger(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    const next = x % y;
    x = y;
    y = next;
  }
  return x || 1;
}

function stepDecimalPlaces(value: number): number | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  const exponential = value.toExponential();
  const [mantissa, exponentRaw] = exponential.split("e");
  const exponent = Number(exponentRaw);
  if (!Number.isFinite(exponent)) return null;
  const fraction = (mantissa.split(".")[1] ?? "").replace(/0+$/, "").length;
  const places = Math.max(0, fraction - exponent);
  if (places > 12) return null;
  return places;
}

function intersectStep(a?: number, b?: number): number | undefined {
  const steps = [a, b].filter(
    (value): value is number => typeof value === "number" && Number.isFinite(value) && value > 0,
  );
  if (steps.length === 0) return undefined;
  if (steps.length === 1) return steps[0];
  const [first, second] = steps as [number, number];
  const firstPlaces = stepDecimalPlaces(first);
  const secondPlaces = stepDecimalPlaces(second);
  if (firstPlaces == null || secondPlaces == null) return Number.NaN;
  const scale = 10 ** Math.max(firstPlaces, secondPlaces);
  if (!Number.isFinite(scale) || scale > Number.MAX_SAFE_INTEGER) return Number.NaN;
  const left = Math.round(first * scale);
  const right = Math.round(second * scale);
  if (left <= 0 || right <= 0) return Number.NaN;
  const combined = (left / gcdInteger(left, right)) * right;
  if (!Number.isFinite(combined)) return Number.NaN;
  return combined / scale;
}

function intersectMaxRows(a?: number, b?: number): number | undefined {
  const values = [a, b].filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  if (values.length === 0) return undefined;
  return Math.min(...values);
}

function intersectRegion(
  a?: LayoutConstraints["allowedRegion"],
  b?: LayoutConstraints["allowedRegion"],
): LayoutConstraints["allowedRegion"] {
  if (!a) return b;
  if (!b) return a;
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.w, b.x + b.w);
  const bottom = Math.min(a.y + a.h, b.y + b.h);
  return { x, y, w: right - x, h: bottom - y };
}

export function mergeNumericConstraints(
  global: LayoutConstraints,
  item: ApplyConstraintsInput["itemConstraints"],
): LayoutConstraints {
  const globalRatio = global.aspectRatio;
  const itemRatio = item?.aspectRatio;
  const aspectRatio =
    typeof globalRatio === "number" &&
    globalRatio > 0 &&
    typeof itemRatio === "number" &&
    itemRatio > 0 &&
    Math.abs(globalRatio - itemRatio) > 1e-6
      ? Number.NaN
      : (itemRatio ?? globalRatio);
  return {
    cols: global.cols,
    maxRows: intersectMaxRows(global.maxRows, item?.maxRows),
    stepX: intersectStep(global.stepX, item?.stepX),
    stepY: intersectStep(global.stepY, item?.stepY),
    aspectRatio,
    allowedRegion: intersectRegion(global.allowedRegion, item?.allowedRegion),
  };
}

function applyAspectRatio(
  item: LayoutItem,
  ratio: number | undefined,
  minH: number,
  maxH: number,
): LayoutItem | null {
  if (!(typeof ratio === "number" && ratio > 0)) return item;
  const targetH = Math.round(item.w / ratio) || minH;
  if (targetH < minH || targetH > maxH) return null;
  const next = cloneLayoutItem(item);
  next.h = targetH;
  if (Math.abs(next.w / next.h - ratio) > 1e-6) return null;
  return next;
}

function onStep(value: number, step: number | undefined): boolean {
  if (!(typeof step === "number" && step > 0)) return true;
  const snapped = Math.round(value / step) * step;
  return Math.abs(value - snapped) <= Math.max(1e-9, step * 1e-6);
}

function satisfiesRegionAndStep(item: LayoutItem, constraints: LayoutConstraints): boolean {
  if (!onStep(item.x, constraints.stepX) || !onStep(item.y, constraints.stepY)) {
    return false;
  }
  if (constraints.allowedRegion) {
    const region = constraints.allowedRegion;
    if (
      item.x < region.x ||
      item.y < region.y ||
      item.x + item.w > region.x + region.w ||
      item.y + item.h > region.y + region.h
    ) {
      return false;
    }
  }
  return true;
}

function customResultDiffers(
  custom: LayoutConstraints["custom"] | undefined,
  item: LayoutItem,
  operation: ConstraintOperation,
): boolean {
  if (!custom) return false;
  const result = custom(cloneLayoutItem(item), operation);
  if (result == null) return true;
  return result.x !== item.x || result.y !== item.y || result.w !== item.w || result.h !== item.h;
}

/** Ids of the items in `layout` that still break `constraints` or their `itemConstraints`. Empty means valid. */
export function resolvedLayoutMeetsConstraints(
  layout: LayoutItem[],
  constraints: LayoutConstraints,
  itemConstraints?: Record<string, ApplyConstraintsInput["itemConstraints"]>,
  operation: ConstraintOperation = "programmatic",
): string[] {
  const failed: string[] = [];
  for (const item of layout) {
    const perItem = itemConstraints?.[item.i];
    const numeric = applyLayoutConstraints({
      item,
      constraints: {
        cols: constraints.cols,
        maxRows: constraints.maxRows,
        stepX: constraints.stepX,
        stepY: constraints.stepY,
        aspectRatio: constraints.aspectRatio,
        allowedRegion: constraints.allowedRegion,
      },
      itemConstraints: perItem
        ? {
            maxRows: perItem.maxRows,
            stepX: perItem.stepX,
            stepY: perItem.stepY,
            aspectRatio: perItem.aspectRatio,
            allowedRegion: perItem.allowedRegion,
          }
        : undefined,
      operation,
    });
    const next = numeric.layout[0];
    if (
      numeric.status === "rejected" ||
      !next ||
      next.x !== item.x ||
      next.y !== item.y ||
      next.w !== item.w ||
      next.h !== item.h
    ) {
      failed.push(item.i);
      continue;
    }
    if (customResultDiffers(constraints.custom, item, operation)) {
      failed.push(item.i);
      continue;
    }
    if (customResultDiffers(perItem?.custom, item, operation)) {
      failed.push(item.i);
    }
  }
  return failed;
}

/** Applies the constraints to every item (up to four passes, until the layout settles) and returns a `LayoutResolution`; `rejected` when an item cannot satisfy them. */
export function relayoutConstrainedItems(
  layout: LayoutItem[],
  constraints: LayoutConstraints,
  itemConstraints: Record<string, ApplyConstraintsInput["itemConstraints"]> | undefined,
  operation: ConstraintOperation,
  collision: { allowOverlap?: boolean; cols: number; maxRows?: number },
  localBase?: LayoutItem[],
): LayoutResolution {
  // Preserve existing overflow on a free board. Still run configured transforms on
  // in-bounds neighbours and validate every changed box against the entire board.
  const changed = localBase && new Set(collectChangedIds(localBase, layout));
  const untouched = new Set<string>();
  if (changed) {
    for (const item of layout) {
      const outside = item.x < 0 || item.y < 0 || item.x + item.w > collision.cols ||
        item.y + item.h > (collision.maxRows ?? Infinity);
      if (outside && !changed.has(item.i)) {
        untouched.add(item.i);
      }
    }
  }
  const checked = (items: LayoutItem[]) =>
    untouched.size ? items.filter((item) => !untouched.has(item.i)) : items;
  let current = layout.map((item) => cloneLayoutItem(item));
  for (let pass = 0; pass < 4; pass++) {
    const next: LayoutItem[] = [];
    for (const item of current) {
      if (untouched.has(item.i)) {
        next.push(item);
        continue;
      }
      const applied = applyLayoutConstraints({
        item,
        constraints,
        itemConstraints: itemConstraints?.[item.i],
        operation,
      });
      if (applied.status === "rejected" || !applied.layout[0]) {
        return {
          status: "rejected",
          layout,
          changedIds: [],
          unresolvedIds: applied.unresolvedIds.length > 0 ? applied.unresolvedIds : [item.i],
          reason: "constraint",
        };
      }
      next.push(applied.layout[0]);
    }
    const evaluated = localBase
      ? evaluateLocalCandidate(localBase, next, collision)
      : evaluateLayoutCandidate(current, next, collision);
    if (evaluated.status === "rejected") {
      return {
        status: "rejected",
        layout,
        changedIds: [],
        unresolvedIds: evaluated.unresolvedIds,
        reason: evaluated.reason,
      };
    }
    current = evaluated.layout;
    const failed = resolvedLayoutMeetsConstraints(checked(current), constraints, itemConstraints, operation);
    if (failed.length === 0) {
      const changedIds = collectChangedIds(layout, current);
      return {
        status: changedIds.length === 0 ? "unchanged" : "applied",
        layout: current,
        changedIds,
        unresolvedIds: [],
      };
    }
  }
  return {
    status: "rejected",
    layout,
    changedIds: [],
    unresolvedIds: resolvedLayoutMeetsConstraints(checked(current), constraints, itemConstraints, operation),
    reason: "constraint",
  };
}

/**
 * Applies the shared constraint pipeline to one item: bounds, aspect ratio, snap, region,
 * the global `custom`, then the per-item constraints, and checks the rules again after a
 * custom transform. Returns a `LayoutResolution` whose `layout` holds the adjusted item.
 * A custom callback cannot change the item id or move a `static` item.
 *
 * @example
 * const res = applyLayoutConstraints({
 *   item: { i: "a", x: 0, y: 0, w: 4, h: 2 },
 *   constraints: { cols: 12, stepX: 2 },
 *   operation: "resize",
 * });
 * if (res.status !== "rejected") use(res.layout[0]);
 */
export function applyLayoutConstraints(input: ApplyConstraintsInput): LayoutResolution {
  const constraints = mergeNumericConstraints(input.constraints, input.itemConstraints);
  const start = [input.item];
  const original = cloneLayoutItem(input.item);
  let next = cloneLayoutItem(input.item);
  if (Number.isNaN(constraints.aspectRatio) || Number.isNaN(constraints.stepX) || Number.isNaN(constraints.stepY)) {
    return rejectItem(input.item);
  }
  if (constraints.allowedRegion && (constraints.allowedRegion.w <= 0 || constraints.allowedRegion.h <= 0)) {
    return rejectItem(input.item);
  }

  const minW = Math.max(1, next.minW ?? 1);
  const minH = Math.max(1, next.minH ?? 1);
  const maxW = Math.min(constraints.cols, next.maxW ?? constraints.cols);
  const rowLimit =
    typeof constraints.maxRows === "number" && Number.isFinite(constraints.maxRows)
      ? Math.max(1, constraints.maxRows)
      : Number.POSITIVE_INFINITY;
  const maxH = Math.min(rowLimit, next.maxH ?? rowLimit);

  if (minW > maxW || minH > maxH || minH > rowLimit) {
    return rejectItem(input.item);
  }

  next.w = Math.max(minW, Math.min(maxW, next.w));
  next.h = Math.max(minH, Math.min(maxH, next.h));

  const withRatio = applyAspectRatio(next, constraints.aspectRatio, minH, maxH);
  if (!withRatio) return rejectItem(input.item);
  next = withRatio;

  next.x = Math.max(0, Math.min(next.x, constraints.cols - next.w));
  next.y = Math.max(0, next.y);
  if (Number.isFinite(rowLimit) && next.y + next.h > rowLimit) {
    next.y = Math.max(0, rowLimit - next.h);
  }

  next.x = snap(next.x, constraints.stepX);
  next.y = snap(next.y, constraints.stepY);
  next.x = Math.max(0, Math.min(next.x, constraints.cols - next.w));
  next.y = Math.max(0, next.y);
  if (Number.isFinite(rowLimit) && next.y + next.h > rowLimit) {
    next.y = Math.max(0, rowLimit - next.h);
  }

  if (!satisfiesRegionAndStep(next, constraints)) {
    return rejectItem(input.item);
  }

  if (input.constraints.custom) {
    const customized = input.constraints.custom(cloneLayoutItem(next), input.operation);
    if (!customized) return rejectItem(input.item);
    next = cloneLayoutItem(customized);
  }
  if (input.itemConstraints?.custom) {
    const customized = input.itemConstraints.custom(cloneLayoutItem(next), input.operation);
    if (!customized) return rejectItem(input.item);
    next = cloneLayoutItem(customized);
  }

  if (next.i !== original.i) {
    return rejectItem(input.item);
  }
  if (
    original.static &&
    (next.x !== original.x ||
      next.y !== original.y ||
      next.w !== original.w ||
      next.h !== original.h)
  ) {
    return rejectItem(input.item);
  }

  const afterRatio = applyAspectRatio(next, constraints.aspectRatio, minH, maxH);
  if (!afterRatio) return rejectItem(input.item);
  next = afterRatio;

  if (!satisfiesRegionAndStep(next, constraints)) {
    return rejectItem(input.item);
  }

  if (next.x < 0 || next.x + next.w > constraints.cols || next.w < minW || next.h < minH) {
    return rejectItem(input.item);
  }
  if (Number.isFinite(rowLimit) && (next.y < 0 || next.y + next.h > rowLimit)) {
    return rejectItem(input.item);
  }

  return evaluateLayoutCandidate(start, [next], {
    cols: constraints.cols,
    maxRows: constraints.maxRows,
  });
}
