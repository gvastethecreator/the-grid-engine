/**
 * Grid Engine - useGridLayout Hook
 *
 * Core layout state management hook with hybrid swap/push behavior.
 */

import { COLLISION_MAX_ITERATIONS, COLLISION_MAX_PUSH_ITEMS } from "../constants";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  CollisionMode,
  CompactType,
  DragState,
  Layout,
  LayoutItem,
  OverlapLayering,
  ResizeNeighbors,
  ResizeState,
} from "../types";
import {
  cloneLayout as basicCloneLayout,
  cloneLayoutItem as cloneLayoutItemSmart,
  diagnoseLayoutSnapshot,
  getLayoutItem,
  type LayoutResolution,
  type LayoutSnapshotDiagnostic,
} from "../utils/collision";
import type { LayoutConstraints, LayoutPolicy } from "../utils/constraints";
import { layoutsAreEqual, resolveLayoutOperation } from "../utils/layout-transfer";
import {
  createDragSession,
  type DragSession,
  type DragSessionStep,
} from "./grid-layout-drag-model";

export { layoutItemsAreEqual, layoutsAreEqual } from "../utils/layout-transfer";

/**
 * Resolves the controlled `layout` prop. A rejected snapshot keeps a fallback that is
 * valid for the current policy and reports why the incoming one was refused.
 */
function normalizeExternalLayout(
  policy: LayoutPolicy,
  layout: Layout,
  previous: Layout,
): { layout: Layout; diagnostic: LayoutSnapshotDiagnostic | null } {
  const resolution = resolveLayoutOperation(policy, previous, { kind: "external", layout });
  if (resolution.status !== "rejected") {
    return { layout: resolution.layout, diagnostic: null };
  }
  return {
    layout: resolution.layout,
    diagnostic: diagnoseLayoutSnapshot(layout) ?? {
      reason: "invalid-geometry",
      ids: resolution.unresolvedIds,
      issues: resolution.unresolvedIds.map((id) => ({ id, field: "geometry" })),
    },
  };
}

export interface UseGridLayoutOptions {
  /** Initial layout */
  layout: Layout;
  /** Number of columns */
  cols: number;
  /** Compaction type */
  compactType?: CompactType;
  /** Collision mode: "swap" for hybrid, "push" for RGL-style, "fluid" for fluid layout */
  collisionMode?: CollisionMode;
  /**
   * When true and collisionMode is "swap", items with different sizes are swapped
   * by exchanging BOTH position AND dimensions (adaptive / size-agnostic swap).
   */
  adaptiveSwap?: boolean;
  /** What neighbours do when a resize grows into them (default `"push"`), see `LayoutPolicy` */
  resizeNeighbors?: ResizeNeighbors;
  /** Layering strategy for the active item while dragging with overlap enabled */
  overlapLayering?: OverlapLayering;
  /** Called when layout changes */
  onLayoutChange?: (layout: Layout) => void;
  /**
   * Minimum ms between two resolved drag moves (default 0: every move is resolved, and
   * `GridEngine` already batches moves per animation frame). A move inside the window is
   * resolved when the window ends, so the last cell arrives even if the pointer stops.
   */
  collisionThrottleMs?: number;
  /** Maximum iterations for collision resolution */
  collisionMaxIterations?: number;
  /** Maximum items to push per frame */
  collisionMaxPushItems?: number;
  /** Finite row limit; Infinity/omitted means unbounded */
  maxRows?: number;
  /** Enable swap-candidate cache during drag */
  collisionEnableCache?: boolean;
  /** Minimum item threshold to enable swap cache */
  collisionSpatialGridThreshold?: number;
  /** Minimum overlap to enter swap (0-1) */
  swapEnterThreshold?: number;
  /** Minimum overlap to leave the active swap candidate (0-1) */
  swapExitThreshold?: number;
  /** Delay before activating a new swap candidate (ms) */
  swapActivationDelayMs?: number;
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

export interface UseGridLayoutResult {
  /** Current layout */
  layout: Layout;
  /** Diagnostic for the last rejected external snapshot, or null when the snapshot is valid. */
  layoutDiagnostic: LayoutSnapshotDiagnostic | null;
  /** Set layout directly. Rejected snapshots keep the last valid layout. */
  setLayout: (layout: Layout) => LayoutResolution;
  /** Current drag state */
  dragState: DragState;
  /** Current resize state */
  resizeState: ResizeState;
  /** Start dragging an item */
  onDragStart: (itemId: string) => LayoutItem | null;
  /** Update drag position. Returns the computed preview, or undefined when ignored. */
  onDrag: (itemId: string, x: number, y: number) => LayoutResolution | undefined;
  /** Stop dragging */
  onDragStop: (itemId: string) => LayoutResolution;
  /** Cancel dragging and atomically restore the pre-drag layout */
  onDragCancel: (itemId: string) => Layout | null;
  /** Start resizing an item */
  onResizeStart: (itemId: string) => LayoutItem | null;
  /** Update resize dimensions. Returns the computed preview, or undefined when ignored. */
  onResize: (
    itemId: string,
    w: number,
    h: number,
    x: number,
    y: number,
  ) => LayoutResolution | undefined;
  /** Stop resizing */
  onResizeStop: (itemId: string) => LayoutResolution;
  /** Cancel resizing and atomically restore the pre-resize layout */
  onResizeCancel: (itemId: string) => Layout | null;
  /** Whether any drag/resize is active */
  isInteracting: boolean;
  /** Get layout item by ID */
  getItem: (itemId: string) => LayoutItem | undefined;
}

/**
 * The React interaction seam without `GridEngine`: holds the layout and runs drag, resize,
 * and `setLayout` under the collision policy and constraints. `setLayout` returns a
 * proposal; the displayed layout follows the controlled snapshot until the parent accepts it.
 */
export function useGridLayout(options: UseGridLayoutOptions): UseGridLayoutResult {
  const {
    layout: initialLayout,
    cols,
    compactType = null,
    collisionMode = "push",
    adaptiveSwap = true,
    resizeNeighbors = "push",
    overlapLayering = "preserve",
    onLayoutChange,
    collisionThrottleMs = 0,
    collisionMaxIterations = COLLISION_MAX_ITERATIONS,
    collisionMaxPushItems = COLLISION_MAX_PUSH_ITEMS,
    maxRows,
    collisionEnableCache = true,
    collisionSpatialGridThreshold = 5,
    swapEnterThreshold,
    swapExitThreshold,
    swapActivationDelayMs,
    stepX,
    stepY,
    aspectRatio,
    allowedRegion,
    custom,
    itemConstraints,
  } = options;
  const allowOverlap = collisionMode === "overlap" || collisionMode === "none";

  // One policy for every layout operation of this grid, drag included.
  const layoutPolicy = useMemo<LayoutPolicy>(
    () => ({
      cols,
      maxRows,
      compactType,
      collisionMode,
      resizeNeighbors,
      constraints: { stepX, stepY, aspectRatio, allowedRegion, custom },
      itemConstraints,
      collisionMaxIterations,
      collisionMaxPushItems,
      adaptiveSwap,
      swapEnterThreshold,
      swapExitThreshold,
    }),
    [
      adaptiveSwap,
      allowedRegion,
      aspectRatio,
      collisionMaxIterations,
      collisionMaxPushItems,
      collisionMode,
      cols,
      compactType,
      custom,
      itemConstraints,
      maxRows,
      resizeNeighbors,
      stepX,
      stepY,
      swapEnterThreshold,
      swapExitThreshold,
    ],
  );

  const lastValidExternalRef = useRef<Layout>([]);
  const [layout, setLayoutState] = useState<Layout>(() => {
    const accepted = normalizeExternalLayout(layoutPolicy, initialLayout, []);
    lastValidExternalRef.current = accepted.layout;
    return accepted.layout;
  });

  const dragSessionRef = useRef<DragSession | null>(null);
  const dragWakeTimerRef = useRef<{ id: ReturnType<typeof setTimeout>; at: number } | null>(null);
  const dragStartSnapshotRef = useRef<Layout | null>(null);
  const resizeOriginalLayoutRef = useRef<Layout | null>(null);
  const resizeValidDraftRef = useRef<Layout | null>(null);

  const [dragState, setDragState] = useState<DragState>({
    dragging: null,
    original: null,
    originalLayout: null,
    placeholder: null,
  });

  // Resize state
  const [resizeState, setResizeState] = useState<ResizeState>({
    resizing: null,
    original: null,
    originalLayout: null,
  });

  const isInteracting = !!(dragState.dragging || resizeState.resizing);
  const externalNormalization = useMemo(() => {
    const accepted = normalizeExternalLayout(
      layoutPolicy,
      initialLayout,
      lastValidExternalRef.current,
    );
    // A rejected snapshot still yields a layout valid for the current policy; keep it
    // as the base so a later `cols` change starts from a layout that fits.
    lastValidExternalRef.current = accepted.layout;
    return accepted;
  }, [initialLayout, layoutPolicy]);
  const externalLayout = externalNormalization.layout;
  const layoutDiagnostic = externalNormalization.diagnostic;
  const syncedExternalLayoutRef = useRef<Layout>(externalLayout);
  const hasPendingExternalLayoutSync = !layoutsAreEqual(
    externalLayout,
    syncedExternalLayoutRef.current,
  );
  const displayLayout = useMemo(() => {
    if (isInteracting || !hasPendingExternalLayoutSync) {
      return layout;
    }

    return externalLayout;
  }, [externalLayout, hasPendingExternalLayoutSync, isInteracting, layout]);

  // Ref for stable layout during drag
  const stableLayoutRef = useRef<Layout>(displayLayout);

  // Always-current layout ref for callbacks that need latest value without deps
  const layoutRef = useRef<Layout>(displayLayout);
  layoutRef.current = displayLayout;

  // Set layout with compaction
  // OPTIMIZATION: Use refs to avoid dependency cycles and reduce re-renders
  const onLayoutChangeRef = useRef(onLayoutChange);
  onLayoutChangeRef.current = onLayoutChange;
  const layoutChangeRafRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (layoutChangeRafRef.current !== null) {
        cancelAnimationFrame(layoutChangeRafRef.current);
        layoutChangeRafRef.current = null;
      }
    },
    [],
  );

  const setLayout = useCallback(
    (newLayout: Layout): LayoutResolution => {
      const resolution = resolveLayoutOperation(layoutPolicy, layoutRef.current, {
        kind: "programmatic",
        layout: newLayout,
      });
      if (resolution.status !== "applied") return resolution;
      const nextLayout = resolution.layout;

      if (layoutChangeRafRef.current !== null) {
        cancelAnimationFrame(layoutChangeRafRef.current);
      }
      const proposalGeneration = `${cols}|${compactType ?? ""}|${maxRows ?? ""}`;
      layoutChangeRafRef.current = requestAnimationFrame(() => {
        layoutChangeRafRef.current = null;
        if (lastGeometrySignatureRef.current !== proposalGeneration) return;
        onLayoutChangeRef.current?.(nextLayout);
      });
      return resolution;
    },
    [cols, compactType, layoutPolicy, maxRows],
  );

  // Get item by ID
  const getItem = useCallback((itemId: string) => getLayoutItem(layoutRef.current, itemId), []);

  const applyOverlapLayering = useCallback(
    (baseLayout: Layout, itemId: string): Layout => {
      if (!allowOverlap || overlapLayering === "preserve") {
        return baseLayout;
      }

      const layeredLayout = basicCloneLayout(baseLayout);
      const targetItem = getLayoutItem(layeredLayout, itemId);
      if (!targetItem) return baseLayout;

      if (overlapLayering === "bring-to-front") {
        const maxZ = Math.max(
          ...layeredLayout.map((layoutItem) => layoutItem.z ?? 1),
          targetItem.z ?? 1,
        );
        targetItem.z = maxZ + 1;
      } else if (overlapLayering === "send-to-back") {
        const minZ = Math.min(
          ...layeredLayout.map((layoutItem) => layoutItem.z ?? 1),
          targetItem.z ?? 1,
        );
        targetItem.z = minZ - 1;
      }

      return layeredLayout;
    },
    [allowOverlap, overlapLayering],
  );

  const clearDragSession = useCallback(() => {
    dragSessionRef.current = null;
    if (dragWakeTimerRef.current !== null) {
      clearTimeout(dragWakeTimerRef.current.id);
      dragWakeTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearDragSession, [clearDragSession]);

  const onDragStart = useCallback(
    (itemId: string): LayoutItem | null => {
      const item = getLayoutItem(layoutRef.current, itemId);
      if (!item || item.static) return null;

      const startSnapshot = basicCloneLayout(layoutRef.current);
      dragStartSnapshotRef.current = startSnapshot;
      const deepCopy = applyOverlapLayering(startSnapshot, itemId);
      const layeredItem = getLayoutItem(deepCopy, itemId) ?? item;
      clearDragSession();
      dragSessionRef.current = createDragSession({
        policy: layoutPolicy,
        originalLayout: deepCopy,
        itemId,
        throttleMs: collisionThrottleMs,
        swapActivationDelayMs,
        swapCacheMinItems: collisionEnableCache ? collisionSpatialGridThreshold : undefined,
      });
      stableLayoutRef.current = deepCopy;

      if (deepCopy !== layoutRef.current) {
        setLayoutState(deepCopy);
      }

      setDragState({
        dragging: { ...layeredItem },
        original: { ...item },
        originalLayout: null,
        placeholder: { ...layeredItem },
      });

      return layeredItem;
    },
    [
      applyOverlapLayering,
      clearDragSession,
      collisionEnableCache,
      collisionSpatialGridThreshold,
      collisionThrottleMs,
      layoutPolicy,
      swapActivationDelayMs,
    ],
  );

  const dragStateRef = useRef(dragState);
  dragStateRef.current = dragState;

  const lastReceivedResizeTargetRef = useRef<{
    itemId: string;
    w: number;
    h: number;
    x: number;
    y: number;
  } | null>(null);

  const geometrySignature = `${cols}|${compactType ?? ""}|${maxRows ?? ""}`;
  const lastGeometrySignatureRef = useRef(geometrySignature);
  const geometryChanged = lastGeometrySignatureRef.current !== geometrySignature;

  useEffect(() => {
    if (!hasPendingExternalLayoutSync && !geometryChanged) {
      return;
    }

    if (isInteracting) {
      clearDragSession();
      dragStartSnapshotRef.current = null;
      resizeOriginalLayoutRef.current = null;
      lastReceivedResizeTargetRef.current = null;
      setDragState({
        dragging: null,
        original: null,
        originalLayout: null,
        placeholder: null,
      });
      setResizeState({
        resizing: null,
        original: null,
        originalLayout: null,
      });
    }

    lastGeometrySignatureRef.current = geometrySignature;
    if ((hasPendingExternalLayoutSync || geometryChanged) && layoutChangeRafRef.current !== null) {
      cancelAnimationFrame(layoutChangeRafRef.current);
      layoutChangeRafRef.current = null;
    }
    const nextLayout = hasPendingExternalLayoutSync
      ? externalLayout
      : normalizeExternalLayout(layoutPolicy, layoutRef.current, layoutRef.current).layout;
    if (hasPendingExternalLayoutSync) {
      syncedExternalLayoutRef.current = externalLayout;
    }
    stableLayoutRef.current = nextLayout;
    layoutRef.current = nextLayout;
    setLayoutState(nextLayout);
  }, [
    clearDragSession,
    externalLayout,
    geometryChanged,
    geometrySignature,
    hasPendingExternalLayoutSync,
    isInteracting,
    layoutPolicy,
  ]);

  const endDrag = useCallback(() => {
    clearDragSession();
    dragStartSnapshotRef.current = null;
    setDragState({
      dragging: null,
      original: null,
      originalLayout: null,
      placeholder: null,
    });
  }, [clearDragSession]);

  // Applies one session step: the preview, the invalid flag, and the next wake-up.
  const applyDragStep = useCallback(
    (session: DragSession, step: DragSessionStep): LayoutResolution | undefined => {
      if (dragSessionRef.current !== session) return undefined;

      const timer = dragWakeTimerRef.current;
      if (timer !== null && timer.at !== step.wakeAt) {
        clearTimeout(timer.id);
        dragWakeTimerRef.current = null;
      }
      if (step.wakeAt !== null && dragWakeTimerRef.current === null) {
        const at = step.wakeAt;
        dragWakeTimerRef.current = {
          at,
          id: setTimeout(() => {
            if (dragWakeTimerRef.current?.at === at) dragWakeTimerRef.current = null;
            applyDragStepRef.current(session, session.wake());
          }, Math.max(0, at - Date.now())),
        };
      }

      const { resolution, invalid } = step;
      const current = dragStateRef.current;
      if (!resolution || resolution.status === "rejected") {
        if (!!current.isInvalid !== invalid) setDragState({ ...current, isInvalid: invalid });
        return undefined;
      }

      const result: LayoutResolution = {
        status: resolution.status,
        layout: resolution.layout,
        changedIds: resolution.changedIds,
        unresolvedIds: resolution.unresolvedIds,
        reason: resolution.reason,
      };
      const movedItem = resolution.movedItem ? { ...resolution.movedItem } : null;
      if (
        layoutRef.current === step.preview &&
        !!current.isInvalid === invalid &&
        current.placeholder?.x === movedItem?.x &&
        current.placeholder?.y === movedItem?.y
      ) {
        return result;
      }
      layoutRef.current = step.preview;
      stableLayoutRef.current = step.preview;
      setLayoutState(step.preview);
      setDragState({ ...current, placeholder: movedItem, isInvalid: invalid });
      return result;
    },
    [],
  );
  const applyDragStepRef = useRef(applyDragStep);
  applyDragStepRef.current = applyDragStep;

  const onDrag = useCallback((itemId: string, x: number, y: number) => {
    const session = dragSessionRef.current;
    if (!session || !dragStateRef.current.dragging || dragStateRef.current.dragging.i !== itemId) {
      return undefined;
    }
    const startedAt = typeof performance === "undefined" ? 0 : performance.now();
    const step = session.move({ x, y });
    // Perf seam (development tooling, not product API): when a page sets
    // `globalThis.__tiledEngineDragWork = []`, every resolved drag move pushes its
    // resolution time in ms. The playground perf page reads it. Unset: one property
    // read per move, nothing recorded.
    const dragWork = (globalThis as { __tiledEngineDragWork?: number[] }).__tiledEngineDragWork;
    if (step.resolution && Array.isArray(dragWork) && typeof performance !== "undefined") {
      dragWork.push(performance.now() - startedAt);
    }
    return applyDragStep(session, step);
  }, [applyDragStep]);

  const onDragStop = useCallback(
    (_itemId: string): LayoutResolution => {
      const session = dragSessionRef.current;
      if (!session) {
        return {
          status: "unchanged",
          layout: layoutRef.current,
          changedIds: [],
          unresolvedIds: [],
        };
      }

      const resolution = session.stop();
      const finalLayout = resolution.layout;
      const restoredLayout = dragStartSnapshotRef.current ?? layoutRef.current;
      if (resolution.status === "applied" && !layoutsAreEqual(finalLayout, restoredLayout)) {
        onLayoutChangeRef.current?.(finalLayout);
      }
      layoutRef.current = restoredLayout;
      stableLayoutRef.current = restoredLayout;
      setLayoutState(restoredLayout);
      endDrag();
      return {
        status: resolution.status,
        layout: finalLayout,
        changedIds: resolution.changedIds,
        unresolvedIds: resolution.unresolvedIds,
        reason: resolution.reason,
      };
    },
    [endDrag],
  );

  const onDragCancel = useCallback(
    (_itemId: string): Layout | null => {
      const originalLayout = dragStartSnapshotRef.current;
      if (!originalLayout || !dragSessionRef.current) return null;

      const restoredLayout = basicCloneLayout(originalLayout);
      layoutRef.current = restoredLayout;
      stableLayoutRef.current = restoredLayout;
      setLayoutState(restoredLayout);
      endDrag();
      return restoredLayout;
    },
    [endDrag],
  );

  const onResizeStart = useCallback((itemId: string): LayoutItem | null => {
    const item = getLayoutItem(layoutRef.current, itemId);
    if (!item || item.static) return null;

    const deepCopy = basicCloneLayout(layoutRef.current);
    resizeOriginalLayoutRef.current = deepCopy;
    resizeValidDraftRef.current = deepCopy;
    stableLayoutRef.current = deepCopy;

    setResizeState({
      resizing: { ...item },
      original: { ...item },
      originalLayout: null,
    });

    return item;
  }, []);

  // Handle resize
  const onResize = useCallback(
    (itemId: string, w: number, h: number, x: number, y: number): LayoutResolution | undefined => {
      // The first touch move can run before React renders the active resize.
      const originalLayout = resizeOriginalLayoutRef.current;
      if (!originalLayout) return undefined;

      const current = getLayoutItem(originalLayout, itemId);
      if (!current) return undefined;
      // Preview budgets can reject a solvable target. Stop must still receive it.
      lastReceivedResizeTargetRef.current = { itemId, w, h, x, y };
      const resolution = resolveLayoutOperation(layoutPolicy, originalLayout, {
        kind: "resize-frame",
        itemId,
        target: { w, h, x, y },
      });
      if (resolution.status === "rejected") return undefined;

      resizeValidDraftRef.current = resolution.layout;
      layoutRef.current = resolution.layout;
      stableLayoutRef.current = resolution.layout;
      setLayoutState(resolution.layout);
      const updatedItem = getLayoutItem(resolution.layout, itemId);
      if (updatedItem) {
        setResizeState((prev) => ({
          ...prev,
          resizing: cloneLayoutItemSmart(updatedItem),
        }));
      }
      return resolution;
    },
    [layoutPolicy],
  );

  const onResizeStop = useCallback(
    (_itemId: string): LayoutResolution => {
      const originalLayout = resizeOriginalLayoutRef.current;
      if (!originalLayout) {
        return {
          status: "unchanged",
          layout: layoutRef.current,
          changedIds: [],
          unresolvedIds: [],
        };
      }

      const received = lastReceivedResizeTargetRef.current;
      const finalResolution = resolveLayoutOperation(layoutPolicy, originalLayout, {
        kind: "resize-stop",
        itemId: _itemId,
        target: received ? { w: received.w, h: received.h, x: received.x, y: received.y } : null,
        lastValidDraft: resizeValidDraftRef.current ?? layoutRef.current,
      });
      const finalLayout = finalResolution.layout;
      if (finalResolution.status === "applied" && !layoutsAreEqual(finalLayout, originalLayout)) {
        onLayoutChangeRef.current?.(finalLayout);
      }
      layoutRef.current = originalLayout;
      stableLayoutRef.current = originalLayout;
      setLayoutState(originalLayout);

      resizeOriginalLayoutRef.current = null;
      resizeValidDraftRef.current = null;
      lastReceivedResizeTargetRef.current = null;
      setResizeState({
        resizing: null,
        original: null,
        originalLayout: null,
      });
      return finalResolution;
    },
    [layoutPolicy],
  );

  const onResizeCancel = useCallback((_itemId: string): Layout | null => {
    const originalLayout = resizeOriginalLayoutRef.current;
    if (!originalLayout) return null;

    const restoredLayout = basicCloneLayout(originalLayout);
    layoutRef.current = restoredLayout;
    stableLayoutRef.current = restoredLayout;
    setLayoutState(restoredLayout);

    resizeOriginalLayoutRef.current = null;
    resizeValidDraftRef.current = null;
    lastReceivedResizeTargetRef.current = null;
    setResizeState({
      resizing: null,
      original: null,
      originalLayout: null,
    });
    return restoredLayout;
  }, []);

  return {
    layout: displayLayout,
    layoutDiagnostic,
    setLayout,
    dragState,
    resizeState,
    onDragStart,
    onDrag,
    onDragStop,
    onDragCancel,
    onResizeStart,
    onResize,
    onResizeStop,
    onResizeCancel,
    isInteracting,
    getItem,
  };
}
