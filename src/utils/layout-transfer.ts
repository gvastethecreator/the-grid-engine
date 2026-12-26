import type { CollisionMode, CompactType, Layout, LayoutInput, LayoutItem } from "../layout-types";
import {
  cloneLayout,
  cloneLayoutItem,
  collectChangedIds,
  compactForCollisionPolicy,
  correctBounds,
  diagnoseLayoutStructure,
  evaluateLayoutCandidate,
  getLayoutItem,
  type LayoutResolution,
} from "./collision";
import {
  applyLayoutConstraints,
  layoutPolicyAllowsOverlap,
  layoutPolicyConstraints,
  mergeNumericConstraints,
  relayoutConstrainedItems,
  resolvedLayoutMeetsConstraints,
  type ApplyConstraintsInput,
  type ConstraintOperation,
  type LayoutConstraints,
  type LayoutPolicy,
} from "./constraints";
import { freeSlot } from "./free-slot";
import { resolveGridDrag, type DragResolutionConfig } from "../hooks/grid-layout-drag-model";
import { resolveGridResize, type ResizeTarget } from "../hooks/grid-layout-resize-model";

/** Placement constraints shared by palette insert and grid transfer. */
export type SharedPlacementConstraints = Pick<
  LayoutConstraints,
  "stepX" | "stepY" | "aspectRatio" | "allowedRegion" | "custom"
> & {
  collisionMode?: CollisionMode;
  compactType?: CompactType;
  itemConstraints?:
    | Record<string, ApplyConstraintsInput["itemConstraints"]>
    | ApplyConstraintsInput["itemConstraints"];
};

function constraintMapFor(
  map: SharedPlacementConstraints["itemConstraints"],
  itemId: string,
): Record<string, NonNullable<ApplyConstraintsInput["itemConstraints"]>> | undefined {
  if (!map) return undefined;
  const record = map as Record<string, unknown>;
  if (
    typeof record.stepX === "number" ||
    typeof record.stepY === "number" ||
    typeof record.aspectRatio === "number" ||
    typeof record.maxRows === "number" ||
    typeof record.custom === "function" ||
    (record.allowedRegion &&
      typeof record.allowedRegion === "object" &&
      typeof (record.allowedRegion as { x?: number }).x === "number")
  ) {
    return { [itemId]: map as NonNullable<ApplyConstraintsInput["itemConstraints"]> };
  }
  const out: Record<string, NonNullable<ApplyConstraintsInput["itemConstraints"]>> = {};
  for (const [key, value] of Object.entries(map)) {
    if (value) out[key] = value as NonNullable<ApplyConstraintsInput["itemConstraints"]>;
  }
  return out;
}

/** Input of {@link proposePaletteInsert}: the target layout, the new item, and the target cell. */
export interface PaletteInsertInput extends SharedPlacementConstraints {
  layout: LayoutInput;
  item: LayoutItem;
  x: number;
  y: number;
  cols: number;
  maxRows?: number;
  operation?: ConstraintOperation;
}

/**
 * Input of {@link proposeGridTransfer}. The optional snapshot ids reject a stale proposal:
 * when a current id differs from the one the gesture started with, the result is `rejected`.
 */
export interface GridTransferInput extends SharedPlacementConstraints {
  origin: LayoutInput;
  destination: LayoutInput;
  itemId: string;
  x: number;
  y: number;
  destinationCols: number;
  destinationMaxRows?: number;
  originSnapshotId?: string;
  destinationSnapshotId?: string;
  currentOriginSnapshotId?: string;
  currentDestinationSnapshotId?: string;
}

/** Joint result for both grids; `status` is `applied`, `unchanged`, or `rejected` (see `reason`). */
export interface GridTransferProposal {
  status: LayoutResolution["status"];
  originLayout: Layout;
  destinationLayout: Layout;
  changedIds: string[];
  unresolvedIds: string[];
  reason?: LayoutResolution["reason"];
}

/**
 * Proposes dropping a new item at a cell under the grid's collision policy and constraints.
 * Rejects an id that already exists. Pure: nothing changes until the parent accepts the layout.
 *
 * @example
 * const res = proposePaletteInsert({
 *   layout,
 *   item: { i: "new", x: 0, y: 0, w: 2, h: 2 },
 *   x: 4,
 *   y: 0,
 *   cols: 12,
 * });
 * if (res.status === "applied") setLayout(res.layout);
 */
export function proposePaletteInsert(input: PaletteInsertInput): LayoutResolution {
  if (input.layout.some((item) => item.i === input.item.i)) {
    return {
      status: "rejected",
      layout: cloneLayout(input.layout),
      changedIds: [],
      unresolvedIds: [input.item.i],
      reason: "constraint",
    };
  }

  const constrained = applyLayoutConstraints({
    item: { ...input.item, x: input.x, y: input.y },
    constraints: {
      cols: input.cols,
      maxRows: input.maxRows,
      stepX: input.stepX,
      stepY: input.stepY,
      aspectRatio: input.aspectRatio,
      allowedRegion: input.allowedRegion,
      custom: input.custom,
    },
    itemConstraints: constraintMapFor(input.itemConstraints, input.item.i)?.[input.item.i],
    operation: input.operation ?? "drop",
  });
  if (constrained.status === "rejected") {
    return {
      status: "rejected",
      layout: cloneLayout(input.layout),
      changedIds: [],
      unresolvedIds: constrained.unresolvedIds,
      reason: constrained.reason,
    };
  }

  const placed = constrained.layout[0] ?? cloneLayoutItem(input.item);
  const collisionMode = input.collisionMode ?? "push";
  const allowOverlap = collisionMode === "overlap" || collisionMode === "none";
  const compactType = insertionCompactType(collisionMode, input.compactType);
  const origin = cloneLayout(input.layout);
  const operation = input.operation ?? "drop";
  if (collisionMode === "blocking" || allowOverlap) {
    const candidate = [...origin, placed];
    const evaluated = evaluateLayoutCandidate(origin, candidate, {
      cols: input.cols,
      maxRows: input.maxRows,
      allowOverlap,
    });
    if (evaluated.status === "rejected") {
      return {
        status: "rejected",
        layout: origin,
        changedIds: [],
        unresolvedIds: evaluated.unresolvedIds,
        reason: evaluated.reason,
      };
    }
    const settled = relayoutConstrainedItems(
      evaluated.layout,
      {
        cols: input.cols,
        maxRows: input.maxRows,
        stepX: input.stepX,
        stepY: input.stepY,
        aspectRatio: input.aspectRatio,
        allowedRegion: input.allowedRegion,
        custom: input.custom,
      },
      constraintMapFor(input.itemConstraints, placed.i),
      operation,
      { allowOverlap, cols: input.cols, maxRows: input.maxRows },
    );
    if (settled.status === "rejected") {
      return {
        status: "rejected",
        layout: origin,
        changedIds: [],
        unresolvedIds: settled.unresolvedIds,
        reason: "constraint",
      };
    }
    const changedIds = collectChangedIds(origin, settled.layout);
    return {
      status: changedIds.length === 0 ? "unchanged" : "applied",
      layout: settled.layout,
      changedIds,
      unresolvedIds: [],
    };
  }
  const maxY = origin.reduce((max, item) => Math.max(max, item.y + item.h), 0);
  const ghost = cloneLayoutItem(placed);
  ghost.y = maxY + Math.max(1, placed.h);
  const withItem = [...origin, ghost];
  const config: DragResolutionConfig = {
    operation,
    cols: input.cols,
    collisionMode,
    compactType,
    adaptiveSwap: false,
    preventCollision: false,
    allowOverlap,
    collisionMaxIterations: Number.POSITIVE_INFINITY,
    collisionMaxPushItems: Number.POSITIVE_INFINITY,
    maxRows: input.maxRows,
    stepX: input.stepX,
    stepY: input.stepY,
    aspectRatio: input.aspectRatio,
    allowedRegion: input.allowedRegion,
    custom: input.custom,
    itemConstraints: constraintMapFor(input.itemConstraints, placed.i),
  };
  const resolved = resolveGridDrag({
    phase: "stop",
    originalLayout: withItem,
    currentLayout: withItem,
    itemId: placed.i,
    target: { x: placed.x, y: placed.y },
    config,
    activeCandidateId: null,
  });
  if (resolved.status === "rejected") {
    return {
      status: "rejected",
      layout: origin,
      changedIds: [],
      unresolvedIds: resolved.unresolvedIds.length > 0 ? resolved.unresolvedIds : [placed.i],
      reason: resolved.reason ?? "collision",
    };
  }
  const settled = relayoutConstrainedItems(
    resolved.layout,
    {
      cols: input.cols,
      maxRows: input.maxRows,
      stepX: input.stepX,
      stepY: input.stepY,
      aspectRatio: input.aspectRatio,
      allowedRegion: input.allowedRegion,
      custom: input.custom,
    },
    constraintMapFor(input.itemConstraints, placed.i),
    operation,
    { allowOverlap, cols: input.cols, maxRows: input.maxRows },
  );
  if (settled.status === "rejected") {
    return {
      status: "rejected",
      layout: origin,
      changedIds: [],
      unresolvedIds: settled.unresolvedIds,
      reason: "constraint",
    };
  }
  const changedIds = collectChangedIds(origin, settled.layout);
  return {
    status: changedIds.length === 0 ? "unchanged" : "applied",
    layout: settled.layout,
    changedIds,
    unresolvedIds: [],
  };
}

function insertionCompactType(
  collisionMode: CollisionMode,
  compactType: CompactType | undefined,
): CompactType {
  if (collisionMode === "blocking" || collisionMode === "overlap" || collisionMode === "none") {
    return null;
  }
  if (compactType === undefined) return "vertical";
  return compactType;
}

/**
 * Resolves moving one item from an origin grid to a destination grid in a single step, so
 * both layouts change together or neither does. Returns both layouts; the origin loses the
 * item only when the destination accepts it.
 */
export function proposeGridTransfer(input: GridTransferInput): GridTransferProposal {
  if (
    (input.originSnapshotId &&
      input.currentOriginSnapshotId &&
      input.originSnapshotId !== input.currentOriginSnapshotId) ||
    (input.destinationSnapshotId &&
      input.currentDestinationSnapshotId &&
      input.destinationSnapshotId !== input.currentDestinationSnapshotId)
  ) {
    return {
      status: "rejected",
      originLayout: cloneLayout(input.origin),
      destinationLayout: cloneLayout(input.destination),
      changedIds: [],
      unresolvedIds: [input.itemId],
      reason: "constraint",
    };
  }
  const moving = getLayoutItem(input.origin, input.itemId);
  if (!moving) {
    return {
      status: "rejected",
      originLayout: cloneLayout(input.origin),
      destinationLayout: cloneLayout(input.destination),
      changedIds: [],
      unresolvedIds: [input.itemId],
      reason: "not-found",
    };
  }

  if (input.destination.some((item) => item.i === input.itemId)) {
    return {
      status: "rejected",
      originLayout: cloneLayout(input.origin),
      destinationLayout: cloneLayout(input.destination),
      changedIds: [],
      unresolvedIds: [input.itemId],
      reason: "constraint",
    };
  }

  const insert = proposePaletteInsert({
    layout: input.destination,
    item: moving,
    x: input.x,
    y: input.y,
    cols: input.destinationCols,
    maxRows: input.destinationMaxRows,
    stepX: input.stepX,
    stepY: input.stepY,
    aspectRatio: input.aspectRatio,
    allowedRegion: input.allowedRegion,
    custom: input.custom,
    itemConstraints: input.itemConstraints,
    collisionMode: input.collisionMode,
    compactType: input.compactType,
    operation: "transfer",
  });

  if (insert.status === "rejected") {
    return {
      status: "rejected",
      originLayout: cloneLayout(input.origin),
      destinationLayout: cloneLayout(input.destination),
      changedIds: [],
      unresolvedIds: insert.unresolvedIds,
      reason: insert.reason,
    };
  }

  const originLayout = input.origin.filter((item) => item.i !== input.itemId);
  const changedIds = [...new Set([input.itemId, ...insert.changedIds])];
  return {
    status: "applied",
    originLayout,
    destinationLayout: insert.layout,
    changedIds,
    unresolvedIds: [],
  };
}

function handlesAreEqual(a: LayoutItem["resizeHandles"], b: LayoutItem["resizeHandles"]): boolean {
  if (a === b) return true;
  if (!a || !b) return !a && !b;
  if (a.length !== b.length) return false;
  return a.every((handle, index) => handle === b[index]);
}

/** Field-by-field equality of two layout items (geometry, limits, flags, layer, handles). */
export function layoutItemsAreEqual(a: LayoutItem, b: LayoutItem): boolean {
  return (
    a.i === b.i &&
    a.x === b.x &&
    a.y === b.y &&
    a.w === b.w &&
    a.h === b.h &&
    a.static === b.static &&
    a.minW === b.minW &&
    a.maxW === b.maxW &&
    a.minH === b.minH &&
    a.maxH === b.maxH &&
    a.isDraggable === b.isDraggable &&
    a.isResizable === b.isResizable &&
    a.isBounded === b.isBounded &&
    a.z === b.z &&
    handlesAreEqual(a.resizeHandles, b.resizeHandles)
  );
}

/** Order-independent layout equality: same ids with equal items. */
export function layoutsAreEqual(a: LayoutInput, b: LayoutInput): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  const bById = new Map<string, LayoutItem>();
  for (const item of b) bById.set(item.i, item);
  for (const itemA of a) {
    const itemB = bById.get(itemA.i);
    if (!itemB || !layoutItemsAreEqual(itemA, itemB)) return false;
  }
  return true;
}

/** One layout operation for `resolveLayoutOperation`. */
export type LayoutOperation =
  /** A layout set by code (`setLayout`). */
  | { kind: "programmatic"; layout: LayoutInput }
  /**
   * A layout from the controlled `layout` prop. Same rules as `programmatic`, plus two
   * differences: an incoming layout that already meets every constraint is kept when
   * compaction breaks a constraint, and a rejection returns a fallback that is valid for
   * the current policy (see `resolveLayoutOperation`).
   */
  | { kind: "external"; layout: LayoutInput }
  /** One resize preview frame, within the policy's collision budget. */
  | { kind: "resize-frame"; itemId: string; target: ResizeTarget }
  /** The end of a resize, without a collision budget. */
  | {
      kind: "resize-stop";
      itemId: string;
      target: ResizeTarget | null;
      lastValidDraft: Layout | null;
    }
  /** A new item dropped at `x`, `y` (palette insert). */
  | { kind: "insert"; item: LayoutItem; x: number; y: number; operation?: ConstraintOperation };

const rejectSnapshot = (
  base: Layout,
  unresolvedIds: string[],
  reason: LayoutResolution["reason"],
): LayoutResolution => ({ status: "rejected", layout: base, changedIds: [], unresolvedIds, reason });

function resolveLayoutSnapshot(
  policy: LayoutPolicy,
  base: Layout,
  layout: LayoutInput,
  kind: "programmatic" | "external",
): LayoutResolution {
  const malformedIds = diagnoseLayoutStructure(layout);
  if (malformedIds.length > 0) return rejectSnapshot(base, malformedIds, "invalid-geometry");

  const constraints = layoutPolicyConstraints(policy);
  const collision = {
    allowOverlap: layoutPolicyAllowsOverlap(policy),
    cols: policy.cols,
    maxRows: policy.maxRows,
  };
  const constrained: Layout = [];
  for (const item of layout) {
    const result = applyLayoutConstraints({
      item,
      constraints,
      itemConstraints: policy.itemConstraints?.[item.i],
      operation: "programmatic",
    });
    if (result.status === "rejected" || !result.layout[0]) {
      return rejectSnapshot(
        base,
        result.unresolvedIds.length > 0 ? result.unresolvedIds : [item.i],
        result.reason ?? "constraint",
      );
    }
    constrained.push(result.layout[0]);
  }

  const corrected = correctBounds(constrained, policy.cols, policy.maxRows);
  const compacted = compactForCollisionPolicy(
    corrected,
    policy.compactType,
    policy.cols,
    policy.collisionMode,
  );
  const evaluated = evaluateLayoutCandidate(compacted, compacted, collision);
  if (evaluated.status === "rejected") {
    return rejectSnapshot(base, evaluated.unresolvedIds, evaluated.reason);
  }

  const accept = (next: Layout): LayoutResolution => {
    if (layoutsAreEqual(next, base)) {
      return { status: "unchanged", layout: base, changedIds: [], unresolvedIds: [] };
    }
    const baseById = new Map(base.map((item) => [item.i, item]));
    return {
      status: "applied",
      layout: next,
      changedIds: next
        .filter((after) => {
          const before = baseById.get(after.i);
          return !before || !layoutItemsAreEqual(before, after);
        })
        .map((item) => item.i),
      unresolvedIds: [],
    };
  };

  const settled = relayoutConstrainedItems(
    compacted,
    constraints,
    policy.itemConstraints,
    "programmatic",
    collision,
  );
  if (settled.status !== "rejected") return accept(settled.layout);

  if (
    kind === "external" &&
    resolvedLayoutMeetsConstraints(corrected, constraints, policy.itemConstraints, "programmatic")
      .length === 0 &&
    evaluateLayoutCandidate(corrected, corrected, collision).status !== "rejected"
  ) {
    return accept(corrected);
  }
  return rejectSnapshot(base, settled.unresolvedIds, "constraint");
}

/**
 * Clamps `layout` into the policy's columns and rows, then compacts it so no tiles
 * overlap. Every tile is kept: when they cannot all fit in `maxRows`, compaction leaves
 * the ones that do not fit below the row limit instead of stacking them on the last row.
 */
function repairLayout(policy: LayoutPolicy, layout: Layout): Layout {
  const corrected = correctBounds(layout, policy.cols, policy.maxRows);
  if (layoutPolicyAllowsOverlap(policy)) return corrected;
  return compactForCollisionPolicy(
    corrected,
    policy.compactType ?? "vertical",
    policy.cols,
    policy.collisionMode,
  );
}

/**
 * Resolves any layout operation under one policy, so every path applies the same
 * constraints, bounds, compaction, and collision rules. `base` is the layout the
 * operation starts from: the current layout (`programmatic`, `insert`), the last valid
 * external layout (`external`), or the layout when the resize started (`resize-*`).
 *
 * A rejected result carries the layout to keep. For `external` that layout is `base`
 * re-resolved for the current policy (for example after `cols` changed), or, when even
 * that fails, `base` clamped and compacted with no overlaps (tiles that cannot fit in
 * `maxRows` sit below it).
 */
export function resolveLayoutOperation(
  policy: LayoutPolicy,
  base: Layout,
  operation: LayoutOperation,
): LayoutResolution {
  switch (operation.kind) {
    case "programmatic":
      return resolveLayoutSnapshot(policy, base, operation.layout, "programmatic");
    case "external": {
      const incoming = resolveLayoutSnapshot(policy, base, operation.layout, "external");
      if (incoming.status !== "rejected") return incoming;
      const previous = resolveLayoutSnapshot(policy, base, base, "programmatic");
      return {
        ...incoming,
        layout: previous.status === "rejected" ? repairLayout(policy, base) : previous.layout,
      };
    }
    case "resize-frame":
      return resolveGridResize({
        phase: "frame",
        policy,
        originalLayout: base,
        itemId: operation.itemId,
        target: operation.target,
      });
    case "resize-stop":
      return resolveGridResize({
        phase: "stop",
        policy,
        originalLayout: base,
        lastValidDraft: operation.lastValidDraft,
        itemId: operation.itemId,
        target: operation.target,
      });
    case "insert":
      return proposePaletteInsert({
        layout: base,
        item: operation.item,
        x: operation.x,
        y: operation.y,
        cols: policy.cols,
        maxRows: policy.maxRows,
        ...policy.constraints,
        itemConstraints: policy.itemConstraints,
        collisionMode: policy.collisionMode,
        compactType: policy.compactType,
        operation: operation.operation,
      });
  }
}

/** A new item for `insertLayoutItem`. Without `x` and `y` the item goes in the first free slot. */
export type NewLayoutItem = Partial<LayoutItem> & Pick<LayoutItem, "i" | "w" | "h">;

/**
 * Adds `item` under `policy`, so the result follows the same constraints, bounds and
 * collision rules as a palette drop. Without `x` and `y` the item takes the first free
 * slot (row by row). Returns a `LayoutResolution`; a rejected result keeps `layout`.
 */
export function insertLayoutItem(
  policy: LayoutPolicy,
  layout: LayoutInput,
  item: NewLayoutItem,
): LayoutResolution {
  const base = cloneLayout(layout);
  const position =
    item.x !== undefined && item.y !== undefined
      ? { x: item.x, y: item.y }
      : freeSlot(base, item, mergeNumericConstraints(layoutPolicyConstraints(policy), policy.itemConstraints?.[item.i]));
  if (!position) return rejectSnapshot(base, [item.i], "constraint");
  const full: LayoutItem = { ...item, ...position, static: item.static ?? false };
  return resolveLayoutOperation(policy, base, { kind: "insert", item: full, ...position });
}

/**
 * Returns `layout` without `itemId`. Pass `policy` to compact the result with its
 * collision mode and compaction; without it the remaining items keep their positions.
 */
export function removeLayoutItem(
  layout: LayoutInput,
  itemId: string,
  policy?: Pick<LayoutPolicy, "cols" | "compactType" | "collisionMode">,
): Layout {
  const rest = layout.filter((item) => item.i !== itemId);
  if (!policy?.compactType) return rest;
  return compactForCollisionPolicy(rest, policy.compactType, policy.cols, policy.collisionMode);
}

/**
 * Sets the stacking order (`z`) of `itemId` one step above (`"front"`) or below (`"back"`)
 * every other item. A missing `z` counts as 1. Other items are not changed.
 */
export function setItemLayer(
  layout: LayoutInput,
  itemId: string,
  layer: "front" | "back",
): Layout {
  const zs = layout.map((item) => item.z ?? 1);
  const z = layer === "front" ? Math.max(...zs, 1) + 1 : Math.min(...zs, 1) - 1;
  return layout.map((item) => (item.i === itemId ? { ...item, z } : item));
}
