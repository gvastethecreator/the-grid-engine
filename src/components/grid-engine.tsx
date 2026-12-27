/**
 * Grid Engine - Core Grid Component
 *
 * A custom grid layout engine with hybrid swap/push behavior.
 */

"use client";

import React, {
  Children,
  Fragment,
  isValidElement,
  startTransition,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from "react";
import { createAnimationRuntime } from "../animation";
import {
  createReducedMotionSource,
  followsSystemReducedMotion,
  motionTokenStyle,
  resolveMotionPolicy,
} from "../animation/motion-policy";
import {
  AnimationRuntimeProvider,
  MotionPolicyProvider,
  useReducedMotionPreference,
} from "./animation-runtime-context";
import { useInteractionTransaction } from "./use-interaction-transaction";
import { useExternalDropSession } from "../hooks/use-external-drop-session";
import {
  COLLISION_ENABLE_CACHE,
  COLLISION_MAX_ITERATIONS,
  COLLISION_MAX_PUSH_ITEMS,
  COLLISION_SPATIAL_GRID_THRESHOLD,
  MIN_RESIZE_DISTANCE,
  RESIZE_MIN_HEIGHT,
  RESIZE_MIN_WIDTH,
  DEFAULT_GRID_CONFIG,
  SWAP_ACTIVATION_DELAY_MS,
  SWAP_ENTER_THRESHOLD,
  SWAP_EXIT_THRESHOLD,
} from "../constants";
import { useGridDebug } from "../debug/debug-context";
import { GridDebugOverlay } from "../debug/debug-overlay";
import { layoutItemsAreEqual, useGridLayout } from "../hooks/use-grid-layout";
import type {
  CustomHandleConfig,
  FeedbackStyle,
  FeedbackTokenSettings,
  GridEngineProps,
  Layout,
  LayoutItem,
} from "../types";
import { getAllCollisions } from "../utils/collision";
import { resolveDragPhysicsConfig } from "../utils/drag-physics";
import type { LayoutPolicy } from "../utils/constraints";
import { resolveLayoutOperation } from "../utils/layout-transfer";
import { createGridGeometry, resolveGridPadding } from "../utils/grid-geometry";
import { GridBackground } from "./grid-background";
import {
  EMPTY_RESIZE_HANDLES,
  resolveDragPhysicsInput,
  resolveGridEngineConfig,
  resolveMotionSettings,
  resolveLayoutItemConfig,
} from "./grid-engine-config-model";
import { resolveGridItemElement, yieldsToTransfer } from "./grid-engine-dom-model";
import { GridItem } from "./grid-item";
import { normalizeDraggedItemOffset } from "./grid-item-model";

export interface GridEngineRef {
  /** Get the current layout */
  getLayout: () => Layout;
  /** Set a new layout */
  setLayout: (layout: Layout) => void;
  /** Get a specific item by ID */
  getItem: (id: string) => LayoutItem | undefined;
  /** Add a new item to the layout */
  addItem: (item: LayoutItem) => void;
  /** Remove an item from the layout */
  removeItem: (id: string) => void;
  /** Get the container element */
  getContainer: () => HTMLDivElement | null;
}

const EMPTY_STYLE: CSSProperties = {};

/** `feedbackStyle` as `--grid-engine-*` custom properties for the grid element. */
function feedbackStyleTokens(feedbackStyle: FeedbackStyle | undefined): Record<string, string> {
  const tokens: Record<string, string> = {};
  const write = (group: "handle" | "drop", settings: FeedbackTokenSettings | undefined) => {
    if (!settings) return;
    if (settings.color !== undefined) tokens[`--grid-engine-${group}-color`] = settings.color;
    if (settings.opacity !== undefined) tokens[`--grid-engine-${group}-opacity`] = String(settings.opacity);
    if (settings.thickness !== undefined) {
      tokens[`--grid-engine-${group}-thickness`] =
        typeof settings.thickness === "number" ? `${settings.thickness}px` : settings.thickness;
    }
  };
  write("handle", feedbackStyle?.handle);
  write("drop", feedbackStyle?.drop);
  return tokens;
}
const EMPTY_RESIZE_HANDLE_CONFIG: CustomHandleConfig[] = [];
const EMPTY_COLLISIONS: LayoutItem[] = [];

function reuseChildElement(prev: ReactElement | undefined, next: ReactElement): ReactElement {
  if (!prev || prev === next) return next;
  if (prev.type !== next.type || prev.key !== next.key) return next;
  const prevProps = prev.props as Record<string, unknown>;
  const nextProps = next.props as Record<string, unknown>;
  const nextKeys = Object.keys(nextProps);
  if (nextKeys.length !== Object.keys(prevProps).length) return next;
  for (const key of nextKeys) {
    if (!Object.is(prevProps[key], nextProps[key])) return next;
  }
  return prev;
}

interface ReusableRow {
  child: ReactElement;
  dragging: boolean;
  item: LayoutItem;
  node: ReactNode;
  resizing: boolean;
  tabIndex: number;
}

function signaturesAreEqual(prev: readonly unknown[] | null, next: readonly unknown[]): boolean {
  if (!prev || prev.length !== next.length) return false;
  return next.every((value, index) => Object.is(value, prev[index]));
}

/** Controlled grid component. The parent owns `layout`; every child key must match a `LayoutItem.i`. See docs/api.md. */
export const GridEngine = React.forwardRef<GridEngineRef, GridEngineProps>(function GridEngine(props, ref) {
  const {
    width,
    layout: initialLayout,
    children,
    // Grid config
    cols = DEFAULT_GRID_CONFIG.cols,
    rowHeight = DEFAULT_GRID_CONFIG.rowHeight,
    squareCells = false,
    margin = DEFAULT_GRID_CONFIG.margin,
    containerPadding = DEFAULT_GRID_CONFIG.containerPadding,
    maxRows = DEFAULT_GRID_CONFIG.maxRows,
    layoutConstraints,
    droppingItem = null,
    droppingPointerId = null,
    transferPreview = null,
    onPaletteDrop,
    // Behavior
    isDraggable = true,
    isResizable = true,
    keyboardInteractionsEnabled = true,
    getItemAriaLabel,
    itemAriaRoleDescription,
    getResizeHandleAriaLabel,
    formatAnnouncement,
    animationRuntime: animationRuntimeProp,
    autoSize = true,
    autoSizeBottomBufferRows = 2,
    compactType = null,
    collisionMode = "push",
    resizeNeighbors = "push",
    adaptiveSwap,
    overlapLayering = "preserve",
    // Drag config
    dragHandleMode,
    draggableHandle,
    draggableCancel,
    useCSSTransforms = true,
    transformScale = 1,
    resizeHandleConfig,
    // Animation config
    animateLayoutChanges = true,
    animationDuration = 300,
    animationEasing = "spring",
    animationStiffness = 600,
    animationDamping = 40,
    respectReducedMotion = true,
    reducedMotion = "system",
    durationScale,
    animationEngine = "waapi",
    // Styling
    className = "",
    style = EMPTY_STYLE,
    innerRef,
    // Debug
    showGridBackground = true,
    alwaysShowGrid = false,
    showDebugOverlay = false,
    // Callbacks
    onLayoutChange,
    onDragStart,
    onDrag,
    onDragStop,
    onResizeStart,
    onResize,
    onResizeStop,
    onItemLockToggle,
    onItemDelete,
    controlsConfig,
    // New drag handle API
    dragHandleConfig,
    // Snap config
    snapConfig,
    placeholderStyle = "soft",
    feedbackPreset = "marked",
    feedbackStyle,
    motion,
    showDraggedItem = false,
    draggedItemOffset,
    dragPhysics,
    positionStrategy,
    collisionThrottleMs = 0,
    collisionMaxIterations = COLLISION_MAX_ITERATIONS,
    collisionMaxPushItems = COLLISION_MAX_PUSH_ITEMS,
    collisionEnableCache = COLLISION_ENABLE_CACHE,
    collisionSpatialGridThreshold = COLLISION_SPATIAL_GRID_THRESHOLD,
    swapEnterThreshold = SWAP_ENTER_THRESHOLD,
    swapExitThreshold = SWAP_EXIT_THRESHOLD,
    swapActivationDelayMs = SWAP_ACTIVATION_DELAY_MS,
    dragMinDistance: dragMinDistanceProp,
    resizeMinDistance = MIN_RESIZE_DISTANCE,
    resizeMinWidth = RESIZE_MIN_WIDTH,
    resizeMinHeight = RESIZE_MIN_HEIGHT,
  } = props;

  const resolvedGridConfig = useMemo(
    () =>
      resolveGridEngineConfig({
        resizeHandleConfig,
        controlsConfig,
        dragHandleMode,
        draggableHandle,
        dragMinDistance: dragMinDistanceProp,
      }),
    [controlsConfig, dragHandleMode, dragMinDistanceProp, draggableHandle, resizeHandleConfig],
  );
  const {
    controlsPosition,
    dragMinDistance,
    draggableHandle: effectiveDraggableHandle,
  } = resolvedGridConfig;

  const ownedAnimationRuntimeRef = useRef(createAnimationRuntime());
  const animationRuntime = animationRuntimeProp ?? ownedAnimationRuntimeRef.current;
  const animationRuntimeRef = useRef(animationRuntime);
  animationRuntimeRef.current = animationRuntime;
  const effectiveAnimationEngine = animationRuntime.getAdapter(animationEngine).name;
  // One reduced-motion listener per grid (none when the mode is forced); every tile
  // reads the policy from context.
  const reducedMotionSourceRef = useRef<ReturnType<typeof createReducedMotionSource> | null>(null);
  reducedMotionSourceRef.current ??= createReducedMotionSource();
  const followsSystem = followsSystemReducedMotion({ reducedMotion, respectReducedMotion });
  const systemPrefersReduced = useReducedMotionPreference(
    reducedMotionSourceRef.current,
    followsSystem,
  );
  const motionPolicy = useMemo(
    () =>
      resolveMotionPolicy({ respectReducedMotion, systemPrefersReduced, reducedMotion, durationScale }),
    [respectReducedMotion, systemPrefersReduced, reducedMotion, durationScale],
  );
  // An inline `motion` object is new each render: key the settings on its fields.
  const motionSettings = useMemo(
    () =>
      resolveMotionSettings(feedbackPreset, {
        liftScale: motion?.liftScale,
        tilt: motion?.tilt,
        settleDuration: motion?.settleDuration,
        settleEasing: motion?.settleEasing,
      }),
    [feedbackPreset, motion?.liftScale, motion?.tilt, motion?.settleDuration, motion?.settleEasing],
  );
  const effectiveDragPhysics = useMemo(
    () => resolveDragPhysicsConfig(resolveDragPhysicsInput(dragPhysics, motionSettings.tilt)),
    [dragPhysics, motionSettings.tilt],
  );
  const draggedOffsetX =
    typeof draggedItemOffset === "number" ? draggedItemOffset : draggedItemOffset?.x;
  const draggedOffsetY =
    typeof draggedItemOffset === "number" ? draggedItemOffset : draggedItemOffset?.y;
  const stableDraggedItemOffset = useMemo(
    () => normalizeDraggedItemOffset(draggedItemOffset),
    [draggedOffsetX, draggedOffsetY],
  );
  const prevChildrenByKeyRef = useRef(new Map<string, ReactElement>());
  const prevRowNodesRef = useRef(new Map<string, ReusableRow>());
  // Rows built under a different shared-props signature are never reused.
  const prevRowSignatureRef = useRef<readonly unknown[] | null>(null);
  const prevRowOrderRef = useRef<string[]>([]);
  // Rows keep their DOM order from a gesture's start until its release motion ends.
  const holdRowOrderRef = useRef(false);
  const [rowOrderTick, bumpRowOrder] = useReducer((tick: number) => tick + 1, 0);

  const containerRef = useRef<HTMLDivElement>(null);
  const effectivePadding = resolveGridPadding(margin, containerPadding);

  const geometry = useMemo(() => {
    const base = { cols, width, rowHeight, margin, containerPadding: effectivePadding };
    const next = createGridGeometry(base);
    // Square cells use the column width as row height.
    return squareCells ? createGridGeometry({ ...base, rowHeight: next.colWidth }) : next;
  }, [squareCells, rowHeight, width, cols, margin, effectivePadding]);
  const effectiveRowHeight = geometry.rowHeight;

  // Palette inserts keep the raw compactType: omitted means the mode's insert default.
  const palettePolicy = useMemo<LayoutPolicy>(
    () => ({
      cols,
      maxRows,
      compactType,
      collisionMode,
      constraints: {
        stepX: layoutConstraints?.stepX,
        stepY: layoutConstraints?.stepY,
        aspectRatio: layoutConstraints?.aspectRatio,
        allowedRegion: layoutConstraints?.allowedRegion,
        custom: layoutConstraints?.custom,
      },
      itemConstraints: layoutConstraints?.itemConstraints,
    }),
    [collisionMode, cols, compactType, layoutConstraints, maxRows],
  );

  const resizeSnapsToCells =
    resizeNeighbors === "shrink" && collisionMode !== "overlap" && collisionMode !== "none";

  // Debug context (returns noop functions if not inside provider)
  const { updateInfo, config } = useGridDebug();

  // Use grid layout hook for state management
  const {
    layout,
    setLayout,
    dragState,
    resizeState,
    onDragStart: hookDragStart,
    onDrag: hookDrag,
    onDragStop: hookDragStop,
    onDragCancel: hookDragCancel,
    onResizeStart: hookResizeStart,
    onResize: hookResize,
    onResizeStop: hookResizeStop,
    onResizeCancel: hookResizeCancel,
    getItem,
  } = useGridLayout({
    layout: initialLayout,
    cols,
    compactType,
    collisionMode,
    resizeNeighbors,
    adaptiveSwap,
    overlapLayering,
    maxRows,
    collisionThrottleMs,
    collisionMaxIterations,
    collisionMaxPushItems,
    collisionEnableCache,
    collisionSpatialGridThreshold,
    swapEnterThreshold,
    swapExitThreshold,
    swapActivationDelayMs,
    onLayoutChange,
    stepX: layoutConstraints?.stepX,
    stepY: layoutConstraints?.stepY,
    aspectRatio: layoutConstraints?.aspectRatio,
    allowedRegion: layoutConstraints?.allowedRegion,
    custom: layoutConstraints?.custom,
    itemConstraints: layoutConstraints?.itemConstraints,
  });

  useEffect(
    () => () => {
      if (!animationRuntimeProp) {
        ownedAnimationRuntimeRef.current.dispose();
      }
    },
    [animationRuntimeProp],
  );

  // Refs for stable access in callbacks without re-creating them
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const [palettePreview, setPalettePreview] = useState<LayoutItem | null>(null);
  const [activeCellId, setActiveCellId] = useState<string | null>(initialLayout[0]?.i ?? null);
  const [announcement, setAnnouncement] = useState("");
  const formatAnnouncementRef = useRef(formatAnnouncement);
  formatAnnouncementRef.current = formatAnnouncement;
  useEffect(() => {
    if (activeCellId && layout.some((item) => item.i === activeCellId)) return;
    setActiveCellId(layout[0]?.i ?? null);
  }, [activeCellId, layout]);
  // Announce once each time the drag target turns invalid.
  const blockedItemId = dragState.isInvalid ? (dragState.dragging?.i ?? null) : null;
  useEffect(() => {
    if (blockedItemId === null) return;
    setAnnouncement(
      formatAnnouncementRef.current?.({ itemId: blockedItemId, kind: "blocked" }) ??
        `Item ${blockedItemId} cannot be dropped here`,
    );
  }, [blockedItemId]);
  const droppingItemRef = useRef(droppingItem);
  droppingItemRef.current = droppingItem;
  const onPaletteDropRef = useRef(onPaletteDrop);
  onPaletteDropRef.current = onPaletteDrop;
  const paletteDropLockRef = useRef(false);

  const palettePointerIdRef = useRef<number | null>(null);
  const paletteSessionItemIdRef = useRef<string | null>(null);
  const lastPrimaryPointerRef = useRef<number | null>(null);

  // Remember the last primary pointer, so a palette drag that arms `droppingItem` on its
  // own pointerdown is owned by that pointer. Only grids that take palette drops listen.
  const acceptsPalette = onPaletteDrop !== undefined || droppingItem != null;
  useEffect(() => {
    if (!acceptsPalette) return;
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      lastPrimaryPointerRef.current = event.pointerId;
      if (
        droppingItemRef.current &&
        !paletteDropLockRef.current &&
        palettePointerIdRef.current === null
      ) {
        palettePointerIdRef.current = event.pointerId;
      }
    };
    const onUp = (event: PointerEvent) => {
      if (lastPrimaryPointerRef.current === event.pointerId) {
        lastPrimaryPointerRef.current = null;
      }
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
    };
  }, [acceptsPalette]);

  // Palette ownership: a new item takes the bound or last primary pointer; an equal
  // `droppingItem` rerender keeps the running session.
  useEffect(() => {
    if (!droppingItem) {
      paletteSessionItemIdRef.current = null;
      palettePointerIdRef.current = null;
      paletteDropLockRef.current = false;
      setPalettePreview(null);
      return;
    }
    const sameItem = paletteSessionItemIdRef.current === droppingItem.i;
    if (sameItem && paletteDropLockRef.current) return;
    if (!sameItem) {
      paletteSessionItemIdRef.current = droppingItem.i;
      palettePointerIdRef.current = droppingPointerId ?? lastPrimaryPointerRef.current;
      paletteDropLockRef.current = false;
    } else if (palettePointerIdRef.current === null) {
      palettePointerIdRef.current = droppingPointerId ?? lastPrimaryPointerRef.current;
    }
    paletteSession.reset();
  }, [droppingItem, droppingPointerId]);

  const proposeInsertAt = (cell: { x: number; y: number }, item: LayoutItem) =>
    resolveLayoutOperation(palettePolicy, layoutRef.current, {
      kind: "insert",
      item,
      x: cell.x,
      y: cell.y,
    });

  const endPaletteSession = () => {
    paletteDropLockRef.current = true;
    palettePointerIdRef.current = null;
    setPalettePreview(null);
  };

  const paletteSession = useExternalDropSession({
    enabled: droppingItem != null,
    getContainer: () => containerRef.current,
    claim: (event, phase) => {
      if (paletteDropLockRef.current) return false;
      if (phase === "escape") return true;
      const owner = palettePointerIdRef.current;
      const pointerId = (event as PointerEvent).pointerId;
      if (phase === "cancel") return owner === null || pointerId === owner;
      if (owner === null || pointerId !== owner) return false;
      return phase === "up" || droppingItemRef.current != null;
    },
    toCell: (point, rect, container) => {
      const item = droppingItemRef.current;
      if (!item) return null;
      const local = geometry.clientToLocal(point, rect, transformScale, {
        left: container.scrollLeft,
        top: container.scrollTop,
      });
      return geometry.cellAt(local, item.w);
    },
    onPreview: (cell) => {
      const item = droppingItemRef.current;
      if (!cell || !item) {
        setPalettePreview(null);
        return;
      }
      const proposal = proposeInsertAt(cell, item);
      setPalettePreview(
        proposal.status === "applied"
          ? (proposal.layout.find((entry) => entry.i === item.i) ?? null)
          : null,
      );
    },
    onDrop: (cell, event) => {
      const item = droppingItemRef.current;
      endPaletteSession();
      if (!cell || !item) return;
      onPaletteDropRef.current?.(proposeInsertAt(cell, item), event);
    },
    onCancel: endPaletteSession,
  });

  // A layout change under a hovering palette item previews the same cell again.
  useEffect(() => {
    paletteSession.reset();
  }, [layout, paletteSession]);

  const dragStateRef = useRef(dragState);
  dragStateRef.current = dragState;
  const resizeStateRef = useRef(resizeState);
  resizeStateRef.current = resizeState;

  const configuredHandleSelector =
    dragHandleConfig && dragHandleConfig.enabled !== false
      ? `.${(dragHandleConfig.className ?? "grid-engine-drag-handle").trim().split(/\s+/)[0]}`
      : undefined;
  const resolvedDraggableHandle = configuredHandleSelector ?? effectiveDraggableHandle;

  // Expose imperative handle
  useImperativeHandle(ref, () => ({
    getLayout: () => layout,
    setLayout: (newLayout: Layout) => setLayout(newLayout),
    getItem,
    addItem: (item: LayoutItem) => {
      setLayout([...layoutRef.current, item]);
    },
    removeItem: (id: string) => {
      setLayout(layoutRef.current.filter((item) => item.i !== id));
    },
    getContainer: () => containerRef.current!,
  }));

  // Forward inner ref if provided
  React.useEffect(() => {
    if (innerRef && typeof innerRef === "object" && "current" in innerRef) {
      (innerRef as React.MutableRefObject<HTMLDivElement | null>).current = containerRef.current;
    }
  }, [innerRef]);

  React.useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;

    const tunedCollisionRuntime =
      collisionThrottleMs !== 0 ||
      collisionMaxIterations !== COLLISION_MAX_ITERATIONS ||
      collisionMaxPushItems !== COLLISION_MAX_PUSH_ITEMS ||
      collisionEnableCache !== COLLISION_ENABLE_CACHE ||
      collisionSpatialGridThreshold !== COLLISION_SPATIAL_GRID_THRESHOLD ||
      swapEnterThreshold !== SWAP_ENTER_THRESHOLD ||
      swapExitThreshold !== SWAP_EXIT_THRESHOLD ||
      (swapActivationDelayMs ?? 0) !== 0;

    if (!tunedCollisionRuntime) return;

    console.info("[the-grid-engine] collision runtime tuning active via GridEngineProps.");
  }, [
    collisionThrottleMs,
    collisionMaxIterations,
    collisionMaxPushItems,
    collisionEnableCache,
    collisionSpatialGridThreshold,
    swapEnterThreshold,
    swapExitThreshold,
    swapActivationDelayMs,
  ]);

  // Update debug info when state changes - OPTIMIZATION: Use RAF to batch updates
  React.useEffect(() => {
    if (!config.enabled) return;

    // Batch debug updates to avoid performance issues during drag/resize
    const rafId = requestAnimationFrame(() => {
      updateInfo({
        layout,
        draggingItem: dragState.dragging,
        resizingItem: resizeState.resizing,
        collisions: dragState.dragging ? getAllCollisions(layout, dragState.dragging) : [],
        gridConfig: {
          cols,
          rowHeight: effectiveRowHeight,
          margin,
          containerPadding: effectivePadding,
        },
      });
    });

    return () => cancelAnimationFrame(rafId);
  }, [
    layout,
    dragState.dragging,
    resizeState.resizing,
    cols,
    effectiveRowHeight,
    margin,
    effectivePadding,
    config.enabled,
    updateInfo,
  ]);

  // Calculate container height
  const containerHeight = useMemo(() => {
    if (!autoSize) return undefined;
    // Include placeholder in height calculation to expand grid while dragging
    const effectiveLayout = dragState.placeholder ? [...layout, dragState.placeholder] : layout;

    const contentHeight = geometry.containerHeight(effectiveLayout);

    const safeBottomBufferRows = Math.max(0, autoSizeBottomBufferRows);

    // One buffer row is one grid row: its height plus the row gap above it.
    return contentHeight + (effectiveRowHeight + geometry.margin[1]) * safeBottomBufferRows;
  }, [
    layout,
    dragState.placeholder,
    effectiveRowHeight,
    geometry,
    autoSize,
    autoSizeBottomBufferRows,
  ]);

  // Drag and resize: one transaction each, with moves coalesced to one per frame.
  const resolveElement = useCallback(
    (itemId: string, target: EventTarget | null) =>
      resolveGridItemElement(itemId, target, containerRef.current),
    [],
  );
  const announceStop = (callback: GridEngineProps["onDragStop"]): NonNullable<GridEngineProps["onDragStop"]> =>
    (...args) => {
      const [, , { i: itemId }, , , element, kind] = args;
      if (kind === "accepted" || (kind === "cancelled" && !yieldsToTransfer(element, itemId))) {
        setAnnouncement(
          formatAnnouncementRef.current?.({ itemId, kind }) ?? `Item ${itemId} change ${kind}`,
        );
      }
      callback?.(...args);
    };
  const dragTransaction = useInteractionTransaction<{ x: number; y: number }>({
    steps: {
      start: hookDragStart,
      move: (itemId, target) => hookDrag(itemId, target.x, target.y),
      stop: hookDragStop,
      cancel: hookDragCancel,
    },
    getItem,
    getLayout: () => layoutRef.current,
    getOriginal: () => dragStateRef.current.original,
    resolveElement,
    previewItem: (resolution, itemId, oldItem) =>
      resolution.layout.find((entry) => entry.i === itemId) ??
      dragStateRef.current.placeholder ??
      oldItem,
    placeholder: (item) => item ?? dragStateRef.current.placeholder,
    onStart: onDragStart,
    onMove: onDrag,
    onStop: announceStop(onDragStop),
  });
  const resizeTransaction = useInteractionTransaction<{ w: number; h: number; x: number; y: number }>({
    steps: {
      start: hookResizeStart,
      move: (itemId, target) => hookResize(itemId, target.w, target.h, target.x, target.y),
      stop: hookResizeStop,
      cancel: hookResizeCancel,
    },
    getItem,
    getLayout: () => layoutRef.current,
    getOriginal: () => resizeStateRef.current.original,
    resolveElement,
    previewItem: (resolution, itemId, oldItem, target) =>
      resolution.layout.find((entry) => entry.i === itemId) ?? { ...oldItem, ...target },
    placeholder: () => null,
    onStart: onResizeStart,
    onMove: onResize,
    onStop: announceStop(onResizeStop),
  });

  // Handle item lock toggle
  const handleItemLockToggle = useCallback(
    (itemId: string) => {
      const item = getItem(itemId);
      if (!item) return;

      const newIsLocked = !item.static;

      // Update layout with new static state
      const newLayout = layoutRef.current.map((l) =>
        l.i === itemId ? { ...l, static: newIsLocked } : l,
      );
      setLayout(newLayout);

      onItemLockToggle?.(itemId, newIsLocked);
    },
    [getItem, setLayout, onItemLockToggle],
  );

  // Handle item delete
  const handleItemDelete = useCallback(
    (itemId: string) => {
      const newLayout = layoutRef.current.filter((l) => l.i !== itemId);
      setLayout(newLayout);
      onItemDelete?.(itemId);
    },
    [setLayout, onItemDelete],
  );

  const handleItemLockToggleRef = useRef(handleItemLockToggle);
  const handleItemDeleteRef = useRef(handleItemDelete);
  handleItemLockToggleRef.current = handleItemLockToggle;
  handleItemDeleteRef.current = handleItemDelete;

  const stableDragStart = dragTransaction.start;
  const stableDrag = useCallback(
    (itemId: string, x: number, y: number, event?: Event | null) =>
      dragTransaction.move(itemId, { x, y }, event),
    [dragTransaction],
  );
  const stableDragStop = dragTransaction.stop;
  const stableDragCancel = dragTransaction.cancel;
  const stableResizeStart = resizeTransaction.start;
  const stableResize = useCallback(
    (itemId: string, w: number, h: number, x: number, y: number, event?: Event | null) =>
      resizeTransaction.move(itemId, { w, h, x, y }, event),
    [resizeTransaction],
  );
  const stableResizeStop = resizeTransaction.stop;
  const stableResizeCancel = resizeTransaction.cancel;
  const stableItemLockToggle = useCallback((itemId: string) => {
    handleItemLockToggleRef.current(itemId);
  }, []);
  const stableItemDelete = useCallback((itemId: string) => {
    handleItemDeleteRef.current(itemId);
  }, []);
  const stableNavigate = useCallback((itemId: string, dx: number, dy: number) => {
    const current = layoutRef.current.find((item) => item.i === itemId);
    if (!current) return;
    const candidates = layoutRef.current.filter((item) => item.i !== itemId && !item.static);
    const next = candidates
      .filter((item) =>
        dx !== 0
          ? item.y === current.y && Math.sign(item.x - current.x) === dx
          : item.x === current.x && Math.sign(item.y - current.y) === dy,
      )
      .sort((a, b) =>
        dx !== 0 ? Math.abs(a.x - current.x) - Math.abs(b.x - current.x) : Math.abs(a.y - current.y) - Math.abs(b.y - current.y),
      )[0];
    if (!next) return;
    setActiveCellId(next.i);
    setAnnouncement(
      formatAnnouncementRef.current?.({ itemId: next.i, kind: "selected" }) ??
        `Item ${next.i} selected`,
    );
    requestAnimationFrame(() => {
      const node = containerRef.current?.querySelector(`[data-grid-id="${next.i}"]`) as HTMLElement | null;
      node?.focus();
    });
  }, []);

  const getCurrentLayout = useCallback(() => layoutRef.current, []);

  // Every engine-level value a row passes to its GridItem. A change here rebuilds
  // all rows; only per-item state (item, child, drag/resize, tabIndex) lets a row
  // be reused. Arrays are listed by value so inline `margin` props stay cheap.
  const sharedRowSignature = [
    cols,
    width,
    effectiveRowHeight,
    margin[0],
    margin[1],
    effectivePadding[0],
    effectivePadding[1],
    dragMinDistance,
    resizeMinDistance,
    resizeSnapsToCells,
    resizeMinHeight,
    resizeMinWidth,
    isDraggable,
    isResizable,
    keyboardInteractionsEnabled,
    getItemAriaLabel,
    itemAriaRoleDescription,
    getResizeHandleAriaLabel,
    useCSSTransforms,
    transformScale,
    resolvedDraggableHandle,
    dragHandleConfig,
    draggableCancel,
    resolvedGridConfig,
    controlsPosition,
    controlsConfig,
    positionStrategy,
    snapConfig,
    showDraggedItem,
    stableDraggedItemOffset,
    effectiveDragPhysics,
    motionSettings,
    respectReducedMotion,
    animateLayoutChanges,
    animationDuration,
    animationEasing,
    animationStiffness,
    animationDamping,
    effectiveAnimationEngine,
    onItemLockToggle,
    onItemDelete,
    stableNavigate,
    getCurrentLayout,
  ] as const;

  // Process children and map to layout items
  const processedChildren = useMemo(() => {
    const itemsById = new Map(layout.map((item) => [item.i, item]));
    const nextChildrenByKey = new Map<string, ReactElement>();
    const nextRowNodes = new Map<string, ReusableRow>();
    const canReuseRows = signaturesAreEqual(prevRowSignatureRef.current, sharedRowSignature);
    const mapped: Array<readonly [string, ReactNode]> = [];
    Children.forEach(children, (child) => {
      if (!isValidElement(child)) return;

      const key = child.key as string;
      if (!key) {
        if (process.env.NODE_ENV === "development") {
          console.warn("GridEngine: Child is missing a key prop");
        }
        return null;
      }

      const item = itemsById.get(key);
      if (!item) {
        if (process.env.NODE_ENV === "development") {
          console.warn(`GridEngine: No layout item found for key "${key}"`);
        }
        return null;
      }

      const stableChild = reuseChildElement(
        prevChildrenByKeyRef.current.get(key),
        child as ReactElement,
      );
      nextChildrenByKey.set(key, stableChild);

      const isDragging = dragState.dragging?.i === key;
      const isResizing = resizeState.resizing?.i === key;
      const tabIndex = item.i === activeCellId ? 0 : -1;
      const shouldRenderOriginClone =
        showDraggedItem && isDragging && !!dragState.original && dragState.original.i === key;
      const prevRow = canReuseRows ? prevRowNodesRef.current.get(key) : undefined;
      if (
        prevRow &&
        !shouldRenderOriginClone &&
        prevRow.child === stableChild &&
        prevRow.dragging === isDragging &&
        prevRow.resizing === isResizing &&
        prevRow.tabIndex === tabIndex &&
        layoutItemsAreEqual(prevRow.item, item)
      ) {
        mapped.push([key, prevRow.node]);
        nextRowNodes.set(key, prevRow);
        return;
      }

      const resolvedItemConfig = resolveLayoutItemConfig(resolvedGridConfig, item);

      const cell = (
        <Fragment key={`frag-${key}`}>
          {shouldRenderOriginClone && dragState.original ? (
            <GridItem
              animateLayoutChanges={false}
              animationDamping={animationDamping}
              animationDuration={animationDuration}
              animationEasing={animationEasing}
              animationEngine={effectiveAnimationEngine}
              animationStiffness={animationStiffness}
              aria-hidden="true"
              className="grid-engine-origin-clone"
              cols={cols}
              containerPadding={effectivePadding}
              containerWidth={width}
              controlsPosition={controlsPosition}
              draggableCancel={draggableCancel}
              draggableHandle={resolvedDraggableHandle}
              isDraggable={false}
              isDragging={false}
              isResizable={false}
              isResizing={false}
              keyboardInteractionsEnabled={false}
              item={dragState.original}
              key={`${key}-origin-clone`}
              getLayout={getCurrentLayout}
              margin={margin}
              resizeHandleConfig={[]}
              resizeHandles={EMPTY_RESIZE_HANDLES}
              controlsConfig={controlsConfig}
              draggedItemOffset={stableDraggedItemOffset}
              dragPhysics={false}
              positionStrategy={positionStrategy}
              rowHeight={effectiveRowHeight}
              respectReducedMotion={respectReducedMotion}
              showControls={false}
              showDraggedItem={false}
              snapConfig={snapConfig}
              resizeMinHeight={resizeMinHeight}
              resizeMinWidth={resizeMinWidth}
              resizeMinDistance={resizeMinDistance}
              dragMinDistance={dragMinDistance}
              transformScale={transformScale}
              useCSSTransforms={useCSSTransforms}
            >
              {stableChild}
            </GridItem>
          ) : null}

          <GridItem
            animateLayoutChanges={animateLayoutChanges}
            animationDamping={animationDamping}
            animationDuration={animationDuration}
            animationEasing={animationEasing}
            animationEngine={effectiveAnimationEngine}
            animationStiffness={animationStiffness}
            cols={cols}
            containerPadding={effectivePadding}
            containerWidth={width}
            controlsPosition={controlsPosition}
            draggableCancel={draggableCancel}
            draggableHandle={resolvedDraggableHandle}
            dragHandleConfig={dragHandleConfig}
            isDraggable={isDraggable && item.isDraggable !== false}
            isDragging={isDragging}
            isResizable={isResizable && item.isResizable !== false}
            isResizing={isResizing}
            keyboardInteractionsEnabled={keyboardInteractionsEnabled}
            getItemAriaLabel={getItemAriaLabel}
            getResizeHandleAriaLabel={getResizeHandleAriaLabel}
            itemAriaRoleDescription={itemAriaRoleDescription}
            item={item}
            key={key}
            getLayout={getCurrentLayout}
            margin={margin}
            onDelete={onItemDelete ? stableItemDelete : undefined}
            onNavigate={keyboardInteractionsEnabled ? stableNavigate : undefined}
            tabIndex={tabIndex}
            onDrag={stableDrag}
            onDragCancel={stableDragCancel}
            onDragStart={stableDragStart}
            onDragStop={stableDragStop}
            onResize={stableResize}
            onResizeCancel={stableResizeCancel}
            onResizeStart={stableResizeStart}
            onResizeStop={stableResizeStop}
            onToggleLock={onItemLockToggle ? stableItemLockToggle : undefined}
            resizeHandleConfig={resolvedItemConfig.resizeHandleConfig}
            resizeHandles={resolvedItemConfig.resizeHandles}
            controlsConfig={resolvedItemConfig.controlsConfig}
            draggedItemOffset={stableDraggedItemOffset}
            dragPhysics={effectiveDragPhysics}
            motionSettings={motionSettings}
            positionStrategy={positionStrategy}
            rowHeight={effectiveRowHeight}
            respectReducedMotion={respectReducedMotion}
            showControls={resolvedItemConfig.showControls}
            showDraggedItem={showDraggedItem}
            snapConfig={snapConfig}
            resizeMinHeight={resizeMinHeight}
            resizeMinWidth={resizeMinWidth}
            resizeMinDistance={resizeMinDistance}
            resizeSnapsToCells={resizeSnapsToCells}
            dragMinDistance={resolvedItemConfig.dragMinDistance}
            transformScale={transformScale}
            useCSSTransforms={useCSSTransforms}
          >
            {stableChild}
          </GridItem>
        </Fragment>
      );
      const node = (
        <div key={`row-${key}`} role="row" style={{ display: "contents" }}>
          {cell}
        </div>
      );
      mapped.push([key, node]);
      nextRowNodes.set(key, {
        child: stableChild,
        dragging: isDragging,
        item,
        node,
        resizing: isResizing,
        tabIndex,
      });
    });
    prevChildrenByKeyRef.current = nextChildrenByKey;
    prevRowNodesRef.current = nextRowNodes;
    prevRowSignatureRef.current = sharedRowSignature;
    // Rows follow reading order (y, then x), except during a pointer gesture and its
    // release motion: moving the active tile's DOM node releases its pointer capture
    // and cancels the drag, and re-inserting rows cancels CSS transitions.
    if (dragState.dragging || resizeState.resizing) holdRowOrderRef.current = true;
    let ordered: Array<readonly [string, ReactNode]>;
    if (holdRowOrderRef.current) {
      const rank = new Map(prevRowOrderRef.current.map((key, index) => [key, index]));
      const rankOf = (key: string) => rank.get(key) ?? Number.MAX_SAFE_INTEGER;
      ordered = mapped.toSorted((left, right) => rankOf(left[0]) - rankOf(right[0]));
    } else {
      const itemById = new Map(layout.map((entry) => [entry.i, entry]));
      ordered = mapped.toSorted((left, right) => {
        const a = itemById.get(left[0]);
        const b = itemById.get(right[0]);
        if (!a || !b) return 0;
        return a.y - b.y || a.x - b.x;
      });
    }
    prevRowOrderRef.current = ordered.map(([key]) => key);
    return ordered.map(([, node]) => node);
  }, [
    children,
    layout,
    // Interaction state
    dragState.dragging?.i,
    dragState.original,
    resizeState.resizing?.i,
    activeCellId,
    rowOrderTick,
    // Fixed length, so spreading keeps the dependency list stable.
    ...sharedRowSignature,
  ]);

  const shouldShowBackground =
    showGridBackground &&
    (dragState.dragging !== null ||
      resizeState.resizing !== null ||
      config.showGrid ||
      alwaysShowGrid);

  const isDragging = dragState.dragging !== null;
  const isResizing = resizeState.resizing !== null;

  // Sort rows back into reading order once the release glide and settle are over, in
  // a separate low-priority commit: re-inserting hundreds of rows in the release
  // commit blocked the main thread (and would cut a running release transition).
  const isInteracting = isDragging || isResizing;
  const releaseMotionMs =
    motionPolicy.duration("release", motionSettings.settleDuration) +
    motionPolicy.duration("settle") +
    (motionPolicy.reduced ? 0 : 24);
  useEffect(() => {
    if (isInteracting || !holdRowOrderRef.current) return;
    const timer = window.setTimeout(() => {
      holdRowOrderRef.current = false;
      startTransition(bumpRowOrder);
    }, releaseMotionMs);
    return () => window.clearTimeout(timer);
  }, [isInteracting, releaseMotionMs]);

  const gridBackgroundNode = showGridBackground ? (
    <GridBackground
      animationEngine={effectiveAnimationEngine}
      activeItemId={dragState.dragging?.i ?? resizeState.resizing?.i ?? null}
      cols={cols}
      containerPadding={effectivePadding}
      height={containerHeight}
      isInteracting={isDragging || isResizing}
      margin={margin}
      occupiedLayout={layout}
      rowHeight={effectiveRowHeight}
      rows="auto"
      visible={shouldShowBackground}
      width={width}
    />
  ) : null;

  const shouldShowDebugOverlay = showDebugOverlay || config.enabled;
  const debugOverlayNode = shouldShowDebugOverlay ? (
    <GridDebugOverlay
      collisions={EMPTY_COLLISIONS}
      cols={cols}
      containerPadding={effectivePadding}
      draggingItem={dragState.dragging}
      hideGridLines={alwaysShowGrid}
      layout={layout}
      margin={margin}
      rowHeight={effectiveRowHeight}
      width={width}
    />
  ) : null;

  const placeholderNode =
    placeholderStyle !== "none" && dragState.placeholder && dragState.dragging ? (
      <GridItem
        className={`grid-engine-placeholder${dragState.isInvalid ? " grid-engine-placeholder-invalid" : ""}`}
        animateLayoutChanges={true}
        animationEngine={effectiveAnimationEngine}
        cols={cols}
        containerPadding={effectivePadding}
        containerWidth={width}
        isDraggable={false}
        isDragging={false}
        isPlaceholder={true}
        isResizable={false}
        isResizing={false}
        keyboardInteractionsEnabled={false}
        item={dragState.placeholder}
        key="placeholder"
        margin={margin}
        resizeHandleConfig={EMPTY_RESIZE_HANDLE_CONFIG}
        resizeHandles={EMPTY_RESIZE_HANDLES}
        dragMinDistance={dragMinDistance}
        positionStrategy={positionStrategy}
        rowHeight={effectiveRowHeight}
        showControls={false}
        transformScale={transformScale}
        useCSSTransforms={useCSSTransforms}
      >
        <div className="grid-engine-placeholder-content" />
      </GridItem>
    ) : null;

  const visibleTransferPreview = palettePreview ?? transferPreview;
  const palettePreviewNode =
    visibleTransferPreview ? (
      <GridItem
        animateLayoutChanges={false}
        animationEngine={effectiveAnimationEngine}
        aria-hidden="true"
        className="grid-engine-palette-preview"
        cols={cols}
        containerPadding={effectivePadding}
        containerWidth={width}
        isDraggable={false}
        isDragging={false}
        isPlaceholder={true}
        isResizable={false}
        isResizing={false}
        item={visibleTransferPreview}
        keyboardInteractionsEnabled={false}
        key={`palette-${visibleTransferPreview.i}`}
        margin={margin}
        resizeHandleConfig={EMPTY_RESIZE_HANDLE_CONFIG}
        resizeHandles={EMPTY_RESIZE_HANDLES}
        rowHeight={effectiveRowHeight}
        showControls={false}
        transformScale={transformScale}
        useCSSTransforms={useCSSTransforms}
      >
        <div className="grid-engine-placeholder-content" />
      </GridItem>
    ) : null;

  // Container style
  const containerStyle: CSSProperties = {
    position: "relative",
    width: "100%",
    height: autoSize ? containerHeight : undefined,
    minHeight: autoSize ? containerHeight : undefined,
    ...feedbackStyleTokens(feedbackStyle),
    ...motionTokenStyle(motionPolicy, !followsSystem),
    ...style,
  };

  return (
    <AnimationRuntimeProvider value={animationRuntimeRef.current}>
      <MotionPolicyProvider value={motionPolicy}>
        <div
          aria-colcount={cols}
          className={`grid-engine grid-engine-ghost-${placeholderStyle} ${isDragging ? "grid-engine-is-dragging" : ""} ${isDragging && dragState.isInvalid ? "grid-engine-drop-invalid" : ""} ${isResizing ? "grid-engine-is-resizing" : ""} ${effectiveAnimationEngine === "gsap" ? "grid-engine-animation-gsap" : ""} ${effectiveDragPhysics.enabled ? "grid-engine-drag-physics-enabled" : ""} ${className}`}
          data-animation-engine={effectiveAnimationEngine}
          data-drag-physics={effectiveDragPhysics.enabled ? "enabled" : "disabled"}
          data-dropping={droppingItem?.i ?? ""}
          data-feedback-preset={feedbackPreset}
          data-reduced-motion={followsSystem ? undefined : motionPolicy.reduced ? "always" : "never"}
          ref={containerRef}
          role="grid"
          style={containerStyle}
        >
          <div
            aria-live="polite"
            className="grid-engine-announcer"
            style={{
              position: "absolute",
              width: 1,
              height: 1,
              overflow: "hidden",
              clip: "rect(0 0 0 0)",
            }}
          >
            {announcement}
          </div>
          {gridBackgroundNode}
          {processedChildren}
          {placeholderNode}
          {palettePreviewNode}
          {debugOverlayNode}
        </div>
      </MotionPolicyProvider>
    </AnimationRuntimeProvider>
  );
});

GridEngine.displayName = "GridEngine";
