import { COLLISION_MAX_ITERATIONS, COLLISION_MAX_PUSH_ITEMS } from "../constants";
import type { CollisionMode, CompactType, Layout, LayoutItem } from "../layout-types";
import {
  adaptiveSwapElements,
  canSwapElements,
  cloneLayout,
  compact,
  correctBounds,
  evaluateLayoutCandidate,
  evaluateLocalCandidate,
  getBestSwapCandidate,
  getFirstCollision,
  getLayoutItem,
  moveElement,
  swapElements,
  type LayoutRejectionReason,
  type LayoutResolutionStatus,
} from "../utils/collision";
import {
  applyLayoutConstraints,
  layoutPolicyAllowsOverlap,
  mergeNumericConstraints,
  relayoutConstrainedItems,
  resolvedLayoutMeetsConstraints,
  type ConstraintOperation,
  type LayoutConstraints,
  type LayoutPolicy,
} from "../utils/constraints";
import { freeSlot } from "../utils/free-slot";

export interface DragResolutionConfig {
  /** Initiating operation for constraint callbacks; defaults to drag. */
  operation?: ConstraintOperation;
  cols: number;
  collisionMode: CollisionMode;
  compactType: CompactType;
  adaptiveSwap: boolean;
  preventCollision: boolean;
  allowOverlap: boolean;
  collisionMaxIterations: number;
  collisionMaxPushItems: number;
  swapEnterThreshold?: number;
  swapExitThreshold?: number;
  maxRows?: number;
  stepX?: number;
  stepY?: number;
  aspectRatio?: number;
  allowedRegion?: LayoutConstraints["allowedRegion"];
  custom?: LayoutConstraints["custom"];
  itemConstraints?: Record<
    string,
    Partial<Omit<LayoutConstraints, "cols" | "custom">> & {
      custom?: LayoutConstraints["custom"];
    }
  >;
}

/** Target cell of a drag, in grid units. */
export interface DragTarget {
  x: number;
  y: number;
}

/** Swap candidate: `compute` it from the layout, or pass one `precomputed` by the caller. */
export type DragCandidateSelection =
  | { kind: "compute" }
  | { kind: "precomputed"; candidateId: string | null };

interface DragResolutionBase {
  itemId: string;
  /** Additional members translated with the anchor. Requires a non-compacting policy. */
  itemIds?: readonly string[];
  config: DragResolutionConfig;
  activeCandidateId: string | null;
}

/** Input of {@link resolveGridDrag}: a `frame` preview from the original layout, or the `stop` that resolves the drop. */
export type ResolveGridDragInput =
  | (DragResolutionBase & {
      phase: "frame";
      originalLayout: Layout;
      target: DragTarget;
      candidate: DragCandidateSelection;
      deferSwapReaction: boolean;
    })
  | (DragResolutionBase & {
      phase: "stop";
      originalLayout: Layout | null;
      currentLayout: Layout;
      target: DragTarget | null;
    });

/** Result of one drag step: the layout, the moved item, and what happened to the swap candidate. */
export interface GridDragResolution {
  applied: boolean;
  status: LayoutResolutionStatus;
  layout: Layout;
  movedItem: LayoutItem | null;
  changedIds: string[];
  unresolvedIds: string[];
  reason?: LayoutRejectionReason;
  candidate: {
    matchedId: string | null;
    activeId: string | null;
    outcome: "none" | "deferred" | "swapped" | "pushed" | "moved" | "finalized";
  };
}

const isSwapMode = (config: DragResolutionConfig) =>
  config.collisionMode === "swap" && !config.allowOverlap && !config.preventCollision;

type ConstraintConfig = Pick<
  DragResolutionConfig,
  "operation" | "cols" | "maxRows" | "stepX" | "stepY" | "aspectRatio" | "allowedRegion" | "custom" | "itemConstraints"
>;

const constraintsFromConfig = (config: ConstraintConfig): LayoutConstraints => ({
  cols: config.cols,
  maxRows: config.maxRows,
  stepX: config.stepX,
  stepY: config.stepY,
  aspectRatio: config.aspectRatio,
  allowedRegion: config.allowedRegion,
  custom: config.custom,
});

const boundTarget = (
  item: LayoutItem,
  target: DragTarget,
  config: ConstraintConfig,
): DragTarget | null => {
  const constrained = applyLayoutConstraints({
    item: { ...item, x: target.x, y: target.y },
    constraints: constraintsFromConfig(config),
    itemConstraints: config.itemConstraints?.[item.i],
    operation: config.operation ?? "drag",
  });
  const next = constrained.layout[0];
  if (constrained.status === "rejected" || !next) return null;
  return { x: next.x, y: next.y };
};

/** Id of the item the dragged one would swap with, or null when none overlaps enough. */
export function resolveDragSwapCandidateId(input: {
  layout: Layout;
  itemId: string;
  target: DragTarget;
  activeCandidateId: string | null;
  config: Pick<
    DragResolutionConfig,
    "cols" | "swapEnterThreshold" | "swapExitThreshold" | "maxRows" | "stepX" | "stepY" | "aspectRatio" | "allowedRegion"
  >;
}): string | null {
  const item = getLayoutItem(input.layout, input.itemId);
  if (!item) return null;

  const target = boundTarget(item, input.target, input.config);
  if (!target) return null;
  return (
    getBestSwapCandidate(input.layout, { ...item, ...target }, {
      activeCandidateId: input.activeCandidateId,
      enterThreshold: input.config.swapEnterThreshold,
      exitThreshold: input.config.swapExitThreshold,
    })?.i ?? null
  );
}

const completionConfig = (config: DragResolutionConfig): DragResolutionConfig => ({
  ...config,
  collisionMaxIterations: Number.POSITIVE_INFINITY,
  collisionMaxPushItems: Number.POSITIVE_INFINITY,
});

const emptyResolution = (
  layout: Layout,
  extras: Partial<GridDragResolution> = {},
): GridDragResolution => ({
  applied: false,
  status: "rejected",
  layout,
  movedItem: null,
  changedIds: [],
  unresolvedIds: [],
  candidate: { matchedId: null, activeId: null, outcome: "none" },
  ...extras,
});

function settleDragLayout(
  layout: Layout,
  config: DragResolutionConfig,
): { layout: Layout; failed: string[] } {
  const constraints = {
    cols: config.cols,
    maxRows: config.maxRows,
    stepX: config.stepX,
    stepY: config.stepY,
    aspectRatio: config.aspectRatio,
    allowedRegion: config.allowedRegion,
    custom: config.custom,
  };
  const settled = relayoutConstrainedItems(
    layout,
    constraints,
    config.itemConstraints,
    config.operation ?? "drag",
    {
      allowOverlap: config.allowOverlap || config.collisionMode === "none",
      cols: config.cols,
      maxRows: config.maxRows,
    },
  );
  if (settled.status === "rejected") {
    return { layout, failed: settled.unresolvedIds };
  }
  return {
    layout: settled.layout,
    failed: resolvedLayoutMeetsConstraints(settled.layout, constraints, config.itemConstraints, config.operation ?? "drag"),
  };
}

const moveWithPush = (
  layout: Layout,
  item: LayoutItem,
  target: DragTarget,
  config: DragResolutionConfig,
) =>
  moveElement(
    layout,
    item,
    target.x,
    target.y,
    true,
    config.preventCollision,
    config.compactType,
    config.cols,
    config.allowOverlap,
    {
      maxIterations: config.collisionMaxIterations,
      maxPushItems: config.collisionMaxPushItems,
    },
  );

const applyCompactIfNeeded = (
  layout: Layout,
  config: DragResolutionConfig,
  compactAfterSwap: boolean,
  swapped: boolean,
): Layout => {
  if (config.allowOverlap) {
    return layout;
  }
  if (swapped) {
    return compactAfterSwap && config.compactType
      ? compact(layout, config.compactType, config.cols)
      : layout;
  }

  const effectiveCompact =
    config.collisionMode === "fluid"
      ? (config.compactType ?? "vertical")
      : config.compactType;
  return effectiveCompact ? compact(layout, effectiveCompact, config.cols) : layout;
};

// Compaction and transfers operate on a whole snapshot. A free drag
// must never normalize unrelated items, including legacy layers and overflow.
const localDrag = (config: DragResolutionConfig) =>
  !config.compactType && config.collisionMode !== "fluid" &&
  (!config.operation || config.operation === "drag" || config.operation === "keyboard");

function validateMove(
  start: Layout,
  layout: Layout,
  config: DragResolutionConfig,
  movedItemId: string,
  candidate: GridDragResolution["candidate"],
  insertBase?: Layout,
): GridDragResolution {
  const local = localDrag(config);
  const evaluate = local || insertBase ? evaluateLocalCandidate : evaluateLayoutCandidate;
  const evaluated = evaluate(insertBase ?? start, layout, {
    allowOverlap: config.allowOverlap || config.collisionMode === "none" || candidate.outcome === "deferred",
    cols: config.cols,
    maxRows: config.maxRows,
  });
  if (local && evaluated.status === "applied") {
    const changed = new Set(evaluated.changedIds);
    const failed = resolvedLayoutMeetsConstraints(
      layout.filter((tile) => changed.has(tile.i)),
      constraintsFromConfig(config),
      config.itemConstraints,
      config.operation ?? "drag",
    );
    if (failed.length) return emptyResolution(cloneLayout(start), { reason: "constraint", unresolvedIds: failed });
  }
  return {
    ...evaluated,
    applied: evaluated.status === "applied",
    movedItem: getLayoutItem(evaluated.layout, movedItemId) ?? null,
    candidate,
  };
}

// Keep the selected boxes rigid, including any holes between them. This also
// handles a single push when a vertical cascade would leave a bounded board.
function translateSelection(
  start: Layout,
  anchor: LayoutItem,
  ids: readonly string[],
  target: DragTarget,
  config: DragResolutionConfig,
): GridDragResolution {
  const selected = new Set([anchor.i, ...ids]);
  const layout = cloneLayout(start);
  const members = layout.filter((tile) => selected.has(tile.i));
  const refuse = (reason: LayoutRejectionReason, id: string) =>
    emptyResolution(cloneLayout(start), { reason, unresolvedIds: [id] });
  if (members.length !== selected.size) {
    return refuse("not-found", ids.find((id) => !getLayoutItem(start, id)) ?? anchor.i);
  }
  const dx = target.x - anchor.x;
  const dy = target.y - anchor.y;
  for (const tile of members) {
    if (tile.static) return refuse("static", tile.i);
    tile.x += dx;
    tile.y += dy;
  }

  const outsiders = layout.filter((tile) => !selected.has(tile.i));
  const displaced = config.allowOverlap || config.collisionMode === "none" || (!dx && !dy)
    ? []
    : outsiders.filter((tile) => getFirstCollision(members, tile));
  const wall = displaced.find((tile) => tile.static);
  if (wall) return refuse("static", wall.i);
  if (config.preventCollision && displaced[0]) return refuse("collision", displaced[0].i);
  if (displaced.length > Math.min(config.collisionMaxIterations, config.collisionMaxPushItems)) {
    return refuse("incomplete", anchor.i);
  }

  const moving = new Set(displaced);
  const occupied = layout.filter((tile) => !moving.has(tile));
  let swapped = isSwapMode(config) && ids.length > 0;
  // Place large boxes first so smaller ones can use the remaining gaps.
  displaced.sort((a, b) => b.w * b.h - a.w * a.h);
  for (const tile of displaced) {
    const exchange = { ...tile, x: tile.x - dx, y: tile.y - dy };
    const limits = mergeNumericConstraints(constraintsFromConfig(config), config.itemConstraints?.[tile.i]);
    if (swapped && !getFirstCollision(occupied, exchange) &&
        !resolvedLayoutMeetsConstraints([exchange], limits).length) {
      Object.assign(tile, exchange);
    } else {
      swapped = false;
      const slot = freeSlot(occupied, tile, limits, tile);
      if (!slot) return refuse("collision", tile.i);
      Object.assign(tile, slot);
    }
    occupied.push(tile);
  }
  return validateMove(start, layout, config, anchor.i, {
    activeId: null,
    matchedId: null,
    outcome: !displaced.length ? "moved" : swapped ? "swapped" : "pushed",
  });
}

export const resolveMovement = (input: {
  layout: Layout;
  itemId: string;
  target: DragTarget;
  config: DragResolutionConfig;
  activeCandidateId: string | null;
  candidate: DragCandidateSelection;
  deferSwapReaction: boolean;
  itemIds?: readonly string[];
  compactAfterSwap: boolean;
  insertBase?: Layout;
}): GridDragResolution => {
  const baseline = input.layout;
  let layout = cloneLayout(input.layout);
  const item = getLayoutItem(layout, input.itemId);
  if (!item) {
    return emptyResolution(cloneLayout(baseline), {
      status: "rejected",
      reason: "not-found",
      unresolvedIds: [input.itemId],
    });
  }

  const target = boundTarget(item, input.target, input.config);
  if (!target) {
    return emptyResolution(cloneLayout(baseline), {
      status: "rejected",
      reason: "constraint",
      unresolvedIds: [input.itemId],
    });
  }
  let matchedCandidateId: string | null = null;
  let activeCandidateId: string | null = null;
  let outcome: GridDragResolution["candidate"]["outcome"] = "moved";

  if (input.itemIds?.some((id) => id !== item.i)) {
    return translateSelection(baseline, item, input.itemIds, target, input.config);
  }

  if (isSwapMode(input.config)) {
    matchedCandidateId =
      input.candidate.kind === "precomputed"
        ? input.candidate.candidateId
        : resolveDragSwapCandidateId({
            layout,
            itemId: input.itemId,
            target,
            activeCandidateId: input.activeCandidateId,
            config: input.config,
          });
    const swapCandidate = matchedCandidateId
      ? getLayoutItem(layout, matchedCandidateId)
      : undefined;

    if (swapCandidate && input.deferSwapReaction && input.activeCandidateId !== swapCandidate.i) {
      item.x = target.x;
      item.y = target.y;
      outcome = "deferred";
    } else if (swapCandidate) {
      activeCandidateId = swapCandidate.i;
      let swapped = false;

      if (input.config.adaptiveSwap) {
        const result = adaptiveSwapElements(layout, input.itemId, swapCandidate.i);
        if (result !== layout) {
          layout = result;
          swapped = true;
        }
      } else if (canSwapElements(layout, input.itemId, swapCandidate.i, input.config.cols)) {
        layout = swapElements(layout, input.itemId, swapCandidate.i);
        swapped = true;
      }

      if (swapped) {
        outcome = "swapped";
        layout = applyCompactIfNeeded(layout, input.config, input.compactAfterSwap, true);
      } else {
        layout = moveWithPush(layout, item, target, input.config);
        outcome = "pushed";
        layout = applyCompactIfNeeded(layout, input.config, input.compactAfterSwap, true);
      }
    } else {
      layout = moveWithPush(layout, item, target, input.config);
      outcome = "pushed";
    }
  } else if (input.config.collisionMode === "none") {
    item.x = target.x;
    item.y = target.y;
  } else {
    layout = moveWithPush(layout, item, target, input.config);
    outcome = "pushed";
    layout = applyCompactIfNeeded(layout, input.config, false, false);
  }

  const result = validateMove(baseline, layout, input.config, input.itemId, {
    matchedId: matchedCandidateId,
    activeId: activeCandidateId,
    outcome,
  }, input.insertBase);
  if ((result.reason === "invalid-geometry" || result.reason === "constraint") && outcome === "pushed" &&
      localDrag(input.config) && Number.isFinite(input.config.maxRows)) {
    return translateSelection(baseline, item, [], target, input.config);
  }
  return result;
};

/** One drag step on its own: `phase: "frame"` previews, `phase: "stop"` resolves the drop. `useGridLayout` runs every drag through it. */
export function resolveGridDrag(input: ResolveGridDragInput): GridDragResolution {
  if (!localDrag(input.config) && input.itemIds?.some((id) => id !== input.itemId)) {
    const original = input.phase === "frame" ? input.originalLayout : input.originalLayout ?? input.currentLayout;
    return emptyResolution(cloneLayout(original), { reason: "constraint", unresolvedIds: [input.itemId] });
  }
  if (input.phase === "frame") {
    return resolveMovement({
      layout: input.originalLayout,
      itemId: input.itemId,
      target: input.target,
      config: input.config,
      activeCandidateId: input.activeCandidateId,
      candidate: input.candidate,
      deferSwapReaction: input.deferSwapReaction,
      itemIds: input.itemIds,
      compactAfterSwap: true,
    });
  }

  const startSnapshot = input.originalLayout
    ? cloneLayout(input.originalLayout)
    : cloneLayout(input.currentLayout);
  const lastValid = cloneLayout(input.currentLayout);
  if (!input.target && localDrag(input.config)) {
    return validateMove(startSnapshot, lastValid, input.config, input.itemId, {
      matchedId: null, activeId: null, outcome: "finalized",
    });
  }
  const finalizeLayout = (layout: Layout): Layout => {
    let finalLayout = correctBounds(layout, input.config.cols, input.config.maxRows);
    const effectiveCompact =
      input.config.allowOverlap || input.config.collisionMode === "none"
        ? null
        : input.config.collisionMode === "fluid"
          ? (input.config.compactType ?? "vertical")
          : input.config.compactType;
    if (effectiveCompact) {
      finalLayout = compact(finalLayout, effectiveCompact, input.config.cols);
    }
    return finalLayout;
  };

  if (input.target && input.originalLayout) {
    const movement = resolveMovement({
      layout: input.originalLayout,
      itemId: input.itemId,
      target: input.target,
      config: completionConfig(input.config),
      activeCandidateId: input.activeCandidateId,
      candidate: { kind: "compute" },
      deferSwapReaction: false,
      itemIds: input.itemIds,
      compactAfterSwap: false,
    });

    if (localDrag(input.config)) {
      if (movement.status !== "rejected") {
        movement.candidate = { ...movement.candidate, activeId: null, outcome: "finalized" };
        return movement;
      }
      const previous = validateMove(startSnapshot, lastValid, input.config, input.itemId, {
        matchedId: null, activeId: null, outcome: "finalized",
      });
      return previous.applied ? previous : movement;
    }

    if (movement.status !== "rejected") {
      const settled = settleDragLayout(finalizeLayout(movement.layout), input.config);
      if (settled.failed.length === 0) {
        const evaluated = validateMove(startSnapshot, settled.layout, input.config, input.itemId, {
          matchedId: movement.candidate.matchedId,
          activeId: null,
          outcome: "finalized",
        });
        if (evaluated.status !== "rejected") {
          return evaluated;
        }
      }
    }
  }

  const settledFallback = settleDragLayout(finalizeLayout(lastValid), input.config);
  const finalizedFallback = settledFallback.layout;
  const fallbackFailed = settledFallback.failed;
  if (fallbackFailed.length > 0) {
    return emptyResolution(startSnapshot, {
      unresolvedIds: fallbackFailed,
      reason: "constraint",
      candidate: { matchedId: null, activeId: null, outcome: "finalized" },
    });
  }
  const fallback = evaluateLayoutCandidate(startSnapshot, finalizedFallback, {
    allowOverlap: input.config.allowOverlap || input.config.collisionMode === "none",
    cols: input.config.cols,
    maxRows: input.config.maxRows,
  });
  const validFallback = fallback.status === "rejected" ? startSnapshot : fallback.layout;

  return {
    applied: fallback.status === "applied",
    status: fallback.status === "rejected" ? "rejected" : fallback.status,
    layout: validFallback,
    movedItem: getLayoutItem(validFallback, input.itemId) ?? null,
    changedIds: fallback.status === "rejected" ? [] : fallback.changedIds,
    unresolvedIds: fallback.unresolvedIds,
    reason: fallback.reason,
    candidate: { matchedId: null, activeId: null, outcome: "finalized" },
  };
}

/** After a delayed swap is due, wait until the pointer has rested this long. */
const SWAP_REACTION_GRACE_MS = 48;

/** The `resolveGridDrag` config for a layout policy. */
export function dragConfigFromPolicy(
  policy: LayoutPolicy,
  operation?: ConstraintOperation,
): DragResolutionConfig {
  return {
    operation,
    cols: policy.cols,
    collisionMode: policy.collisionMode,
    compactType: policy.compactType ?? null,
    adaptiveSwap: policy.adaptiveSwap ?? true,
    preventCollision: policy.collisionMode === "blocking",
    allowOverlap: layoutPolicyAllowsOverlap(policy),
    collisionMaxIterations: policy.collisionMaxIterations ?? COLLISION_MAX_ITERATIONS,
    collisionMaxPushItems: policy.collisionMaxPushItems ?? COLLISION_MAX_PUSH_ITEMS,
    swapEnterThreshold: policy.swapEnterThreshold,
    swapExitThreshold: policy.swapExitThreshold,
    maxRows: policy.maxRows,
    ...policy.constraints,
    itemConstraints: policy.itemConstraints,
  };
}

/** Inputs of `createDragSession`. */
export interface DragSessionOptions {
  /** Layout rules for the whole drag. */
  policy: LayoutPolicy;
  /** The layout when the drag started. */
  originalLayout: Layout;
  /** The dragged item, used as the anchor for a selection. */
  itemId: string;
  /** Other members of a rigid selection. Including the anchor is optional. */
  itemIds?: readonly string[];
  /** Time source in ms (default `Date.now`). A fixed clock replays a gesture exactly. */
  clock?: () => number;
  /**
   * Minimum ms between two resolved moves (default 0). With 0 the caller's frame loop is
   * the only limit. A move inside the window is resolved at `wakeAt`, so the last cell
   * arrives even when the pointer stops.
   */
  throttleMs?: number;
  /** `swap` mode: ms a new swap candidate must stay under the pointer before it swaps (0–1000). */
  swapActivationDelayMs?: number;
  /** Reuse the swap candidate of a repeated target once the layout has this many items. Omit to never reuse. */
  swapCacheMinItems?: number;
}

/** The result of one `DragSession` call. */
export interface DragSessionStep {
  /** The preview resolved by this call, or null when nothing was resolved (same cell, or waiting). */
  resolution: GridDragResolution | null;
  /** The preview to show: the last layout that was not rejected. */
  preview: Layout;
  /**
   * Whether the last resolved target is refused, so the preview stays on the last valid
   * layout. A preview cut short by the collision budget is not refused: the drop resolves
   * it without a budget.
   */
  invalid: boolean;
  /** When to call `wake()`, in clock ms, or null when nothing is pending. */
  wakeAt: number | null;
}

/** One drag gesture. Create one per drag with `createDragSession`. */
export interface DragSession {
  /** A new pointer target in grid cells. */
  move(target: DragTarget): DragSessionStep;
  /** Runs work that was waiting for `wakeAt` (a throttled move or a delayed swap). */
  wake(): DragSessionStep;
  /** The drop: resolves the last received target without a collision budget. */
  stop(): GridDragResolution;
}

/**
 * Creates a drag session: the drag's time rules (throttle, swap delay and hysteresis,
 * swap candidate cache) as a plain object with an injected clock. It never sets timers;
 * the caller calls `wake()` at `wakeAt`.
 */
export function createDragSession(options: DragSessionOptions): DragSession {
  const { originalLayout, itemId } = options;
  const config = dragConfigFromPolicy(options.policy);
  const clock = options.clock ?? Date.now;
  const throttleMs = Math.max(0, options.throttleMs ?? 0);
  const rawDelay = options.swapActivationDelayMs;
  const swapDelayMs =
    typeof rawDelay === "number" && Number.isFinite(rawDelay)
      ? Math.max(0, Math.min(1000, Math.round(rawDelay)))
      : 0;
  const useSwapCache =
    options.swapCacheMinItems !== undefined &&
    originalLayout.length >= Math.max(1, options.swapCacheMinItems);
  const resolvesSwap = isSwapMode(config) && !options.itemIds?.some((id) => id !== itemId);
  const item = getLayoutItem(originalLayout, itemId);

  let preview: Layout = originalLayout;
  let received: DragTarget | null = null;
  let processed: DragTarget | null = null;
  let processedAt = Number.NEGATIVE_INFINITY;
  let inputAt = Number.NEGATIVE_INFINITY;
  let throttled = false;
  let invalid = false;
  let activeCandidateId: string | null = null;
  let swapCache: { key: string; candidateId: string | null } | null = null;
  let pendingSwap: {
    candidateId: string;
    firstSeenAt: number;
    target: DragTarget;
    wakeAt: number;
  } | null = null;

  const sameTarget = (a: DragTarget | null, b: DragTarget | null) =>
    !!a && !!b && a.x === b.x && a.y === b.y;

  const step = (resolution: GridDragResolution | null): DragSessionStep => {
    let wakeAt: number | null = null;
    if (throttled) wakeAt = processedAt + throttleMs;
    if (pendingSwap) wakeAt = wakeAt === null ? pendingSwap.wakeAt : Math.min(wakeAt, pendingSwap.wakeAt);
    return { resolution, preview, invalid, wakeAt };
  };

  // Blocking mode refuses an occupied target by keeping the item where it was.
  const blockedAt = (target: DragTarget): boolean => {
    if (!config.preventCollision || !item) return false;
    const bounded = boundTarget(item, target, config);
    if (!bounded) return true;
    if (bounded.x === item.x && bounded.y === item.y) return false;
    return getFirstCollision(originalLayout, { ...item, ...bounded }) !== undefined;
  };

  const swapCandidateFor = (target: DragTarget): string | null => {
    const key = [
      itemId,
      target.x,
      target.y,
      originalLayout.length,
      activeCandidateId ?? "",
      config.swapEnterThreshold ?? "",
      config.swapExitThreshold ?? "",
    ].join(":");
    if (useSwapCache && swapCache?.key === key) return swapCache.candidateId;
    const candidateId = resolveDragSwapCandidateId({
      layout: originalLayout,
      itemId,
      target,
      activeCandidateId,
      config,
    });
    if (useSwapCache) swapCache = { key, candidateId };
    return candidateId;
  };

  const resolve = (target: DragTarget, now: number, forceSwap: boolean): GridDragResolution => {
    processedAt = now;
    processed = target;
    // A delayed swap resolves an older target; a newer throttled one still has to arrive.
    throttled = throttleMs > 0 && !sameTarget(received, target);

    let candidateId: string | null = null;
    let deferSwapReaction = false;
    if (resolvesSwap) {
      candidateId = swapCandidateFor(target);
      if (candidateId && candidateId !== activeCandidateId && !forceSwap && swapDelayMs > 0) {
        const samePending = pendingSwap?.candidateId === candidateId ? pendingSwap : null;
        const firstSeenAt = samePending ? samePending.firstSeenAt : now;
        if (now - firstSeenAt < swapDelayMs) {
          pendingSwap = {
            candidateId,
            firstSeenAt,
            target,
            wakeAt: samePending ? samePending.wakeAt : firstSeenAt + swapDelayMs,
          };
          deferSwapReaction = true;
        }
      }
      if (!deferSwapReaction) pendingSwap = null;
    }

    const resolution = resolveGridDrag({
      phase: "frame",
      originalLayout,
      itemId,
      itemIds: options.itemIds,
      target,
      config,
      activeCandidateId,
      candidate: { kind: "precomputed", candidateId },
      deferSwapReaction,
    });
    if (resolution.status === "rejected") {
      invalid = resolution.reason !== "incomplete";
      return resolution;
    }
    activeCandidateId = resolution.candidate.activeId;
    preview = resolution.layout;
    invalid = resolution.status === "unchanged" && blockedAt(target);
    return resolution;
  };

  return {
    move(target) {
      if (!item) return step(null);
      const bounded = {
        x: Math.max(0, Math.min(target.x, config.cols - item.w)),
        y: Math.max(0, target.y),
      };
      received = bounded;
      if (sameTarget(bounded, processed)) {
        throttled = false;
        return step(null);
      }
      const now = clock();
      inputAt = now;
      if (throttleMs > 0 && now - processedAt < throttleMs) {
        throttled = true;
        return step(null);
      }
      return step(resolve(bounded, now, false));
    },

    wake() {
      const now = clock();
      let resolution: GridDragResolution | null = null;
      if (pendingSwap && now >= pendingSwap.wakeAt) {
        if (now - inputAt < SWAP_REACTION_GRACE_MS) {
          pendingSwap = { ...pendingSwap, wakeAt: inputAt + SWAP_REACTION_GRACE_MS };
        } else {
          resolution = resolve(pendingSwap.target, now, true);
        }
      }
      if (throttled && now >= processedAt + throttleMs && received) {
        resolution = resolve(received, now, false);
      }
      return step(resolution);
    },

    stop() {
      return resolveGridDrag({
        phase: "stop",
        originalLayout,
        currentLayout: preview,
        itemId,
        itemIds: options.itemIds,
        target: received,
        config,
        activeCandidateId,
      });
    },
  };
}
