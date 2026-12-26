/**
 * Grid Engine - Collision Detection and Layout Utilities
 *
 * Core algorithms for collision detection, layout compaction, and element movement.
 * Inspired by react-grid-layout but with enhanced swap/push hybrid behavior.
 */

import { SWAP_ENTER_THRESHOLD } from "../constants";
import type { CollisionMode, CompactType, Layout, LayoutInput, LayoutItem, ResizeNeighbors } from "../layout-types";

interface CollisionRuntimeOptions {
  maxIterations?: number;
  maxPushItems?: number;
  maxRows?: number;
}

interface CollisionBudget {
  iterationsLeft: number;
  pushesLeft: number;
}

/** `applied` changed the layout, `unchanged` left it as is, `rejected` refused the operation. */
export type LayoutResolutionStatus = "applied" | "unchanged" | "rejected";

/** Why a `LayoutResolution` was rejected. */
export type LayoutRejectionReason =
  | "incomplete"
  | "collision"
  | "constraint"
  | "static"
  | "not-found"
  | "invalid-geometry";

/**
 * Result of a layout operation: `status`, the resulting `layout`, `changedIds` (items that
 * moved) and `unresolvedIds` (items that could not be placed), and a `reason` when rejected.
 */
export interface LayoutResolution {
  status: LayoutResolutionStatus;
  layout: Layout;
  changedIds: string[];
  unresolvedIds: string[];
  reason?: LayoutRejectionReason;
}

export interface LayoutValidityOptions {
  allowOverlap?: boolean;
  cols?: number;
  maxRows?: number;
}

export interface SwapCandidateOptions {
  /** Minimum overlap ratio needed to start swapping with a new item. */
  enterThreshold?: number;
  /** Minimum overlap ratio needed to keep the current swap candidate active. */
  exitThreshold?: number;
  /** Candidate currently active for this drag gesture. */
  activeCandidateId?: string | null;
}

/**
 * Clone a layout item
 */
export function cloneLayoutItem(item: LayoutItem): LayoutItem {
  return item.resizeHandles
    ? { ...item, resizeHandles: [...item.resizeHandles] }
    : { ...item };
}

/**
 * Clone an entire layout
 */
export function cloneLayout(layout: LayoutInput): Layout {
  return layout.map((item) => cloneLayoutItem(item));
}

/**
 * Get a layout item by ID
 */
export function getLayoutItem(layout: LayoutInput, id: string): LayoutItem | undefined {
  return layout.find((item) => item.i === id);
}

/**
 * Sort layout items by row (y) then column (x)
 */
export function sortLayoutItems(layout: LayoutInput, compactType: CompactType = "vertical"): Layout {
  if (compactType === "horizontal") {
    return [...layout].toSorted((a, b) => {
      if (a.x !== b.x) return a.x - b.x;
      return a.y - b.y;
    });
  }
  // Vertical or null
  return [...layout].toSorted((a, b) => {
    if (a.y !== b.y) return a.y - b.y;
    return a.x - b.x;
  });
}

/**
 * Check if two layout items collide (overlap)
 */
export function collides(item1: LayoutItem, item2: LayoutItem): boolean {
  if (item1.i === item2.i) return false;
  if (item1.x + item1.w <= item2.x) return false; // item1 is left of item2
  if (item1.x >= item2.x + item2.w) return false; // item1 is right of item2
  if (item1.y + item1.h <= item2.y) return false; // item1 is above item2
  if (item1.y >= item2.y + item2.h) return false; // item1 is below item2
  return true;
}

/**
 * Calculate overlap area between two items
 */
export function getOverlapArea(item1: LayoutItem, item2: LayoutItem): number {
  if (!collides(item1, item2)) return 0;

  const overlapX = Math.min(item1.x + item1.w, item2.x + item2.w) - Math.max(item1.x, item2.x);
  const overlapY = Math.min(item1.y + item1.h, item2.y + item2.h) - Math.max(item1.y, item2.y);

  return overlapX * overlapY;
}

/**
 * Calculate overlap percentage relative to the smaller item
 */
export function getOverlapPercentage(item1: LayoutItem, item2: LayoutItem): number {
  const overlapArea = getOverlapArea(item1, item2);
  if (overlapArea === 0) return 0;

  const smallerArea = Math.min(item1.w * item1.h, item2.w * item2.h);
  return overlapArea / smallerArea;
}

/**
 * Check if two items have the same dimensions
 */
export function hasSameDimensions(item1: LayoutItem, item2: LayoutItem): boolean {
  return item1.w === item2.w && item1.h === item2.h;
}

/**
 * Get the first colliding item in layout
 */
export function getFirstCollision(layout: LayoutInput, item: LayoutItem): LayoutItem | undefined {
  for (const layoutItem of layout) {
    if (collides(item, layoutItem)) {
      return layoutItem;
    }
  }
  return undefined;
}

/**
 * Get all colliding items in layout
 */
export function getAllCollisions(layout: Layout, item: LayoutItem): Layout {
  return layout.filter((layoutItem) => collides(item, layoutItem));
}

/** Ids of the items that overlap another item. */
export function collectOverlappingIds(layout: LayoutInput): string[] {
  const ids = new Set<string>();
  for (let i = 0; i < layout.length; i++) {
    const left = layout[i];
    if (!left) continue;
    for (let j = i + 1; j < layout.length; j++) {
      const right = layout[j];
      if (!right) continue;
      if (collides(left, right)) {
        ids.add(left.i);
        ids.add(right.i);
      }
    }
  }
  return [...ids];
}

/** Ids of the items whose box differs between `before` and `after`, or that were added or removed. */
export function collectChangedIds(before: LayoutInput, after: LayoutInput): string[] {
  const beforeById = new Map(before.map((item) => [item.i, item]));
  const afterById = new Map(after.map((item) => [item.i, item]));
  const changed = new Set<string>();

  for (const [id, afterItem] of afterById) {
    const beforeItem = beforeById.get(id);
    if (!beforeItem) {
      changed.add(id);
      continue;
    }
    if (
      beforeItem.x !== afterItem.x ||
      beforeItem.y !== afterItem.y ||
      beforeItem.w !== afterItem.w ||
      beforeItem.h !== afterItem.h
    ) {
      changed.add(id);
    }
  }

  for (const id of beforeById.keys()) {
    if (!afterById.has(id)) changed.add(id);
  }

  return [...changed];
}

function isFinitePositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function isFiniteNonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

export function itemHasValidGeometry(
  item: LayoutItem,
  options: LayoutValidityOptions = {},
): boolean {
  if (typeof item.i !== "string" || item.i.length === 0) return false;
  if (!isFiniteNonNegative(item.x) || !isFiniteNonNegative(item.y)) return false;
  if (!isFinitePositive(item.w) || !isFinitePositive(item.h)) return false;
  if (typeof options.cols === "number" && Number.isFinite(options.cols) && options.cols > 0) {
    if (item.x + item.w > options.cols) return false;
  }
  if (
    typeof options.maxRows === "number" &&
    Number.isFinite(options.maxRows) &&
    options.maxRows > 0
  ) {
    if (item.y + item.h > options.maxRows) return false;
  }
  if (typeof item.minW === "number" && Number.isFinite(item.minW) && item.w < item.minW) {
    return false;
  }
  if (typeof item.minH === "number" && Number.isFinite(item.minH) && item.h < item.minH) {
    return false;
  }
  if (typeof item.maxW === "number" && Number.isFinite(item.maxW) && item.w > item.maxW) {
    return false;
  }
  if (typeof item.maxH === "number" && Number.isFinite(item.maxH) && item.h > item.maxH) {
    return false;
  }
  return true;
}

/** Structural checks for a new snapshot before geometric normalization. */
export interface LayoutSnapshotIssue {
  id: string;
  field: string;
}

export interface LayoutSnapshotDiagnostic {
  reason: "invalid-geometry";
  ids: string[];
  issues: LayoutSnapshotIssue[];
}

/** Structural check of an external layout: unique non-empty ids, finite `x`/`y`, positive finite `w`/`h`. Returns null when valid. */
export function diagnoseLayoutSnapshot(layout: LayoutInput): LayoutSnapshotDiagnostic | null {
  const seenIds = new Set<string>();
  const issues: LayoutSnapshotIssue[] = [];

  for (const item of layout) {
    const id = typeof item.i === "string" ? item.i : "";
    if (typeof item.i !== "string" || item.i.length === 0) {
      issues.push({ id, field: "i" });
    } else if (seenIds.has(item.i)) {
      issues.push({ id: item.i, field: "i" });
    }
    seenIds.add(item.i);
    if (!Number.isFinite(item.x)) issues.push({ id, field: "x" });
    if (!Number.isFinite(item.y)) issues.push({ id, field: "y" });
    if (!isFinitePositive(item.w)) issues.push({ id, field: "w" });
    if (!isFinitePositive(item.h)) issues.push({ id, field: "h" });
  }

  if (issues.length === 0) return null;
  return {
    reason: "invalid-geometry",
    ids: [...new Set(issues.map((issue) => issue.id))],
    issues,
  };
}

/** Ids of the items with invalid structure; empty when the layout is valid. */
export function diagnoseLayoutStructure(layout: LayoutInput): string[] {
  return diagnoseLayoutSnapshot(layout)?.ids ?? [];
}

/** The compaction that applies under a collision mode: `overlap` and `none` never compact. */
export function compactTypeForCollisionPolicy(
  compactType: CompactType | undefined,
  collisionMode?: CollisionMode,
): CompactType {
  if (collisionMode === "overlap" || collisionMode === "none") return null;
  return compactType ?? null;
}

/** Compacts `layout` only when the collision mode allows it; otherwise returns a copy. */
export function compactForCollisionPolicy(
  layout: LayoutInput,
  compactType: CompactType | undefined,
  cols: number,
  collisionMode?: CollisionMode,
): Layout {
  const effective = compactTypeForCollisionPolicy(compactType, collisionMode);
  if (!effective) return cloneLayout(layout);
  return compact(layout, effective, cols);
}

/** Checks a candidate layout against the base one and returns it as a `LayoutResolution`. */
export function evaluateLayoutCandidate(
  start: LayoutInput,
  candidate: LayoutInput,
  options: LayoutValidityOptions = {},
): LayoutResolution {
  return checkCandidate(start, candidate, options);
}

/** A local edit validates every changed box against the whole board, leaving unrelated boxes alone. */
export function evaluateLocalCandidate(
  start: LayoutInput,
  candidate: LayoutInput,
  options: LayoutValidityOptions,
): LayoutResolution {
  return checkCandidate(start, candidate, options, new Set(collectChangedIds(start, candidate)));
}

function checkCandidate(
  start: LayoutInput,
  candidate: LayoutInput,
  options: LayoutValidityOptions,
  changed?: Set<string>,
): LayoutResolution {
  const allowOverlap = options.allowOverlap === true;
  const invalidIds = diagnoseLayoutStructure(candidate);

  for (const item of candidate) {
    if ((!changed || changed.has(item.i)) && !itemHasValidGeometry(item, options)) {
      invalidIds.push(item.i);
    }
  }

  if (invalidIds.length > 0) {
    return {
      status: "rejected",
      layout: cloneLayout(start),
      changedIds: [],
      unresolvedIds: [...new Set(invalidIds)],
      reason: "invalid-geometry",
    };
  }

  const startById = new Map(start.map((item) => [item.i, item]));
  const movedStaticIds = candidate
    .filter((item) => {
      if (!item.static) return false;
      const original = startById.get(item.i);
      if (!original?.static) return false;
      return (
        original.x !== item.x ||
        original.y !== item.y ||
        original.w !== item.w ||
        original.h !== item.h
      );
    })
    .map((item) => item.i);

  if (movedStaticIds.length > 0) {
    return {
      status: "rejected",
      layout: cloneLayout(start),
      changedIds: [],
      unresolvedIds: movedStaticIds,
      reason: "static",
    };
  }

  const overlappingIds = allowOverlap
    ? []
    : changed
      ? candidate.filter((item) => changed.has(item.i) && getFirstCollision(candidate, item)).map((item) => item.i)
      : collectOverlappingIds(candidate);
  if (overlappingIds.length > 0) {
    return {
      status: "rejected",
      layout: cloneLayout(start),
      changedIds: [],
      unresolvedIds: overlappingIds,
      reason: "incomplete",
    };
  }

  const changedIds = changed ? [...changed] : collectChangedIds(start, candidate);
  if (changedIds.length === 0) {
    return {
      status: "unchanged",
      layout: cloneLayout(start),
      changedIds: [],
      unresolvedIds: [],
    };
  }

  return {
    status: "applied",
    layout: cloneLayout(candidate),
    changedIds,
    unresolvedIds: [],
  };
}

/** Moves one item to `x`/`y` under the given collision rules and returns a `LayoutResolution`; `moveElement` is the layout-only form. */
export function resolveMoveElement(
  layout: LayoutInput,
  item: LayoutItem,
  x: number,
  y: number,
  isUserAction: boolean,
  preventCollision: boolean,
  compactType: CompactType,
  cols: number,
  allowOverlap: boolean,
  options?: CollisionRuntimeOptions,
): LayoutResolution {
  const target = getLayoutItem(layout, item.i);
  if (!target) {
    return {
      status: "rejected",
      layout: cloneLayout(layout),
      changedIds: [],
      unresolvedIds: [item.i],
      reason: "not-found",
    };
  }

  const candidate = moveElement(
    layout,
    item,
    x,
    y,
    isUserAction,
    preventCollision,
    compactType,
    cols,
    allowOverlap,
    options,
  );

  return evaluateLayoutCandidate(layout, candidate, {
    allowOverlap,
    cols,
    maxRows: options?.maxRows,
  });
}

/**
 * Get the best swap candidate based on overlap
 */
function normalizeSwapThreshold(value: number | undefined, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

/**
 * Get the best swap candidate based on overlap.
 *
 * Uses hysteresis: a new candidate must cross `enterThreshold`, while the
 * current candidate remains active until it falls below `exitThreshold`.
 */
export function getBestSwapCandidate(
  layout: Layout,
  item: LayoutItem,
  options: SwapCandidateOptions = {},
): LayoutItem | undefined {
  const enterThreshold = normalizeSwapThreshold(options.enterThreshold, SWAP_ENTER_THRESHOLD);
  const exitThreshold = Math.min(
    enterThreshold,
    normalizeSwapThreshold(options.exitThreshold, enterThreshold),
  );
  const activeCandidate =
    options.activeCandidateId && options.activeCandidateId !== item.i
      ? getLayoutItem(layout, options.activeCandidateId)
      : undefined;

  if (activeCandidate && !activeCandidate.static) {
    const activeOverlap = getOverlapPercentage(item, activeCandidate);
    if (activeOverlap >= exitThreshold) {
      return activeCandidate;
    }
  }

  let bestCandidate: LayoutItem | undefined;
  let bestOverlap = 0;

  for (const layoutItem of layout) {
    if (layoutItem.i === item.i || layoutItem.static) continue;

    const overlap = getOverlapPercentage(item, layoutItem);
    if (overlap > bestOverlap && overlap >= enterThreshold) {
      bestOverlap = overlap;
      bestCandidate = layoutItem;
    }
  }

  return bestCandidate;
}

/**
 * Move an item to a new position, handling collisions.
 *
 * Faithful re-implementation of react-grid-layout's moveElement:
 * - Clones the layout once at the top (returns a new layout, does NOT mutate input)
 * - Sorts layout before processing collisions (respects movement direction)
 * - Uses separate collidesWith/itemToMove pattern in the cascade function
 * - Tries moving UP/LEFT before pushing DOWN/RIGHT
 */
export function moveElement(
  layout: LayoutInput,
  item: LayoutItem,
  x: number,
  y: number,
  isUserAction: boolean,
  preventCollision: boolean,
  compactType: CompactType,
  cols: number,
  allowOverlap: boolean,
  options?: CollisionRuntimeOptions,
): Layout {
  if (item.static) return cloneLayout(layout);

  // Clone the layout once — all subsequent mutations operate on this clone
  const newLayout = cloneLayout(layout);
  const movedItem = getLayoutItem(newLayout, item.i);
  if (!movedItem) return newLayout;

  const oldX = movedItem.x;
  const oldY = movedItem.y;

  if (x === oldX && y === oldY) return newLayout;

  // Clamp to grid bounds
  movedItem.x = Math.max(0, Math.min(x, cols - movedItem.w));
  movedItem.y = Math.max(0, y);

  if (allowOverlap) return newLayout;

  // Sort so collisions are resolved in correct spatial order.
  // When moving UP, reverse order so items above are processed first.
  let sorted = sortLayoutItems(newLayout, compactType);
  const movingUp =
    (compactType === "vertical" && y < oldY) || (compactType === "horizontal" && x < oldX);
  if (movingUp) sorted = sorted.toReversed();

  const collisions = getAllCollisions(sorted, movedItem);

  if (preventCollision && collisions.length > 0) {
    // Revert — collision-prevention mode blocks the move
    movedItem.x = oldX;
    movedItem.y = oldY;
    return newLayout;
  }

  // Track moved items to prevent infinite cascade loops.
  // A map by id (not a depth counter) means every item is processed at most
  // once per drag frame — no hard truncation of valid cascades.
  const moved: MovedItems = new Map([[movedItem.i, movedItem]]);
  const budget: CollisionBudget = {
    iterationsLeft: Math.max(1, options?.maxIterations ?? Number.POSITIVE_INFINITY),
    pushesLeft: Math.max(1, options?.maxPushItems ?? Number.POSITIVE_INFINITY),
  };

  for (const collision of collisions) {
    if (budget.iterationsLeft <= 0 || budget.pushesLeft <= 0) break;
    if (moved.has(collision.i)) continue;

    if (collision.static) {
      // Static item cannot move — push the dragged item away instead.
      // movedItem.i is pre-loaded in moved to act as an anchor, but that
      // guard also prevents it from being pushed by the cascade helper.
      // Temporarily remove it so moveElementAwayFromCollision can actually
      // move it; shiftItem will re-add it once it finds a new position.
      moved.delete(movedItem.i);
      moveElementAwayFromCollision(
        newLayout,
        collision,
        movedItem,
        isUserAction,
        compactType,
        cols,
        moved,
        budget,
      );
    } else {
      // Push the colliding item out of the way
      moveElementAwayFromCollision(
        newLayout,
        movedItem,
        collision,
        isUserAction,
        compactType,
        cols,
        moved,
        budget,
      );
    }
  }

  return newLayout;
}

/**
 * Move `itemToMove` away from `collidesWith`.
 *
 * Strategy (mirrors react-grid-layout):
 * 1. On first user-action frame: attempt to place itemToMove ABOVE/LEFT of
 *    collidesWith (respecting compactType). If that slot is free, use it.
 * 2. Otherwise: nudge itemToMove DOWN/RIGHT by 1 cell and cascade.
 *
 * Using `moved` (instead of a depth counter) ensures every item is only
 * processed once per drag frame — clean anti-cycle without truncating the cascade.
 */
function moveElementAwayFromCollision(
  layout: Layout,
  collidesWith: LayoutItem,
  itemToMove: LayoutItem,
  isUserAction: boolean,
  compactType: CompactType,
  cols: number,
  moved: MovedItems,
  budget: CollisionBudget,
): void {
  if (budget.iterationsLeft <= 0 || budget.pushesLeft <= 0) return;
  if (moved.has(itemToMove.i)) return;

  // treat null compactType as vertical (items push down by default)
  const compactH = compactType === "horizontal";
  const compactV = !compactH; // vertical or null → vertical push
  const preventCollision = collidesWith.static ?? false;

  // ── Try moving ABOVE / LEFT first (only on the primary user-action frame) ──
  if (isUserAction) {
    const fakeItem: LayoutItem = {
      i: "-1",
      x: compactH ? Math.max(collidesWith.x - itemToMove.w, 0) : itemToMove.x,
      y: compactV ? Math.max(collidesWith.y - itemToMove.h, 0) : itemToMove.y,
      w: itemToMove.w,
      h: itemToMove.h,
    };

    if (!getFirstCollision(layout, fakeItem)) {
      // Slot above/left is free — shift there
      shiftItem(
        layout,
        itemToMove,
        compactH ? fakeItem.x : itemToMove.x,
        compactV ? fakeItem.y : itemToMove.y,
        preventCollision,
        compactType,
        cols,
        moved,
        budget,
      );
      return;
    }
  }

  // ── Default: push to just AFTER collidesWith — avoids multi-step cascades ──
  // Place itemToMove at y = collidesWith.y + collidesWith.h (or x equivalent)
  // so one call is enough to clear the collision, no infinite +1 loops.
  shiftItem(
    layout,
    itemToMove,
    compactH ? collidesWith.x + collidesWith.w : itemToMove.x,
    compactV ? collidesWith.y + collidesWith.h : itemToMove.y,
    preventCollision,
    compactType,
    cols,
    moved,
    budget,
  );
}

/**
 * Items a cascade already placed, by id. The values are the same objects as in the
 * mutated layout, so the "advance past moved siblings" loops read them without a
 * `layout.find` per moved item (that lookup made large cascades O(n²)).
 */
type MovedItems = Map<string, LayoutItem>;

/**
 * Direct-mutation helper: moves `item` to (x, y), marks it moved, then
 * recursively resolves new collisions created by the move.
 *
 * Operates on an already-cloned layout — mutation here is intentional.
 */
function shiftItem(
  layout: Layout,
  item: LayoutItem,
  x: number,
  y: number,
  preventCollision: boolean,
  compactType: CompactType,
  cols: number,
  moved: MovedItems,
  budget: CollisionBudget,
  descendant = false,
): void {
  if (budget.iterationsLeft <= 0 || budget.pushesLeft <= 0) return;
  if (moved.has(item.i)) return;

  const oldX = item.x;
  const oldY = item.y;
  let newX = Math.max(0, Math.min(x, cols - item.w));
  let newY = Math.max(0, y);

  // Direct siblings and descendants can share a destination. Skip boxes already
  // placed by this cascade, since they cannot move again on the same frame.
  // Compaction already orders direct siblings. Preserve that order.
  if (!preventCollision && (descendant || compactType === null)) {
    const horizontal = compactType === "horizontal";
    const candidate = { ...item, x: newX, y: newY };
    let previous;
    do {
      previous = horizontal ? candidate.x : candidate.y;
      for (const placed of moved.values()) {
        if (!collides(candidate, placed)) continue;
        if (horizontal) candidate.x = Math.min(cols - item.w, placed.x + placed.w);
        else candidate.y = placed.y + placed.h;
      }
    } while ((horizontal ? candidate.x : candidate.y) > previous);
    newX = candidate.x;
    newY = candidate.y;
  }

  if (newX === oldX && newY === oldY) return;

  item.x = newX;
  item.y = newY;
  moved.set(item.i, item);
  budget.iterationsLeft -= 1;
  budget.pushesLeft -= 1;

  const collisions = getAllCollisions(layout, item);

  if (preventCollision && collisions.length > 0) {
    // Revert — static item context requires no movement
    item.x = oldX;
    item.y = oldY;
    moved.delete(item.i);
    return;
  }

  const compactH = compactType === "horizontal";

  for (const collision of collisions) {
    if (moved.has(collision.i) || collision.static) continue;

    const targetX = compactH ? newX + item.w : collision.x;
    const targetY = compactH ? collision.y : newY + item.h;

    shiftItem(
      layout,
      collision,
      targetX,
      targetY,
      preventCollision,
      compactType,
      cols,
      moved,
      budget,
      true,
    );
  }
}

/**
 * Check if a swap between two items is valid
 * Both items must fit in their new positions without colliding with other items
 */
export function canSwapElements(
  layout: Layout,
  item1Id: string,
  item2Id: string,
  cols: number,
): boolean {
  const item1 = getLayoutItem(layout, item1Id);
  const item2 = getLayoutItem(layout, item2Id);

  if (!(item1 && item2)) return false;
  if (item1.static || item2.static) return false;

  // Create test items at swapped positions
  const item1AtPos2 = { ...item1, x: item2.x, y: item2.y };
  const item2AtPos1 = { ...item2, x: item1.x, y: item1.y };

  // Check bounds for both items
  if (item1AtPos2.x + item1AtPos2.w > cols || item1AtPos2.x < 0) return false;
  if (item2AtPos1.x + item2AtPos1.w > cols || item2AtPos1.x < 0) return false;
  if (item1AtPos2.y < 0 || item2AtPos1.y < 0) return false;

  // Get all other items (excluding the two being swapped)
  const otherItems = layout.filter((item) => item.i !== item1Id && item.i !== item2Id);

  // Check if item1 at position2 collides with any other item
  for (const other of otherItems) {
    if (collides(item1AtPos2, other)) return false;
  }

  // Check if item2 at position1 collides with any other item
  for (const other of otherItems) {
    if (collides(item2AtPos1, other)) return false;
  }

  // Check if the swapped items would collide with each other
  // (this can happen if they have different sizes)
  if (collides(item1AtPos2, item2AtPos1)) return false;

  return true;
}

/**
 * Try to resolve a resize collision by shrinking the colliding item
 * ("squeeze" behavior) rather than pushing it away.
 *
 * When a resize expands into an adjacent item, the neighbor is shrunk on the
 * overlapping axis instead of being cascade-pushed to another row/column:
 * - Resize LEFT  → shrink LEFT  neighbor's width (right edge held in place)
 * - Resize RIGHT → shrink RIGHT neighbor (move its x, shrink w)
 * - Resize UP    → shrink TOP   neighbor's height (bottom edge held in place)
 * - Resize DOWN  → shrink BOTTOM neighbor (move its y, shrink h)
 *
 * Falls back to push (returns false) only when the resulting size would
 * violate the item's minW / minH constraints.
 *
 * Mutates the item directly — operates on an already-cloned layout.
 */
function trySqueeze(item: LayoutItem, resized: LayoutItem): boolean {
  if (item.static) return false;

  // ── LEFT: item's right edge protrudes into resized from the left ───────────
  if (item.x < resized.x && item.x + item.w > resized.x) {
    const newW = resized.x - item.x;
    if (newW >= (item.minW ?? 1)) {
      item.w = newW;
      return true;
    }
  }

  // ── RIGHT: item's left edge is inside resized's right region ───────────────
  if (item.x >= resized.x && item.x < resized.x + resized.w) {
    const newX = resized.x + resized.w;
    const newW = item.x + item.w - newX; // item's right edge stays fixed
    if (newW >= (item.minW ?? 1)) {
      item.x = newX;
      item.w = newW;
      return true;
    }
  }

  // ── TOP: item's bottom edge protrudes into resized from above ──────────────
  if (item.y < resized.y && item.y + item.h > resized.y) {
    const newH = resized.y - item.y;
    if (newH >= (item.minH ?? 1)) {
      item.h = newH;
      return true;
    }
  }

  // ── BOTTOM: item's top edge is inside resized's bottom region ──────────────
  if (item.y >= resized.y && item.y < resized.y + resized.h) {
    const newY = resized.y + resized.h;
    const newH = item.y + item.h - newY; // item's bottom edge stays fixed
    if (newH >= (item.minH ?? 1)) {
      item.y = newY;
      item.h = newH;
      return true;
    }
  }

  return false;
}

/**
 * Resolve collisions caused by a resize operation.
 *
 * Strategy (per colliding item):
 * 1. Try **squeeze**: shrink the colliding item on the overlapping axis.
 *    This keeps inline neighbors in place without a cascade push.
 *    Example: resizing item A leftward into item B → shrink B's width.
 * 2. Fallback to **cascade push** when squeeze would violate minW/minH.
 *
 * Operates on an already-cloned layout (mutation is intentional).
 */
export function resolveResizeCollisions(
  layout: Layout,
  resizedItemId: string,
  compactType: CompactType,
  cols: number,
  options?: CollisionRuntimeOptions,
): Layout {
  const resizedItem = getLayoutItem(layout, resizedItemId);
  if (!resizedItem) return layout;

  const compactH = compactType === "horizontal";
  const budget: CollisionBudget = {
    iterationsLeft: Math.max(1, options?.maxIterations ?? Number.POSITIVE_INFINITY),
    pushesLeft: Math.max(1, options?.maxPushItems ?? Number.POSITIVE_INFINITY),
  };
  // Sort so items closest to the resized item are processed first
  const sorted = sortLayoutItems(layout, compactType);
  // The resized item is fixed — mark as already processed
  const moved: MovedItems = new Map([[resizedItemId, resizedItem]]);

  for (const item of sorted) {
    if (budget.iterationsLeft <= 0 || budget.pushesLeft <= 0) break;
    if (moved.has(item.i) || item.static) continue;
    if (!collides(resizedItem, item)) continue;

    // First: try squeeze (shrink neighbor on the collision axis)
    if (trySqueeze(item, resizedItem)) {
      moved.set(item.i, item);
      continue;
    }

    // Fallback: cascade-push beyond the resized item's trailing edge.
    //
    // Problem: multiple items can each collide *directly* with the resized item
    // (e.g. B at y=1 and C at y=3 when resized grows to h=5).  A naive
    // `shiftItem(item, resized.y + resized.h)` sends ALL of them to the same
    // Y, and when C lands on the already-moved B the `moved` guard in
    // shiftItem skips B → overlap stays.
    //
    // Fix: advance the push target past every already-moved sibling that
    // shares the same column space before calling shiftItem.  The while loop
    // handles the case where advancing past item A creates a new collision with
    // item B (both axes converge in one pass because each iteration only
    // increases the target).
    let targetX = compactH ? resizedItem.x + resizedItem.w : item.x;
    let targetY = compactH ? item.y : resizedItem.y + resizedItem.h;

    let advanced = true;
    let advanceLoops = 0;
    const maxAdvanceLoops = Math.max(1, budget.iterationsLeft);
    while (advanced && advanceLoops < maxAdvanceLoops) {
      advanced = false;
      advanceLoops += 1;
      for (const movedItem of moved.values()) {
        if (movedItem === resizedItem) continue;
        const candidate = { ...item, x: targetX, y: targetY };
        if (collides(candidate, movedItem)) {
          if (compactH) {
            targetX = Math.max(targetX, movedItem.x + movedItem.w);
          } else {
            targetY = Math.max(targetY, movedItem.y + movedItem.h);
          }
          advanced = true;
        }
      }
    }

    shiftItem(layout, item, targetX, targetY, false, compactType, cols, moved, budget);
  }

  return layout;
}

type GridBox = Pick<LayoutItem, "x" | "y" | "w" | "h">;

/**
 * A stretch that keeps its left or top edge stops at the grid edge; without this the item
 * would move back to fit, into the neighbours behind it.
 */
export function stopAtGridEdge<Target extends GridBox>(
  item: GridBox,
  target: Target,
  cols: number,
  maxRows: number | null | undefined,
): Target {
  return {
    ...target,
    w: target.x === item.x ? Math.min(target.w, cols - item.x) : target.w,
    h:
      target.y === item.y && typeof maxRows === "number"
        ? Math.min(target.h, maxRows - item.y)
        : target.h,
  };
}

/**
 * The biggest part of `item` left outside `box` on one side, keeping its minimum size
 * (1×1 by default). Ties go to the left, right, top, then bottom part. Null when the item
 * is static, not resizable, or has nothing left to give.
 */
function trimOutside(
  item: LayoutItem,
  box: LayoutItem,
  accepts: (item: LayoutItem) => boolean,
): LayoutItem | null {
  if (item.static || item.isResizable === false) return null;
  const parts = [
    { ...item, w: box.x - item.x },
    { ...item, x: box.x + box.w, w: item.x + item.w - box.x - box.w },
    { ...item, h: box.y - item.y },
    { ...item, y: box.y + box.h, h: item.y + item.h - box.y - box.h },
  ];
  return (
    parts
      .filter(
        (part) =>
          part.w >= Math.max(1, item.minW ?? 1) &&
          part.h >= Math.max(1, item.minH ?? 1) &&
          accepts(part),
      )
      .sort((a, b) => b.w * b.h - a.w * a.h)[0] ?? null
  );
}

const toward = (delta: number, step: number) => Math.sign(delta) * Math.min(step, Math.abs(delta));

/** Every step of one axis from the span the item has to the span it asks for. */
function spanSteps(start: number, size: number, nextStart: number, nextSize: number) {
  const startDelta = nextStart - start;
  const endDelta = nextStart + nextSize - (start + size);
  const steps = Math.ceil(Math.max(Math.abs(startDelta), Math.abs(endDelta)));
  return Array.from({ length: steps + 1 }, (_, step) => {
    const from = start + toward(startDelta, step);
    return { from, size: start + size + toward(endDelta, step) - from };
  });
}

/**
 * The `shrink` resize: neighbours give up cells to `target`. When one of them cannot give
 * enough, the item stops at the largest box on the way to `target` that they can all make
 * room for. `layout` is the layout when the resize started, so going back restores them.
 */
function shrinkResizeNeighbors(
  layout: Layout,
  item: LayoutItem,
  target: GridBox,
  accepts: (item: LayoutItem) => boolean,
): Layout {
  const resizedTo = (box: GridBox): Layout | null => {
    const resized = { ...item, ...box };
    if (!accepts(resized)) return null;
    const next: Layout = [];
    for (const other of layout) {
      if (other.i === item.i) {
        next.push(resized);
        continue;
      }
      const left = collides(resized, other) ? trimOutside(other, resized, accepts) : other;
      if (!left) return null;
      next.push(left);
    }
    return next;
  };

  const direct = resizedTo(target);
  if (direct) return direct;

  const rows = spanSteps(item.y, item.h, target.y, target.h);
  const boxes = spanSteps(item.x, item.w, target.x, target.w)
    .flatMap((col) =>
      rows.map((row) => ({ x: col.from, y: row.from, w: col.size, h: row.size })),
    )
    .sort((a, b) => b.w * b.h - a.w * a.h);
  for (const box of boxes) {
    const next = resizedTo(box);
    if (next) return next;
  }
  return layout;
}

export interface ResolveResizeOperationInput {
  originalLayout: LayoutInput;
  itemId: string;
  w: number;
  h: number;
  x: number;
  y: number;
  cols: number;
  compactType: CompactType;
  allowOverlap: boolean;
  preventCollision?: boolean;
  maxRows?: number;
  maxIterations?: number;
  maxPushItems?: number;
  /**
   * `"shrink"` makes neighbours give up cells instead of being pushed, also with
   * `preventCollision`. No effect with `allowOverlap`. Default `"push"`.
   */
  resizeNeighbors?: ResizeNeighbors;
  /** With `"shrink"`: whether a box the resize would produce is allowed. */
  acceptsItem?: (item: LayoutItem) => boolean;
}

/** Resizes one item under the given collision rules and returns a `LayoutResolution`. */
export function resolveResizeOperation(input: ResolveResizeOperationInput): LayoutResolution {
  let working = cloneLayout(input.originalLayout);
  const item = getLayoutItem(working, input.itemId);
  if (!item) {
    return {
      status: "rejected",
      layout: cloneLayout(input.originalLayout),
      changedIds: [],
      unresolvedIds: [input.itemId],
      reason: "not-found",
    };
  }

  if (item.static) {
    return {
      status: "unchanged",
      layout: cloneLayout(input.originalLayout),
      changedIds: [],
      unresolvedIds: [],
    };
  }

  const rowLimit =
    typeof input.maxRows === "number" && Number.isFinite(input.maxRows)
      ? Math.max(1, input.maxRows)
      : null;
  const minW = item.minW ?? 1;
  const minH = item.minH ?? 1;
  const maxW = item.maxW ?? input.cols;
  const maxH = item.maxH ?? Number.POSITIVE_INFINITY;
  const fit =
    input.resizeNeighbors === "shrink" && !input.allowOverlap
      ? stopAtGridEdge(item, input, input.cols, rowLimit)
      : input;
  const requestedW = Math.max(minW, Math.min(fit.w, maxW));
  const requestedH = Math.max(minH, Math.min(fit.h, maxH));
  if (requestedW > input.cols || (rowLimit !== null && requestedH > rowLimit)) {
    return {
      status: "rejected",
      layout: cloneLayout(input.originalLayout),
      changedIds: [],
      unresolvedIds: [input.itemId],
      reason: "constraint",
    };
  }
  const shrinks = input.resizeNeighbors === "shrink" && !input.allowOverlap;
  const start = { ...item };
  item.w = requestedW;
  item.h = requestedH;
  item.x = Math.max(0, Math.min(input.x, input.cols - item.w));
  item.y = Math.max(0, input.y);
  if (rowLimit !== null && item.y + item.h > rowLimit) {
    item.y = Math.max(0, rowLimit - item.h);
  }
  if (
    item.w < minW ||
    item.h < minH ||
    item.x + item.w > input.cols ||
    (rowLimit !== null && item.y + item.h > rowLimit)
  ) {
    return {
      status: "rejected",
      layout: cloneLayout(input.originalLayout),
      changedIds: [],
      unresolvedIds: [input.itemId],
      reason: "constraint",
    };
  }

  if (shrinks) {
    working = shrinkResizeNeighbors(
      cloneLayout(input.originalLayout),
      start,
      item,
      input.acceptsItem ?? (() => true),
    );
  } else if (input.preventCollision && !input.allowOverlap) {
    if (getAllCollisions(working, item).length > 0) {
      return {
        status: "rejected",
        layout: cloneLayout(input.originalLayout),
        changedIds: [],
        unresolvedIds: [input.itemId],
        reason: "collision",
      };
    }
  } else if (!input.allowOverlap) {
    resolveResizeCollisions(working, input.itemId, input.compactType, input.cols, {
      maxIterations: input.maxIterations,
      maxPushItems: input.maxPushItems,
    });
  }

  const candidate = !input.allowOverlap && input.compactType
    ? compact(working, input.compactType, input.cols)
    : working;

  const evaluate = input.compactType ? evaluateLayoutCandidate : evaluateLocalCandidate;
  return evaluate(input.originalLayout, candidate, {
    allowOverlap: input.allowOverlap,
    cols: input.cols,
    maxRows: input.maxRows,
  });
}

/**
 * Swap positions between two items
 */
export function swapElements(layout: Layout, item1Id: string, item2Id: string): Layout {
  const newLayout = cloneLayout(layout);
  const item1 = getLayoutItem(newLayout, item1Id);
  const item2 = getLayoutItem(newLayout, item2Id);

  if (!(item1 && item2)) return layout;
  if (item1.static || item2.static) return layout;

  // Swap positions
  const tempX = item1.x;
  const tempY = item1.y;
  item1.x = item2.x;
  item1.y = item2.y;
  item2.x = tempX;
  item2.y = tempY;

  return newLayout;
}

/**
 * Adaptive swap: exchange BOTH position AND dimensions between two items.
 *
 * Classical `swapElements` only swaps x/y, so items with different sizes can
 * collide with their neighbours after the swap.  Adaptive swap makes each item
 * take the OTHER item's exact bounding box (x, y, w, h), so there is never a
 * size mismatch and no secondary collisions can occur.
 *
 * Use this when `collisionMode = "swap"` and the dragged item does not fit the
 * target slot at its own size (different dimensions).  Enabling it through the
 * `adaptiveSwap` prop activates this path automatically when needed.
 */
export function adaptiveSwapElements(layout: Layout, item1Id: string, item2Id: string): Layout {
  const newLayout = cloneLayout(layout);
  const item1 = getLayoutItem(newLayout, item1Id);
  const item2 = getLayoutItem(newLayout, item2Id);

  if (!(item1 && item2)) return layout;
  if (item1.static || item2.static) return layout;

  // Guard: each item must be able to accept the other's dimensions without
  // violating its own minW / minH / maxW / maxH constraints.
  // If either item can't fit the other's size, refuse the swap silently
  // (the fallback push path in onDrag will kick in).
  if (
    item2.w < (item1.minW ?? 1) ||
    item2.h < (item1.minH ?? 1) ||
    item2.w > (item1.maxW ?? Number.POSITIVE_INFINITY) ||
    item2.h > (item1.maxH ?? Number.POSITIVE_INFINITY) ||
    item1.w < (item2.minW ?? 1) ||
    item1.h < (item2.minH ?? 1) ||
    item1.w > (item2.maxW ?? Number.POSITIVE_INFINITY) ||
    item1.h > (item2.maxH ?? Number.POSITIVE_INFINITY)
  ) {
    return layout; // Constraint violated — refuse the swap
  }

  // Capture item1's original bounds
  const { x: x1, y: y1, w: w1, h: h1 } = item1;

  // item1 takes item2's exact slot
  const m1 = item1 as LayoutItem & Record<string, unknown>;
  m1.x = item2.x;
  m1.y = item2.y;
  m1.w = item2.w;
  m1.h = item2.h;

  // item2 takes item1's original slot
  const m2 = item2 as LayoutItem & Record<string, unknown>;
  m2.x = x1;
  m2.y = y1;
  m2.w = w1;
  m2.h = h1;

  return newLayout;
}

/**
 * Compact layout - move items up/left to fill gaps
 */
export function compact(layout: LayoutInput, compactType: CompactType, cols: number): Layout {
  if (!compactType) return cloneLayout(layout);

  const statics = layout.filter((item) => item.static);
  const sorted = sortLayoutItems(layout, compactType);
  const out: Layout = [];
  const integerVertical =
    compactType === "vertical" &&
    sorted.every((item) => Number.isInteger(item.x) && Number.isInteger(item.w) && item.w > 0);
  const columnBottoms = integerVertical ? new Float64Array(Math.max(0, cols)) : null;

  for (const item of sorted) {
    if (item.static) {
      const placed = cloneLayoutItem(item);
      out.push(placed);
      if (columnBottoms) recordColumnBottoms(columnBottoms, placed, cols);
      continue;
    }

    const newItem = cloneLayoutItem(item);
    if (newItem.w > cols) {
      newItem.w = cols;
    }

    if (compactType === "vertical") {
      newItem.y =
        columnBottoms && Number.isInteger(newItem.x) && Number.isInteger(newItem.w)
          ? compactItemVerticalBottoms(columnBottoms, newItem, cols)
          : compactItemVertical(out, newItem);
    } else if (compactType === "horizontal") {
      const position = compactItemHorizontal(out, newItem, statics, cols);
      newItem.x = position.x;
      newItem.y = position.y;
    }

    newItem.x = Math.max(0, Math.min(newItem.x, cols - newItem.w));
    newItem.y = Math.max(0, newItem.y);

    out.push(newItem);
    if (columnBottoms) recordColumnBottoms(columnBottoms, newItem, cols);
  }

  const byId = new Map(out.map((item) => [item.i, item]));
  return layout.map((item) => byId.get(item.i) ?? cloneLayoutItem(item));
}

function recordColumnBottoms(bottoms: Float64Array, item: LayoutItem, cols: number): void {
  const start = Math.max(0, item.x);
  const end = Math.min(cols, item.x + item.w);
  const bottom = item.y + item.h;
  for (let column = start; column < end; column++) {
    if (bottom > bottoms[column]!) bottoms[column] = bottom;
  }
}

function compactItemVerticalBottoms(
  bottoms: Float64Array,
  item: LayoutItem,
  cols: number,
): number {
  let y = 0;
  const start = Math.max(0, item.x);
  const end = Math.min(cols, item.x + item.w);
  for (let column = start; column < end; column++) {
    const bottom = bottoms[column]!;
    if (bottom > y) y = bottom;
  }
  return y;
}

/**
 * Compact item vertically against already-placed items (earlier in sort order).
 * Later statics are not obstacles above the packed position.
 */
function compactItemVertical(placed: Layout, item: LayoutItem): number {
  let y = 0;
  for (const other of placed) {
    if (other.i === item.i) continue;
    if (other.x + other.w <= item.x || other.x >= item.x + item.w) continue;
    const bottom = other.y + other.h;
    if (bottom > y) y = bottom;
  }
  return y;
}

/**
 * Compact item horizontally (move left as much as possible)
 * Based on react-grid-layout's compactItemHorizontal
 */
function compactItemHorizontal(
  layout: Layout,
  item: LayoutItem,
  statics: Layout,
  cols: number,
): { x: number; y: number } {
  const compareWith = [...layout, ...statics];
  const width = Math.min(item.w, cols);
  const startY = Math.max(item.y, 0);

  const firstFreeX = (y: number): number | null => {
    const maxX = cols - width;
    for (let x = 0; x <= maxX; x++) {
      const testItem = { ...item, x, y, w: width };
      if (!getFirstCollision(compareWith, testItem)) return x;
    }
    return null;
  };

  const xAtCurrent = firstFreeX(startY);
  if (xAtCurrent !== null) return { x: xAtCurrent, y: startY };

  const candidateYs = new Set<number>([0]);
  for (const placed of compareWith) {
    if (placed.i === item.i) continue;
    candidateYs.add(Math.max(0, placed.y));
    candidateYs.add(Math.max(0, placed.y + placed.h));
  }

  const orderedYs = [...candidateYs].toSorted((left, right) => left - right);
  for (const y of orderedYs) {
    if (y === startY) continue;
    const x = firstFreeX(y);
    if (x !== null) return { x, y };
  }

  const occupiedBottom = compareWith.reduce((max, placed) => Math.max(max, placed.y + placed.h), 0);
  return {
    x: Math.max(0, Math.min(item.x, cols - width)),
    y: Math.max(startY, occupiedBottom),
  };
}

/**
 * Correct items that are out of bounds
 */
export function correctBounds(layout: LayoutInput, cols: number, maxRows?: number): Layout {
  const rowLimit =
    typeof maxRows === "number" && Number.isFinite(maxRows) ? Math.max(1, maxRows) : null;

  return layout.map((item) => {
    const newItem = cloneLayoutItem(item);

    // Clamp item width so it never exceeds the number of columns.
    // Without this, an over-wide item is pushed to x=0 but still extends
    // past the right boundary of the grid.
    if (newItem.w > cols) {
      newItem.w = cols;
    }

    // Correct x position
    if (newItem.x + newItem.w > cols) {
      newItem.x = Math.max(0, cols - newItem.w);
    }
    if (newItem.x < 0) {
      newItem.x = 0;
    }

    // Correct y position
    if (newItem.y < 0) {
      newItem.y = 0;
    }

    if (rowLimit !== null) {
      if (newItem.h > rowLimit) {
        newItem.h = rowLimit;
      }
      if (newItem.y + newItem.h > rowLimit) {
        newItem.y = Math.max(0, rowLimit - newItem.h);
      }
    }

    return newItem;
  });
}
