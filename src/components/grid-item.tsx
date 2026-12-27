/**
 * Grid Engine - GridItem Component
 *
 * Individual grid item with drag and resize capabilities.
 * Supports multiple animation engines: motion (WAAPI), css, or none
 */

"use client";

import {
  type CSSProperties,
  type KeyboardEvent,
  memo,
  type MouseEvent,
  type ReactNode,
  forwardRef,
  type TouchEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { AnimationEngine } from "../animation";
import { mapEasingToCss } from "../animation/easing-model";
import { MOTION_TOKENS } from "../animation/motion-policy";
import { useGridAnimationAdapter, useGridMotionPolicy } from "./animation-runtime-context";
import { DragHandle } from "./drag-handles";
import {
  MOTION_PRESETS,
  RESIZE_MIN_HEIGHT,
  RESIZE_MIN_WIDTH,
} from "../constants";
import type {
  ControlsConfig,
  ControlsPosition,
  CustomHandleConfig,
  DragHandleConfig,
  DragPositionStrategyContext,
  DragPreviewOffset,
  GridItemAriaLabelFormatter,
  GridResizeHandleAriaLabelFormatter,
  Layout,
  LayoutItem,
  Position,
  PositionStrategy,
  PositionStrategyContext,
  ResizeHandleAxis,
} from "../types";
import {
  appendDragPhysicsTransform,
  createDragFollow,
  DRAG_PHYSICS_REST_STATE,
  type DragFollow,
  type DragFollowOptions,
  dragFollowStyle,
  type DragPhysicsInput,
  type DragPhysicsState,
  dragPhysicsStatesAreEqual,
  recordDragTarget,
  resolveDragPhysicsConfig,
  stepDragFollow,
} from "../utils/drag-physics";
import { createEdgeAutoScrollSession } from "../utils/edge-auto-scroll-session";
import { createGridGeometry } from "../utils/grid-geometry";
import type { SnapConfig } from "../utils/snapping";
import { DEFAULT_SNAP_CONFIG } from "../utils/snapping";
import { resolveGridItemConfig, type ResolvedMotionSettings } from "./grid-engine-config-model";
import { createGridItemMotion } from "./grid-item-motion";
import {
  resolveGridItemDragBounds,
  resolveGridItemDragPreview,
  resolveGridItemDragSnapPosition,
} from "./grid-item-drag-session";
import { resolveGridItemKeyboardAction } from "./grid-item-interaction-runtime";
import { resolveGridItemResizePlan } from "./grid-item-resize-session";
import { yieldsToTransfer } from "./grid-engine-dom-model";
import { gridItemPropsAreEqual, normalizeDraggedItemOffset } from "./grid-item-model";
import { useGridItemPointerSession } from "./use-grid-item-pointer-session";

/**
 * Controls inside a tile that never start a pointer drag (unless they match
 * `draggableHandle`). `draggableCancel` adds selectors on top of this list.
 * A `role="button"`/`role="link"` element that is the tile's content root is
 * treated as the tile itself, so clickable cards stay draggable.
 */
const INTERACTIVE_CONTROL_SELECTOR =
  "button, a, input, textarea, select, summary, label, [contenteditable], [role='button'], [role='link'], [role='textbox']";
const NATIVE_OR_EDITABLE_CONTROL_SELECTOR =
  "button, a, input, textarea, select, summary, label, [contenteditable], [role='textbox']";

export interface GridItemProps {
  item: LayoutItem;
  /** Stable reader for the engine's current layout (snap and position strategies). */
  getLayout?: () => Layout;
  cols: number;
  containerWidth: number;
  rowHeight: number;
  margin: [number, number];
  containerPadding: [number, number];
  isDraggable: boolean;
  isResizable: boolean;
  keyboardInteractionsEnabled?: boolean;
  getItemAriaLabel?: GridItemAriaLabelFormatter;
  itemAriaRoleDescription?: string;
  getResizeHandleAriaLabel?: GridResizeHandleAriaLabelFormatter;
  useCSSTransforms: boolean;
  transformScale: number;
  draggableHandle?: string;
  dragHandleConfig?: DragHandleConfig;
  /**
   * Extra selectors that cancel a pointer drag. Built-in interactive controls
   * (buttons, links, form fields, `[contenteditable]`, `role="button" | "link" | "textbox"`)
   * always cancel it unless they match `draggableHandle`.
   */
  draggableCancel?: string;
  resizeHandleConfig?: CustomHandleConfig[];
  resizeHandles?: readonly ResizeHandleAxis[] | ResizeHandleAxis[];
  isDragging: boolean;
  isResizing: boolean;
  isPlaceholder?: boolean;
  controlsConfig?: ControlsConfig;
  showControls?: boolean;
  showDraggedItem?: boolean;
  draggedItemOffset?: DragPreviewOffset;
  dragPhysics?: DragPhysicsInput;
  /** Lift scale and drop glide, resolved by the grid from its preset and `motion` prop. */
  motionSettings?: ResolvedMotionSettings;
  positionStrategy?: PositionStrategy;
  respectReducedMotion?: boolean;
  controlsPosition?: ControlsPosition;
  animationEngine?: AnimationEngine;
  animateLayoutChanges?: boolean;
  animationDuration?: number;
  animationEasing?:
    | "linear"
    | "ease"
    | "ease-in"
    | "ease-out"
    | "ease-in-out"
    | "spring"
    | "bounce";
  animationStiffness?: number;
  animationDamping?: number;
  onDragStart?: (itemId: string, e: MouseEvent | TouchEvent | Event) => void;
  onDrag?: (itemId: string, x: number, y: number, event?: Event | null) => void;
  onDragStop?: (itemId: string, event?: Event | null) => void;
  onDragCancel?: (itemId: string, event?: Event | null) => void;
  onResizeStart?: (itemId: string, e: MouseEvent | TouchEvent | Event) => void;
  onResize?: (
    itemId: string,
    w: number,
    h: number,
    x: number,
    y: number,
    event?: Event | null,
  ) => void;
  onResizeStop?: (itemId: string, event?: Event | null) => void;
  onResizeCancel?: (itemId: string, event?: Event | null) => void;
  onToggleLock?: (itemId: string) => void;
  onDelete?: (itemId: string) => void;
  onNavigate?: (itemId: string, dx: number, dy: number) => void;
  tabIndex?: number;
  "aria-hidden"?: boolean | "true";
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  snapConfig?: SnapConfig;
  resizeMinWidth?: number;
  resizeMinHeight?: number;
  resizeMinDistance?: number;
  dragMinDistance?: number;
  /**
   * While resizing, draw the tile on the cells the layout gives it instead of following the
   * pointer, so it visibly stops where the resize stops.
   */
  resizeSnapsToCells?: boolean;
}

const EMPTY_STYLE: CSSProperties = {};
interface InteractionPreview {
  height: number;
  left: number;
  top: number;
  width: number;
}

const useClientLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const GridItemComponent = forwardRef<HTMLDivElement, GridItemProps>(function GridItem(props, ref) {
  const {
    item,
    getLayout,
    cols,
    containerWidth,
    rowHeight,
    margin,
    containerPadding,
    isDraggable,
    isResizable,
    keyboardInteractionsEnabled = true,
    getItemAriaLabel,
    itemAriaRoleDescription,
    getResizeHandleAriaLabel,
    useCSSTransforms,
    transformScale,
    draggableHandle,
    dragHandleConfig,
    draggableCancel,
    resizeHandleConfig,
    resizeHandles: resizeHandlesLegacy,
    isDragging,
    isResizing,
    isPlaceholder = false,
    controlsConfig,
    showControls,
    showDraggedItem = false,
    draggedItemOffset,
    dragPhysics = false,
    motionSettings = MOTION_PRESETS.marked,
    positionStrategy,
    respectReducedMotion = true,
    controlsPosition = "bottom-left",
    animationEngine = "waapi",
    animateLayoutChanges = true,
    animationDuration = 300,
    animationEasing = "spring",
    animationStiffness = 600,
    animationDamping = 40,
    onDragStart,
    onDrag,
    onDragStop,
    onDragCancel,
    onResizeStart,
    onResize,
    onResizeStop,
    onResizeCancel,
    onToggleLock,
    onDelete,
    onNavigate,
    tabIndex: tabIndexProp,
    "aria-hidden": ariaHiddenProp,
    children,
    className = "",
    style = EMPTY_STYLE,
    snapConfig: userSnapConfig,
    resizeMinWidth = RESIZE_MIN_WIDTH,
    resizeMinHeight = RESIZE_MIN_HEIGHT,
    resizeMinDistance = 0,
    dragMinDistance,
    resizeSnapsToCells = false,
  } = props;

  const animationAdapter = useGridAnimationAdapter(animationEngine);
  const effectiveAnimationEngine = animationAdapter.name;
  // The grid's motion policy decides reduced motion and every phase duration.
  // Reduced motion: reflow, release, and settle jump to place; no lerp, no pickup
  // scale, no inline movement transitions (inline wins over the stylesheet).
  const motionPolicy = useGridMotionPolicy(respectReducedMotion);
  const reduceMotion = motionPolicy.reduced;
  const motionTransitions = motionPolicy.transitions;
  // The preset (or `motion`) sets the drop glide and the lift; the policy zeroes them.
  const releaseMs = motionPolicy.duration("release", motionSettings.settleDuration);
  const settleMs = motionPolicy.duration("settle");
  const liftMs = motionPolicy.duration("lift");
  const liftScale = reduceMotion ? 1 : motionSettings.liftScale;
  const releaseSpring = motionSettings.settleEasing === "spring";
  const releaseTransition = useMemo(() => {
    const easing = releaseSpring ? mapEasingToCss("spring") : MOTION_TOKENS.easeOut;
    return [
      ...["transform", "left", "top"].map((property) => `${property} ${releaseMs}ms ${easing}`),
      ...["width", "height", "box-shadow"].map((property) => `${property} ${releaseMs}ms ease`),
    ].join(", ");
  }, [releaseMs, releaseSpring]);

  const safeTransformScale = useMemo(
    () => (Number.isFinite(transformScale) && transformScale > 0 ? transformScale : 1),
    [transformScale],
  );

  const {
    resizeHandleConfig: effectiveResizeHandleConfig,
    resizeHandles: effectiveResizeHandles,
    controlsConfig: effectiveControlsConfig,
    showControls: effectiveShowControls,
    dragMinDistance: effectiveDragMinDistance,
  } = resolveGridItemConfig({
    resizeHandleConfig,
    resizeHandles: resizeHandlesLegacy,
    controlsConfig,
    showControls,
    dragMinDistance,
  });

  // Merge snap config with defaults - always use defaults if not provided
  const snapConfig = userSnapConfig
    ? { ...DEFAULT_SNAP_CONFIG, ...userSnapConfig }
    : DEFAULT_SNAP_CONFIG;
  const effectiveResizeMinDistance = Math.max(0, resizeMinDistance ?? 0);
  const effectiveDraggedItemOffset = useMemo(
    () => normalizeDraggedItemOffset(draggedItemOffset),
    [draggedItemOffset],
  );
  const resolvedDragPhysics = useMemo(() => resolveDragPhysicsConfig(dragPhysics), [dragPhysics]);

  const elementRef = useRef<HTMLDivElement>(null);
  const motionRef = useRef<ReturnType<typeof createGridItemMotion> | null>(null);
  motionRef.current ??= createGridItemMotion();
  const motion = motionRef.current;

  const geometry = useMemo(
    () => createGridGeometry({ cols, width: containerWidth, rowHeight, margin, containerPadding }),
    [cols, containerWidth, rowHeight, margin, containerPadding],
  );
  // Props copied to refs during render, so handlers read the current value without
  // one effect per tile per prop (500 tiles mounted ~7k effects before).
  const geometryRef = useRef(geometry);
  geometryRef.current = geometry;

  useEffect(() => {
    motion.update({
      kind: "binding",
      adapter: animationAdapter,
      element: elementRef.current,
    });
  }, [animationAdapter, motion]);

  /** Applies a drag pointer position; true when the drag is active (past its min distance). */
  const applyDragPointerRef = useRef<(clientX: number, clientY: number, event?: PointerEvent) => boolean>(
    () => false,
  );
  // Created once per tile (a `useRef(create())` argument would run on every render).
  const edgeScrollSessionRef = useRef<ReturnType<typeof createEdgeAutoScrollSession> | null>(null);
  edgeScrollSessionRef.current ??= createEdgeAutoScrollSession({
    getOrigin: () => elementRef.current?.closest(".grid-engine") as HTMLElement | null,
    onScrolled: (pointer) => {
      const origin = elementRef.current?.closest(".grid-engine") as HTMLElement | null;
      const gridRect = origin?.getBoundingClientRect();
      if (gridRect) {
        dragStateRef.current.gridClientLeft = gridRect.left;
        dragStateRef.current.gridClientTop = gridRect.top;
        dragStateRef.current.hasGridRect = true;
      }
      applyDragPointerRef.current(pointer.x, pointer.y);
    },
  });
  const edgeScrollSession = edgeScrollSessionRef.current;

  const stopEdgeAutoScroll = useCallback(() => {
    edgeScrollSession.stop();
  }, [edgeScrollSession]);

  const tickEdgeAutoScroll = useCallback(
    (pointer: { x: number; y: number }) => {
      edgeScrollSession.tick(pointer);
    },
    [edgeScrollSession],
  );

  // Unmount: the node leaves the document, which ends its CSS transitions. Stop only
  // the adapter tween and the pending frames/timers; `motion.dispose()` would read
  // `getAnimations()`/computed style and force a style recalc of the whole grid in
  // the commit that removes the node (the drag placeholder on every release).
  const animationAdapterRef = useRef(animationAdapter);
  animationAdapterRef.current = animationAdapter;
  useEffect(() => {
    const element = elementRef.current;
    return () => {
      motion.cancel();
      if (element) animationAdapterRef.current.kill(element);
      edgeScrollSession.stop();
    };
  }, [motion, edgeScrollSession]);

  const dragStateRef = useRef({
    startX: 0,
    startY: 0,
    itemX: 0,
    itemY: 0,
    pixelLeft: 0,
    pixelTop: 0,
    pixelWidth: 0,
    pixelHeight: 0,
    grabX: 0,
    grabY: 0,
    gridClientLeft: 0,
    gridClientTop: 0,
    hasGridRect: false,
  });

  const resizeStateRef = useRef({
    startX: 0,
    startY: 0,
    itemW: 0,
    itemH: 0,
    itemX: 0,
    itemY: 0,
    pixelWidth: 0,
    pixelHeight: 0,
    pixelLeft: 0,
    pixelTop: 0,
    handle: null as ResizeHandleAxis | null,
  });

  const handleDragMoveRef = useRef<((event: PointerEvent) => void) | null>(null);
  const handleDragEndRef = useRef<((event?: Event | null) => void) | null>(null);
  const handleDragCancelRef = useRef<((event?: Event | null) => void) | null>(null);
  const handleResizeMoveRef = useRef<((event: PointerEvent) => void) | null>(null);
  const handleResizeEndRef = useRef<((event?: Event | null) => void) | null>(null);
  const handleResizeCancelRef = useRef<((event?: Event | null) => void) | null>(null);
  const {
    beginDrag,
    beginResize,
    dragPointerDown,
    endDrag,
    endResize,
    localDragging,
    localResizing,
    moveDrag,
    moveResize,
    resetDrag,
    resetResize,
  } = useGridItemPointerSession({
    dragCancel: handleDragCancelRef,
    dragEnd: handleDragEndRef,
    dragMove: handleDragMoveRef,
    resizeCancel: handleResizeCancelRef,
    resizeEnd: handleResizeEndRef,
    resizeMove: handleResizeMoveRef,
  });

  const [settlingInteraction, setSettlingInteraction] = useState<"drag" | "resize" | null>(null);
  const [activeResizeHandle, setActiveResizeHandle] = useState<ResizeHandleAxis | null>(null);
  const [keyboardActive, setKeyboardActive] = useState<"drag" | "resize" | null>(null);
  const keyboardStartRef = useRef<{
    h: number;
    mode: "drag" | "resize";
    w: number;
    x: number;
    y: number;
  } | null>(null);
  const [interactionPreview, setInteractionPreviewState] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [dragReleasePreview, setDragReleasePreview] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [dragReleaseTransitionEnabled, setDragReleaseTransitionEnabled] = useState(false);
  const [dragPhysicsState, setDragPhysicsState] =
    useState<DragPhysicsState>(DRAG_PHYSICS_REST_STATE);
  // Lift scale the release glide starts from (1 at rest).
  const [releaseLift, setReleaseLift] = useState(1);

  // Refs for frequently-changing values, so callbacks are not recreated. The preview
  // ref always holds the last requested preview (the setter writes both; a pointer
  // drag writes only the ref, see `followDragPointer`).
  const safeTransformScaleRef = useRef(safeTransformScale);
  safeTransformScaleRef.current = safeTransformScale;
  const useCSSTransformsRef = useRef(useCSSTransforms);
  useCSSTransformsRef.current = useCSSTransforms;
  const positionStrategyRef = useRef(positionStrategy);
  positionStrategyRef.current = positionStrategy;
  const interactionPreviewRef = useRef(interactionPreview);
  const dragPhysicsStateRef = useRef(dragPhysicsState);
  const setInteractionPreview = useCallback((next: InteractionPreview | null) => {
    interactionPreviewRef.current = next;
    setInteractionPreviewState(next);
  }, []);

  const positionStrategyContext = useMemo<PositionStrategyContext>(
    () => ({
      item,
      // Read on access: the engine's layout changes without re-rendering still tiles.
      get layout() {
        return getLayout?.() ?? [item];
      },
      cols,
      containerWidth,
      rowHeight,
      margin,
      containerPadding,
      useCSSTransforms,
      transformScale: safeTransformScale,
      isDragging: localDragging || isDragging,
      isResizing: localResizing || isResizing,
      isPlaceholder,
    }),
    [
      item,
      getLayout,
      cols,
      containerWidth,
      rowHeight,
      margin,
      containerPadding,
      useCSSTransforms,
      safeTransformScale,
      localDragging,
      isDragging,
      localResizing,
      isResizing,
      isPlaceholder,
    ],
  );

  const resolveDragPosition = useCallback(
    (
      nextPosition: { x: number; y: number },
      phase: DragPositionStrategyContext["phase"],
      client: { x: number; y: number },
      delta: { x: number; y: number },
      pointerOffset: { x: number; y: number },
      pixelPosition: Position,
    ) => {
      if (!positionStrategy?.calcDragPosition) return nextPosition;

      const adjusted = positionStrategy.calcDragPosition(nextPosition, {
        ...positionStrategyContext,
        originalPosition: { x: item.x, y: item.y },
        pixelPosition,
        client,
        delta,
        pointerOffset,
        phase,
      });

      return adjusted ?? nextPosition;
    },
    [item.x, item.y, positionStrategy, positionStrategyContext],
  );

  // Throttle ref for resize callback to prevent excessive updates
  const lastResizeCallbackRef = useRef<number>(0);
  const RESIZE_CALLBACK_THROTTLE = 24; // ~41fps - reduce CPU pressure during collision recalculation

  const position = useMemo((): Position => geometry.itemRect(item), [geometry, item]);

  const itemRef = useRef(item);
  itemRef.current = item;
  const positionRef = useRef(position);
  positionRef.current = position;
  const callbacksRef = useRef({
    onDrag,
    onDragCancel,
    onDragStop,
    onResize,
    onResizeCancel,
    onResizeStop,
  });
  callbacksRef.current = {
    onDrag,
    onDragCancel,
    onDragStop,
    onResize,
    onResizeCancel,
    onResizeStop,
  };
  // Tracks the last position passed to animate() so we can provide an explicit
  // `from` value next time — preventing the "React updates inline style before
  // useEffect fires" race condition that makes squeeze look abrupt.
  const lastAnimatedRef = useRef<Record<string, number> | null>(null);
  const dragReleaseTargetRef = useRef<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  // Where the pointer wants the dragged tile (scrolled-content px).
  const dragTargetRef = useRef<InteractionPreview | null>(null);
  // Visual follow state of the pointer-dragged tile: written straight to the element
  // style, so following the pointer needs no React render per move or per frame.
  const dragFollowRef = useRef<DragFollow>(createDragFollow());
  // Grab point inside the tile (`transform-origin`): lift and tilt pivot under the pointer.
  const dragOriginRef = useRef<string | undefined>(undefined);

  const effectiveDragPhysics = useMemo(() => {
    if (reduceMotion) {
      return { ...resolvedDragPhysics, enabled: false };
    }

    return resolvedDragPhysics;
  }, [reduceMotion, resolvedDragPhysics]);
  const dragFollowOptionsRef = useRef<DragFollowOptions>({
    smoothingMs: 0,
    physics: effectiveDragPhysics,
  });
  dragFollowOptionsRef.current = {
    smoothingMs: effectiveDragPhysics.enabled
      ? effectiveDragPhysics.smoothingMs * motionPolicy.durationScale
      : 0,
    physics: effectiveDragPhysics,
    lift: { scale: liftScale, durationMs: liftMs },
  };
  // Lift or tilt bend the drop glide: it then animates the same transform function list.
  const posedRelease = liftScale !== 1 || effectiveDragPhysics.enabled;

  const setNextDragPhysicsState = useCallback((next: DragPhysicsState) => {
    if (dragPhysicsStatesAreEqual(dragPhysicsStateRef.current, next)) return;
    dragPhysicsStateRef.current = next;
    setDragPhysicsState(next);
  }, []);

  useEffect(() => {
    if (localDragging) return;
    motion.cancel("drag");
    dragTargetRef.current = null;
    dragFollowRef.current = createDragFollow();
    if (!dragReleasePreview) {
      setNextDragPhysicsState(DRAG_PHYSICS_REST_STATE);
      setReleaseLift(1);
      // The follow may have left its skew origin on the element; React never set it.
      if (elementRef.current && !positionStrategyRef.current?.calcStyle) {
        elementRef.current.style.transformOrigin = "";
      }
    }
  }, [localDragging, dragReleasePreview, motion, setNextDragPhysicsState]);

  const writeDragFollow = useCallback(() => {
    const element = elementRef.current;
    const { visual, skew, lift } = dragFollowRef.current;
    // A position strategy with its own `calcStyle` owns the tile's style.
    if (!element || !visual || positionStrategyRef.current?.calcStyle) return;
    const next = dragFollowStyle(visual, skew, useCSSTransformsRef.current, lift, dragOriginRef.current);
    const style = element.style;
    style.transform = next.transform;
    style.left = `${next.left}px`;
    style.top = `${next.top}px`;
    style.width = `${next.width}px`;
    style.height = `${next.height}px`;
    style.transformOrigin = next.transformOrigin;
  }, []);

  // One step of the follow: 1:1 lands on the target at once; smoothing and the
  // velocity skew keep requesting frames until they settle.
  const advanceDragFollowRef = useRef<() => void>(() => {});
  advanceDragFollowRef.current = () => {
    const target = dragTargetRef.current;
    if (!target) return;
    const settled = stepDragFollow(
      dragFollowRef.current,
      target,
      performance.now(),
      dragFollowOptionsRef.current,
    );
    writeDragFollow();
    if (!settled) {
      motion.update({
        kind: "frame",
        channel: "drag",
        replace: false,
        run: () => advanceDragFollowRef.current(),
      });
    }
  };

  const followDragPointer = useCallback((preview: InteractionPreview) => {
    dragTargetRef.current = preview;
    interactionPreviewRef.current = preview;
    recordDragTarget(dragFollowRef.current, preview, performance.now());
    advanceDragFollowRef.current();
  }, []);

  // An adaptive swap can change the box between pointer samples. Re-anchor
  // the visual immediately without sending another move to the layout.
  useClientLayoutEffect(() => {
    const target = dragTargetRef.current;
    if (!localDragging || !target) return;
    const { width, height } = position;
    if (target.width === width && target.height === height) return;
    const { grabX, grabY } = dragStateRef.current;
    followDragPointer({
      width,
      height,
      left: target.left + (target.width - width) * grabX,
      top: target.top + (target.height - height) * grabY,
    });
  }, [localDragging, position, followDragPointer]);

  const startSettlingPhase = useCallback((mode: "drag" | "resize") => {
    if (settleMs <= 0) {
      motion.cancel("settle");
      setSettlingInteraction(null);
      return;
    }
    setSettlingInteraction(mode);
    motion.close({
      kind: "timer",
      channel: "settle",
      delayMs: settleMs,
      commit: () => setSettlingInteraction(null),
    });
  }, [motion, settleMs]);

  const stopElementAnimations = useCallback(() => {
    motion.stopAnimations();
  }, [motion]);

  // Animation effect — use useLayoutEffect so GSAP's fromTo override happens
  // BEFORE the browser paints.  This eliminates the 1-frame flash where React
  // writes the destination inline style and GSAP hasn't overridden yet.
  useClientLayoutEffect(() => {
    if (localDragging || localResizing || dragReleasePreview) {
      // During interactions:
      // - GSAP mode: preserve a valid "from" baseline so animations after the
      //   interaction start from the correct visual position instead of jumping.
      //   We track the current layout position (grid-snapped) not the cursor pos.
      // - Other engines: reset to null so the next animation uses the element's
      //   current DOM position (CSS/WAAPI handle that correctly on their own).
      if (effectiveAnimationEngine === "gsap") {
        lastAnimatedRef.current = useCSSTransforms
          ? { x: position.left, y: position.top, width: position.width, height: position.height }
          : {
              left: position.left,
              top: position.top,
              width: position.width,
              height: position.height,
            };
      } else {
        lastAnimatedRef.current = null;
      }
      return;
    }

    if (elementRef.current) {
      const animProps: Record<string, number> = {};

      if (useCSSTransforms) {
        animProps.x = position.left;
        animProps.y = position.top;
      } else {
        animProps.left = position.left;
        animProps.top = position.top;
      }
      animProps.width = position.width;
      animProps.height = position.height;

      const reflowMs = motionPolicy.duration("reflow", animationDuration);
      const animateReflow = animateLayoutChanges && reflowMs > 0;
      motion.update({
        kind: "animation",
        channel: "layout",
        target: animProps,
        animate: animateReflow,
        options: animateReflow
          ? {
              duration: reflowMs,
              easing: animationEasing,
              stiffness: animationStiffness,
              damping: animationDamping,
              // Pass the previous animated position so the adapter can tween FROM it,
              // regardless of what React already wrote to element.style as inline CSS.
              from: lastAnimatedRef.current ?? undefined,
            }
          : undefined,
      });

      // Record current state for the next animation call
      lastAnimatedRef.current = { ...animProps };
    }
  }, [
    position,
    localDragging,
    localResizing,
    dragReleasePreview,
    useCSSTransforms,
    animateLayoutChanges,
    animationDuration,
    animationEasing,
    animationStiffness,
    animationDamping,
    effectiveAnimationEngine,
    motion,
    motionPolicy,
  ]);

  const itemStyle = useMemo((): CSSProperties => {
    const isLocalDrag = localDragging;
    const isLocalResize = localResizing;
    // The dragged tile is always shown, by pointer or by keyboard (translucent with
    // `showDraggedItem`, where a clone marks the origin). Only the CSS pickup keyframe
    // used to keep it visible, so without it (animateLayoutChanges={false}, GSAP,
    // engine "none", reduced motion) the tile vanished while dragging.
    const draggingOpacity = showDraggedItem ? 0.55 : 1;
    // The released tile stays on top while it glides to its cell over its neighbors.
    const zIndex =
      localDragging || isDragging || dragPointerDown || dragReleasePreview
        ? 1000
        : localResizing || isResizing
          ? 1000
          : isPlaceholder
            ? 0
            : (item.z ?? 1);

    const baseStyle: CSSProperties = {
      ...style,
      position: "absolute",
      zIndex,
      // Drop feedback opacity comes from the --grid-engine-drop-* tokens in styles.css.
      opacity: !isPlaceholder && (isLocalDrag || isDragging) ? draggingOpacity : 1,
      border: "none",
    };
    const physicsActive = !dragPhysicsStatesAreEqual(dragPhysicsState, DRAG_PHYSICS_REST_STATE);
    const withPhysics = (baseTransform: string | undefined) =>
      appendDragPhysicsTransform(baseTransform, dragPhysicsState);

    if (isLocalDrag) {
      // The pointer moves this tile through `writeDragFollow`, not through renders. A
      // render during the drag (layout change, prop change) draws the latest follow
      // state, so it never pulls the tile back.
      const follow = dragFollowRef.current;
      const preview = follow.visual ??
        interactionPreview ?? {
          left: position.left,
          top: position.top,
          width: position.width,
          height: position.height,
        };
      const followStyle = dragFollowStyle(
        preview,
        follow.skew,
        useCSSTransforms,
        follow.lift,
        dragOriginRef.current,
      );

      baseStyle.position = "absolute";
      baseStyle.transform = followStyle.transform;
      baseStyle.left = followStyle.left;
      baseStyle.top = followStyle.top;
      baseStyle.width = followStyle.width;
      baseStyle.height = followStyle.height;
      baseStyle.pointerEvents = "none";
      if (followStyle.transformOrigin) {
        baseStyle.transformOrigin = followStyle.transformOrigin;
      }
    } else if (dragReleasePreview) {
      baseStyle.position = "absolute";
      const base = useCSSTransforms
        ? `translate(${dragReleasePreview.left}px, ${dragReleasePreview.top}px)`
        : "none";
      // A posed release keeps one function list from the lifted start to the rest pose,
      // so the browser interpolates each function (scale and skew settle with the glide).
      baseStyle.transform = posedRelease
        ? `${base === "none" ? "" : `${base} `}scale(${releaseLift.toFixed(4)}) skewX(${dragPhysicsState.skewXDeg.toFixed(3)}deg) skewY(${dragPhysicsState.skewYDeg.toFixed(3)}deg)`
        : withPhysics(base);
      if (useCSSTransforms) {
        baseStyle.left = 0;
        baseStyle.top = 0;
      } else {
        baseStyle.left = dragReleasePreview.left;
        baseStyle.top = dragReleasePreview.top;
      }
      baseStyle.width = dragReleasePreview.width;
      baseStyle.height = dragReleasePreview.height;
      baseStyle.pointerEvents = "none";
      if (posedRelease) {
        baseStyle.transformOrigin = dragOriginRef.current ?? "50% 12%";
      } else if (physicsActive) {
        baseStyle.transformOrigin = "50% 12%";
      }
    } else if (isLocalResize) {
      const preview = interactionPreview ?? {
        left: position.left,
        top: position.top,
        width: position.width,
        height: position.height,
      };

      // In GSAP mode, keep the same transform-based coordinate system
      // so there's no visual pop when the resize ends and GSAP takes over.
      if (effectiveAnimationEngine === "gsap" && useCSSTransforms) {
        baseStyle.transform = `translate(${preview.left}px, ${preview.top}px)`;
        baseStyle.left = 0;
        baseStyle.top = 0;
      } else {
        baseStyle.transform = "none";
        baseStyle.left = preview.left;
        baseStyle.top = preview.top;
      }
      baseStyle.width = preview.width;
      baseStyle.height = preview.height;
    } else {
      // Normal (idle) state — position from layout.
      // In GSAP mode, keep the element at its last known animated position so the
      // adapter can tween from there to the new layout position without a 1-frame
      // flash where React writes the destination before GSAP starts the tween.
      const last = effectiveAnimationEngine === "gsap" ? lastAnimatedRef.current : null;

      if (last) {
        baseStyle.width = last.width ?? position.width;
        baseStyle.height = last.height ?? position.height;
        if (useCSSTransforms) {
          baseStyle.transform = `translate(${last.x ?? last.left ?? position.left}px, ${last.y ?? last.top ?? position.top}px)`;
        } else {
          baseStyle.left = last.left ?? position.left;
          baseStyle.top = last.top ?? position.top;
        }
      } else {
        baseStyle.width = position.width;
        baseStyle.height = position.height;
        if (useCSSTransforms) {
          baseStyle.transform = `translate(${position.left}px, ${position.top}px)`;
        } else {
          baseStyle.transform = "none";
          baseStyle.left = position.left;
          baseStyle.top = position.top;
        }
      }
    }

    // Transition handling — GSAP mode suppresses all CSS transitions so the adapter
    // owns movement exclusively, preventing CSS-vs-GSAP fighting.
    // Exception: during resize, allow smooth width/height transitions.
    if (reduceMotion) {
      baseStyle.transition = motionTransitions.reduced;
    } else if (effectiveAnimationEngine === "gsap") {
      baseStyle.transition = isLocalResize ? motionTransitions.resizeGsap : "none";
    } else if (localDragging || localResizing) {
      baseStyle.transition = localDragging ? "none" : motionTransitions.resize;
    } else if (dragReleasePreview && dragReleaseTransitionEnabled) {
      // With CSS transforms the release position lives in `transform`.
      baseStyle.transition = releaseTransition;
    } else if (settlingInteraction) {
      baseStyle.transition = motionTransitions.settle;
    }

    if (positionStrategy?.calcStyle) {
      return {
        ...baseStyle,
        ...positionStrategy.calcStyle(position, positionStrategyContext),
      };
    }

    return baseStyle;
  }, [
    style,
    isDragging,
    isResizing,
    localDragging,
    dragPointerDown,
    localResizing,
    isPlaceholder,
    item.z,
    effectiveAnimationEngine,
    position,
    useCSSTransforms,
    showDraggedItem,
    interactionPreview,
    dragReleasePreview,
    dragReleaseTransitionEnabled,
    dragPhysicsState,
    releaseLift,
    posedRelease,
    releaseTransition,
    settlingInteraction,
    positionStrategy,
    positionStrategyContext,
    reduceMotion,
    motionTransitions,
  ]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!keyboardInteractionsEnabled) return;
      if (isPlaceholder || item.static) return;
      // Child controls own their keyboard semantics. GridItem only handles keys
      // when the gridcell itself has focus, preventing Enter/arrows from leaking
      // out of editor inputs, buttons, and links.
      if (e.currentTarget !== e.target) return;

      const action = resolveGridItemKeyboardAction({
        canResize: isResizable && !item.static,
        key: e.key,
        mode: keyboardActive,
      });

      if (action.kind === "none" || (action.kind === "start-drag" && !isDraggable)) return;
      if (e.repeat && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        return;
      }

      // `.grid-engine-item { touch-action: none }` owns scroll suppression.
      // React delegates touch events through passive listeners, so cancelling a
      // synthetic touchstart emits a browser warning and has no effect.
      if (!("touches" in e)) e.preventDefault();
      e.stopPropagation();

      switch (action.kind) {
        case "start-drag":
          motion.cancel("keyboard-stop");
          keyboardStartRef.current = {
            h: item.h,
            mode: "drag",
            w: item.w,
            x: item.x,
            y: item.y,
          };
          setKeyboardActive("drag");
          onDragStart?.(item.i, e as unknown as MouseEvent);
          break;
        case "start-resize":
          motion.cancel("keyboard-stop");
          keyboardStartRef.current = {
            h: item.h,
            mode: "resize",
            w: item.w,
            x: item.x,
            y: item.y,
          };
          setKeyboardActive("resize");
          onResizeStart?.(item.i, e as unknown as MouseEvent);
          break;
        case "finish":
          motion.cancel("keyboard-stop");
          keyboardStartRef.current = null;
          setKeyboardActive(null);
          if (action.mode === "drag") onDragStop?.(item.i, e.nativeEvent);
          if (action.mode === "resize") onResizeStop?.(item.i, e.nativeEvent);
          break;
        case "cancel": {
          const start = keyboardStartRef.current;
          if (start?.mode === "drag") {
            if (onDragCancel) {
              onDragCancel(item.i, e.nativeEvent);
            } else {
              onDrag?.(item.i, start.x, start.y, e.nativeEvent);
            }
          }
          if (start?.mode === "resize") {
            if (onResizeCancel) {
              onResizeCancel(item.i, e.nativeEvent);
            } else {
              onResize?.(item.i, start.w, start.h, start.x, start.y, e.nativeEvent);
            }
          }
          keyboardStartRef.current = null;
          setKeyboardActive(null);
          break;
        }
        case "navigate":
          onNavigate?.(item.i, action.dx, action.dy);
          break;
        case "nudge":
          if (action.mode === "drag") {
            const { dx, dy } = action;
            const newX = Math.round(Math.max(0, Math.min(item.x + dx, cols - item.w)));
            const newY = Math.round(Math.max(0, item.y + dy));
            if (newX !== item.x || newY !== item.y) {
              const resolvedPosition = resolveDragPosition(
                { x: newX, y: newY },
                "keyboard",
                { x: 0, y: 0 },
                { x: dx, y: dy },
                { x: 0, y: 0 },
                positionRef.current,
              );
              onDrag?.(item.i, resolvedPosition.x, resolvedPosition.y, e.nativeEvent);
            }
          } else if (action.mode === "resize") {
            const { dx, dy } = action;
            const newW = Math.round(
              Math.max(item.minW ?? 1, Math.min(item.w + dx, item.maxW ?? cols, cols - item.x)),
            );
            const newH = Math.round(
              Math.max(
                item.minH ?? 1,
                Math.min(item.h + dy, item.maxH ?? Number.POSITIVE_INFINITY),
              ),
            );
            if (newW !== item.w || newH !== item.h) {
              onResize?.(item.i, newW, newH, item.x, item.y, e.nativeEvent);
            }
          }
          break;
      }
    },
    [
      keyboardActive,
      isPlaceholder,
      item,
      cols,
      isDraggable,
      isResizable,
      keyboardInteractionsEnabled,
      onNavigate,
      onDragStart,
      onDragStop,
      onDragCancel,
      onResizeStart,
      onResizeStop,
      onResizeCancel,
      onDrag,
      onResize,
      motion,
      resolveDragPosition,
    ],
  );

  const handleDragStart = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0 || !isDraggable || itemRef.current.static) return;

      const target = e.target as HTMLElement;
      const itemElement =
        elementRef.current ?? (target.closest(".grid-engine-item") as HTMLElement | null) ?? null;
      const isTargetOutsideItemDom = Boolean(itemElement && !itemElement.contains(target));
      if (isTargetOutsideItemDom) {
        const isExternalHandle = Boolean(draggableHandle && target.closest(draggableHandle));
        if (!isExternalHandle) {
          return;
        }
      }
      const closestWithinItem = (selector: string) => {
        const match = target.closest(selector);

        if (!match) {
          return null;
        }

        if (!itemElement || isTargetOutsideItemDom) {
          return match;
        }

        return itemElement.contains(match) ? match : null;
      };
      const matchedHandle = draggableHandle ? closestWithinItem(draggableHandle) : null;
      if (
        closestWithinItem(".grid-engine-resize-handle") ||
        closestWithinItem(".grid-engine-control-btn")
      ) {
        return;
      }
      // The consumer's content root is the tile itself (a clickable card with
      // role="button"/"link"), not a nested control. Native and editable
      // controls keep their own pointer semantics even at the root.
      let startsOnContentRootCard = false;
      if (!matchedHandle) {
        const control = closestWithinItem(INTERACTIVE_CONTROL_SELECTOR);
        startsOnContentRootCard =
          control !== null &&
          control.parentElement === itemElement &&
          !control.matches(NATIVE_OR_EDITABLE_CONTROL_SELECTOR);
        if (control && !startsOnContentRootCard) return;
      }

      if (draggableHandle && !matchedHandle) {
        return;
      }

      if (draggableCancel && !matchedHandle) {
        if (closestWithinItem(draggableCancel)) return;
      }

      // Resize handles also use `touch-action: none`; only mouse starts need
      // preventDefault to suppress native selection/drag behavior.
      if (!("touches" in e)) e.preventDefault();
      e.stopPropagation();

      motion.cancel();
      dragTargetRef.current = null;
      dragFollowRef.current = createDragFollow();
      dragReleaseTargetRef.current = null;
      resetDrag();
      setDragReleaseTransitionEnabled(false);
      setDragReleasePreview(null);
      setSettlingInteraction(null);
      setNextDragPhysicsState(DRAG_PHYSICS_REST_STATE);
      setReleaseLift(1);

      const clientX = e.clientX;
      const clientY = e.clientY;
      const currentRect = elementRef.current?.getBoundingClientRect();

      const gridContainer = elementRef.current?.closest(".grid-engine") as HTMLElement | null;
      const gridRect = gridContainer?.getBoundingClientRect();
      const scale = safeTransformScaleRef.current;
      const geometry = geometryRef.current;

      // Item and pointer in visible-container px (no scroll), so the offset between them
      // stays valid when the move handler adds the live scroll.
      const itemOrigin =
        currentRect && gridRect
          ? geometry.clientToLocal({ x: currentRect.left, y: currentRect.top }, gridRect, scale)
          : { x: positionRef.current.left, y: positionRef.current.top };
      const itemLeft = itemOrigin.x;
      const itemTop = itemOrigin.y;
      const itemWidth =
        currentRect && currentRect.width > 0
          ? currentRect.width / scale
          : positionRef.current.width;
      const itemHeight =
        currentRect && currentRect.height > 0
          ? currentRect.height / scale
          : positionRef.current.height;

      // Calculate pointer offset within the element for natural drag feel
      const pointer = gridRect
        ? geometry.clientToLocal({ x: clientX, y: clientY }, gridRect, scale)
        : { x: clientX, y: clientY };
      const localClientX = pointer.x;
      const localClientY = pointer.y;

      const pointerOffsetX = Math.max(0, Math.min(localClientX - itemLeft, itemWidth));
      const pointerOffsetY = Math.max(0, Math.min(localClientY - itemTop, itemHeight));
      const grabX = itemWidth > 0 ? pointerOffsetX / itemWidth : 0;
      const grabY = itemHeight > 0 ? pointerOffsetY / itemHeight : 0;
      dragOriginRef.current = `${grabX * 100}% ${grabY * 100}%`;

      dragStateRef.current = {
        startX: clientX,
        startY: clientY,
        itemX: itemRef.current.x,
        itemY: itemRef.current.y,
        pixelLeft: positionRef.current.left, // This remains grid absolute
        pixelTop: positionRef.current.top,
        pixelWidth: itemWidth,
        pixelHeight: itemHeight,
        grabX,
        grabY,
        gridClientLeft: gridRect?.left ?? 0,
        gridClientTop: gridRect?.top ?? 0,
        hasGridRect: Boolean(gridRect),
      };

      // The preview lives in scrolled-content px, like the move handler's.
      const initialPreviewX =
        localClientX + (gridContainer?.scrollLeft ?? 0) - pointerOffsetX + effectiveDraggedItemOffset.x;
      const initialPreviewY =
        localClientY + (gridContainer?.scrollTop ?? 0) - pointerOffsetY + effectiveDraggedItemOffset.y;

      setInteractionPreview({
        left: initialPreviewX,
        top: initialPreviewY,
        width: itemWidth,
        height: itemHeight,
      });

      // Stop animations after measuring so the visual reference is not lost
      stopElementAnimations();

      // Capturing on the tile would retarget a plain click away from a card root;
      // window listeners still track the pointer without capture.
      const captureTarget = startsOnContentRootCard
        ? null
        : (itemElement ?? (e.currentTarget as HTMLElement | null));
      beginDrag(e.pointerId, captureTarget);
    },
    [
      beginDrag,
      isDraggable,
      draggableCancel,
      draggableHandle,
      effectiveDraggedItemOffset,
      motion,
      resetDrag,
      setInteractionPreview,
      setNextDragPhysicsState,
      stopElementAnimations,
    ],
  );

  const handleDragMove = useCallback(
    (e: PointerEvent) => {
      if (!(localDragging || dragPointerDown)) return;

      const clientX = e.clientX;
      const clientY = e.clientY;
      // Pointer first, and edge scroll only once the drag is active: the move that
      // activates the drag must carry its event (a scroll-driven activation had none, so
      // onDragStart never ran), and a press that has not become a drag must not scroll.
      if (applyDragPointerRef.current(clientX, clientY, e)) {
        tickEdgeAutoScroll({ x: clientX, y: clientY });
      }
    },
    [dragPointerDown, localDragging, tickEdgeAutoScroll],
  );

  const applyDragPointer = useCallback(
    (clientX: number, clientY: number, e?: PointerEvent): boolean => {
      if (!(localDragging || dragPointerDown)) return false;

      const {
        startX,
        startY,
        itemX: _itemX,
        itemY: _itemY,
        pixelLeft: _pixelLeft,
        pixelTop: _pixelTop,
        grabX,
        grabY,
        gridClientLeft,
        gridClientTop,
        hasGridRect,
      } = dragStateRef.current;

      const deltaX = (clientX - startX) / safeTransformScale;
      const deltaY = (clientY - startY) / safeTransformScale;

      const pointerTransition = moveDrag({
        deltaX,
        deltaY,
        minDistance: effectiveDragMinDistance,
      });
      if (pointerTransition.phase === "pending" || pointerTransition.phase === "idle") {
        return false;
      }

      const justActivated = pointerTransition.started;
      if (justActivated && e) {
        onDragStart?.(itemRef.current.i, e as unknown as MouseEvent | TouchEvent);
      }

      const geometry = geometryRef.current;
      const origin = elementRef.current?.closest(".grid-engine") as HTMLElement | null;
      const local = hasGridRect
        ? geometry.clientToLocal(
            { x: clientX, y: clientY },
            { left: gridClientLeft, top: gridClientTop },
            safeTransformScale,
            { left: origin?.scrollLeft ?? 0, top: origin?.scrollTop ?? 0 },
          )
        : { x: clientX, y: clientY };

      const pointerOffsetX = grabX * positionRef.current.width;
      const pointerOffsetY = grabY * positionRef.current.height;
      const gridLeft = local.x - pointerOffsetX;
      const gridTop = local.y - pointerOffsetY;

      const currentItem = itemRef.current;
      const currentItemWidth = currentItem.w;
      const currentItemHeight = currentItem.h;

      let { x: newX, y: newY } = geometry.cellAt({ x: gridLeft, y: gridTop }, currentItemWidth);

      const rawPosition = { x: newX, y: newY };

      ({ x: newX, y: newY } = resolveGridItemDragSnapPosition({
        colWidth: geometry.colWidth,
        item: currentItem,
        layout: getLayout?.(),
        margin: geometry.margin,
        position: { x: newX, y: newY },
        rowHeight: geometry.rowHeight,
        snap: snapConfig,
      }));

      const resolvedPosition = resolveDragPosition(
        { x: newX, y: newY },
        "move",
        { x: clientX, y: clientY },
        { x: deltaX, y: deltaY },
        { x: pointerOffsetX, y: pointerOffsetY },
        positionRef.current,
      );

      newX = resolvedPosition.x;
      newY = resolvedPosition.y;

      const { x: boundedX, y: boundedY } = resolveGridItemDragBounds({
        cols: geometry.cols,
        itemWidth: currentItemWidth,
        position: { x: newX, y: newY },
      });

      const rawPixelPosition = geometry.itemRect({
        ...rawPosition,
        w: currentItemWidth,
        h: currentItemHeight,
      });
      const resolvedPixelPosition = geometry.itemRect({
        x: boundedX,
        y: boundedY,
        w: currentItemWidth,
        h: currentItemHeight,
      });
      followDragPointer(
        resolveGridItemDragPreview({
          draggedItemOffset: effectiveDraggedItemOffset,
          gridLeft,
          gridTop,
          rawPixelPosition,
          resolvedPixelPosition,
        }),
      );

      if (e?.type === "pointerup" || boundedX !== currentItem.x || boundedY !== currentItem.y) {
        callbacksRef.current.onDrag?.(currentItem.i, boundedX, boundedY, e);
      }
      return true;
    },
    [
      localDragging,
      dragPointerDown,
      safeTransformScale,
      effectiveDragMinDistance,
      effectiveDraggedItemOffset,
      snapConfig,
      getLayout,
      moveDrag,
      onDragStart,
      followDragPointer,
      resolveDragPosition,
    ],
  );
  applyDragPointerRef.current = applyDragPointer;

  const handleDragCancel = useCallback((event?: Event | null) => {
    stopEdgeAutoScroll();
    resetDrag();
    motion.cancel("drag");
    setInteractionPreview(null);
    setNextDragPhysicsState(DRAG_PHYSICS_REST_STATE);
    setReleaseLift(1);
    callbacksRef.current.onDragCancel?.(itemRef.current.i, event ?? null);
  }, [motion, resetDrag, setInteractionPreview, setNextDragPhysicsState, stopEdgeAutoScroll]);

  const handleDragEnd = useCallback((event?: Event | null) => {
    if (yieldsToTransfer(elementRef.current, itemRef.current.i)) {
      handleDragCancel(event);
      return;
    }
    stopEdgeAutoScroll();
    const completion = endDrag();
    if (completion === "ignore") return;

    const wasActivated = completion === "finish";
    motion.cancel("drag");

    if (!wasActivated || releaseMs <= 0) {
      // Reduced motion: no release travel and no settle; the tile jumps to its cell.
      motion.cancel("release");
      dragReleaseTargetRef.current = null;
      setDragReleaseTransitionEnabled(false);
      setDragReleasePreview(null);
      setInteractionPreview(null);
      setNextDragPhysicsState(DRAG_PHYSICS_REST_STATE);
      setReleaseLift(1);
      if (wasActivated) callbacksRef.current.onDragStop?.(itemRef.current.i, event ?? null);
      return;
    }

    // The glide starts where the tile is drawn, with its current lean and lift; the
    // release frame straightens and lowers it over the release transition.
    setNextDragPhysicsState(dragFollowRef.current.skew);
    setReleaseLift(dragFollowRef.current.lift);
    const releaseStartViewport = dragFollowRef.current.visual ??
      interactionPreviewRef.current ?? {
        left: positionRef.current.left,
        top: positionRef.current.top,
        width: positionRef.current.width,
        height: positionRef.current.height,
      };

    // The preview is already in absolute grid coordinates
    const releaseStart = {
      left: releaseStartViewport.left,
      top: releaseStartViewport.top,
      width: releaseStartViewport.width,
      height: releaseStartViewport.height,
    };
    const releaseTarget = {
      left: positionRef.current.left,
      top: positionRef.current.top,
      width: positionRef.current.width,
      height: positionRef.current.height,
    };

    setDragReleaseTransitionEnabled(false);
    setDragReleasePreview(releaseStart);
    dragReleaseTargetRef.current = null;
    motion.cancel("release");
    callbacksRef.current.onDragStop?.(itemRef.current.i, event ?? null);

    if (effectiveAnimationEngine === "gsap") {
      const el = elementRef.current;

      // GSAP owns the transform from here: the glide starts upright and unscaled.
      setNextDragPhysicsState(DRAG_PHYSICS_REST_STATE);
      setReleaseLift(1);

      const animProps: Record<string, number> = useCSSTransforms
        ? {
            x: releaseTarget.left,
            y: releaseTarget.top,
            width: releaseTarget.width,
            height: releaseTarget.height,
          }
        : {
            left: releaseTarget.left,
            top: releaseTarget.top,
            width: releaseTarget.width,
            height: releaseTarget.height,
          };
      const fromProps: Record<string, number> = useCSSTransforms
        ? {
            x: releaseStart.left,
            y: releaseStart.top,
            width: releaseStart.width,
            height: releaseStart.height,
          }
        : {
            left: releaseStart.left,
            top: releaseStart.top,
            width: releaseStart.width,
            height: releaseStart.height,
          };

      lastAnimatedRef.current = { ...animProps };

      motion.update({
        kind: "frame",
        channel: "release",
        run: () => {
          if (el) {
            motion.update({
              kind: "animation",
              channel: "release",
              target: animProps,
              animate: true,
              options: {
                duration: releaseMs,
                easing: releaseSpring ? "spring" : "power3.out",
                from: fromProps,
              },
            });
          }

          motion.close({
            kind: "timer",
            channel: "release",
            delayMs: releaseMs + 24,
            commit: () => {
              setDragReleasePreview(null);
              dragReleaseTargetRef.current = null;
              setInteractionPreview(null);
              startSettlingPhase("drag");
            },
          });
        },
      });

      return;
    }

    motion.update({
      kind: "frame",
      channel: "release",
      run: () => {
        dragReleaseTargetRef.current = releaseTarget;
        setNextDragPhysicsState(DRAG_PHYSICS_REST_STATE);
        setReleaseLift(1);
        setDragReleaseTransitionEnabled(true);
        setDragReleasePreview(releaseTarget);

        motion.close({
          kind: "timer",
          channel: "release",
          delayMs: releaseMs + 24,
          commit: () => {
            setDragReleaseTransitionEnabled(false);
            setDragReleasePreview(null);
            dragReleaseTargetRef.current = null;
            setInteractionPreview(null);
            setNextDragPhysicsState(DRAG_PHYSICS_REST_STATE);
            startSettlingPhase("drag");
          },
        });
      },
    });
  }, [
    endDrag,
    effectiveAnimationEngine,
    handleDragCancel,
    motion,
    releaseMs,
    releaseSpring,
    setInteractionPreview,
    setNextDragPhysicsState,
    startSettlingPhase,
    stopEdgeAutoScroll,
    useCSSTransforms,
  ]);

  const handleResizeStart = useCallback(
    (e: React.PointerEvent, handle: ResizeHandleAxis) => {
      if (e.button !== 0 || !isResizable || itemRef.current.static) return;

      // Resize handles own scroll suppression through `touch-action: none`.
      // React delegates touchstart passively in the browser, so only mouse
      // starts may cancel the native event.
      if (!("touches" in e)) e.preventDefault();
      e.stopPropagation();

      motion.cancel();
      setSettlingInteraction(null);
      resetDrag();

      // Stop active/persistent animations to avoid resize drift
      stopElementAnimations();

      const clientX = e.clientX;
      const clientY = e.clientY;
      const currentRect = elementRef.current?.getBoundingClientRect();
      const gridContainer = elementRef.current?.closest(".grid-engine") as HTMLElement | null;
      const containerRect = gridContainer?.getBoundingClientRect();
      const scale = safeTransformScaleRef.current;

      const pixelWidth =
        currentRect && currentRect.width > 0
          ? currentRect.width / scale
          : positionRef.current.width;
      const pixelHeight =
        currentRect && currentRect.height > 0
          ? currentRect.height / scale
          : positionRef.current.height;
      // Content px: the resize preview and the n/w cell lookup are in scrolled-content space.
      const pixelOrigin =
        containerRect && currentRect && gridContainer
          ? geometryRef.current.clientToLocal(
              { x: currentRect.left, y: currentRect.top },
              containerRect,
              scale,
              { left: gridContainer.scrollLeft, top: gridContainer.scrollTop },
            )
          : { x: positionRef.current.left, y: positionRef.current.top };
      const pixelLeft = pixelOrigin.x;
      const pixelTop = pixelOrigin.y;

      resizeStateRef.current = {
        startX: clientX,
        startY: clientY,
        itemW: itemRef.current.w,
        itemH: itemRef.current.h,
        itemX: itemRef.current.x,
        itemY: itemRef.current.y,
        pixelWidth,
        pixelHeight,
        pixelLeft,
        pixelTop,
        handle,
      };

      setActiveResizeHandle(handle);
      const initialPreview = {
        left: pixelLeft,
        top: pixelTop,
        width: pixelWidth,
        height: pixelHeight,
      };
      setInteractionPreview(initialPreview);
      beginResize(e.pointerId, (e.currentTarget as HTMLElement | null) ?? elementRef.current);
    },
    [beginResize, isResizable, motion, resetDrag, setInteractionPreview, stopElementAnimations],
  );

  const handleResizeMove = useCallback(
    (e: PointerEvent) => {
      const currentSafeTransformScale = safeTransformScaleRef.current;

      const clientX = e.clientX;
      const clientY = e.clientY;
      tickEdgeAutoScroll({ x: clientX, y: clientY });

      const currentItem = itemRef.current;
      const geometry = geometryRef.current;
      const resizePlan = resolveGridItemResizePlan({
        clientX,
        clientY,
        cols: geometry.cols,
        containerPadding: geometry.containerPadding,
        containerWidth: geometry.width,
        item: currentItem,
        margin: geometry.margin,
        minHeight: resizeMinHeight,
        minWidth: resizeMinWidth,
        rowHeight: geometry.rowHeight,
        start: resizeStateRef.current,
        transformScale: currentSafeTransformScale,
      });

      const pointerTransition = moveResize({
        deltaX: resizePlan.deltaX,
        deltaY: resizePlan.deltaY,
        minDistance: effectiveResizeMinDistance,
      });
      if (pointerTransition.phase === "pending" || pointerTransition.phase === "idle") {
        return;
      }

      if (pointerTransition.started) {
        onResizeStart?.(itemRef.current.i, e as unknown as MouseEvent | TouchEvent);
      }

      setInteractionPreview(resizeSnapsToCells ? null : resizePlan.preview);

      // Throttle resize callback to prevent excessive state updates
      const now = Date.now();
      const shouldCallResize = now - lastResizeCallbackRef.current > RESIZE_CALLBACK_THROTTLE;

      if (
        resizePlan.w !== currentItem.w ||
        resizePlan.h !== currentItem.h ||
        resizePlan.x !== currentItem.x ||
        resizePlan.y !== currentItem.y
      ) {
        // Always update preview, but throttle the callback to the hook
        if (shouldCallResize) {
          callbacksRef.current.onResize?.(
            currentItem.i,
            resizePlan.w,
            resizePlan.h,
            resizePlan.x,
            resizePlan.y,
            e,
          );
          lastResizeCallbackRef.current = now;
        }
      }
    },
    [
      effectiveResizeMinDistance,
      moveResize,
      onResizeStart,
      resizeSnapsToCells,
      setInteractionPreview,
      tickEdgeAutoScroll,
    ],
  );

  const handleResizeCancel = useCallback((event?: Event | null) => {
    stopEdgeAutoScroll();
    resetResize();
    setActiveResizeHandle(null);
    setInteractionPreview(null);
    callbacksRef.current.onResizeCancel?.(itemRef.current.i, event ?? null);
  }, [resetResize, setInteractionPreview, stopEdgeAutoScroll]);

  const handleResizeEnd = useCallback((event?: Event | null) => {
    stopEdgeAutoScroll();
    const completion = endResize();
    if (completion === "ignore") return;

    const wasActivated = completion === "finish";
    setActiveResizeHandle(null);

    setInteractionPreview(null);

    if (!wasActivated) {
      return;
    }

    startSettlingPhase("resize");
    callbacksRef.current.onResizeStop?.(itemRef.current.i, event ?? null);
  }, [endResize, setInteractionPreview, startSettlingPhase, stopEdgeAutoScroll]);

  // The pointer session calls these through refs; copy them during render.
  handleDragMoveRef.current = handleDragMove;
  handleDragEndRef.current = handleDragEnd;
  handleDragCancelRef.current = handleDragCancel;
  handleResizeMoveRef.current = handleResizeMove;
  handleResizeEndRef.current = handleResizeEnd;
  handleResizeCancelRef.current = handleResizeCancel;

  const resizeHandlesNode =
    !isResizable || item.static || localDragging
      ? null
      : effectiveResizeHandleConfig && effectiveResizeHandleConfig.length > 0
        ? effectiveResizeHandleConfig.map((handleConfig) => {
            const handleAxis = handleConfig.id as ResizeHandleAxis;
            return (
              <button
                aria-label={
                  getResizeHandleAriaLabel?.(handleAxis) ?? `Resize handle ${handleAxis}`
                }
                className={`grid-engine-resize-handle grid-engine-resize-handle-${handleAxis}${activeResizeHandle === handleAxis ? " active" : ""} ${handleConfig.className || ""}`}
                key={handleConfig.id}
                onPointerDown={(e) => handleResizeStart(e, handleAxis)}
                style={handleConfig.style}
                tabIndex={-1}
                type="button"
              >
                {handleConfig.children}
              </button>
            );
          })
        : (effectiveResizeHandles as ResizeHandleAxis[]).map((handle) => (
            <button
              aria-label={getResizeHandleAriaLabel?.(handle) ?? `Resize handle ${handle}`}
              className={`grid-engine-resize-handle grid-engine-resize-handle-${handle}${activeResizeHandle === handle ? " active" : ""}`}
              key={handle}
              onPointerDown={(e) => handleResizeStart(e, handle)}
              tabIndex={-1}
              type="button"
            />
          ));

  const handleToggleLock = useCallback(
    (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      onToggleLock?.(item.i);
    },
    [item.i, onToggleLock],
  );

  const handleDelete = useCallback(
    (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      onDelete?.(item.i);
    },
    [item.i, onDelete],
  );

  const controlsNode = (() => {
    if (!effectiveShowControls || isPlaceholder) return null;

    const containerStyle: CSSProperties = {
      gap: effectiveControlsConfig?.gap ?? 4,
      flexDirection: effectiveControlsConfig?.direction ?? "row",
    };

    const lockConfig = effectiveControlsConfig?.lock;
    const deleteConfig = effectiveControlsConfig?.delete;

    const lockControlNode =
      lockConfig?.enabled === false ||
      (!onToggleLock && !lockConfig) ? null : lockConfig?.render ? (
        lockConfig.render({ isLocked: !!item.static })
      ) : (
        <button
          className={`grid-engine-control-btn grid-engine-control-lock ${item.static ? "active" : ""} ${lockConfig?.className || ""}`}
          onClick={handleToggleLock}
          style={lockConfig?.style}
          title={lockConfig?.title || (item.static ? "Unlock item" : "Lock item")}
          type="button"
        >
          {lockConfig?.children ||
            (item.static ? (
              <svg
                aria-hidden="true"
                fill="none"
                height="14"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                viewBox="0 0 24 24"
                width="14"
              >
                <rect height="11" rx="2" ry="2" width="18" x="3" y="11" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
            ) : (
              <svg
                aria-hidden="true"
                fill="none"
                height="14"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                viewBox="0 0 24 24"
                width="14"
              >
                <rect height="11" rx="2" ry="2" width="18" x="3" y="11" />
                <path d="M7 11V7a5 5 0 0 1 9.9-1" />
              </svg>
            ))}
        </button>
      );

    const deleteControlNode =
      deleteConfig?.enabled === false ||
      (!onDelete && !deleteConfig) ? null : deleteConfig?.render ? (
        deleteConfig.render({ isLocked: false })
      ) : (
        <button
          className={`grid-engine-control-btn grid-engine-control-delete ${deleteConfig?.className || ""}`}
          onClick={handleDelete}
          style={deleteConfig?.style}
          title={deleteConfig?.title || "Delete item"}
          type="button"
        >
          {deleteConfig?.children || (
            <svg
              aria-hidden="true"
              fill="none"
              height="14"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              viewBox="0 0 24 24"
              width="14"
            >
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
              <line x1="10" x2="10" y1="11" y2="17" />
              <line x1="14" x2="14" y1="11" y2="17" />
            </svg>
          )}
        </button>
      );

    return (
      <div
        className={`grid-engine-controls grid-engine-controls-${controlsPosition}`}
        style={containerStyle}
      >
        {lockControlNode}
        {deleteControlNode}
      </div>
    );
  })();

  // Keep a stable fallback for generic the-grid-engine consumers. Product
  // surfaces pass a catalog-backed formatter through GridEngineProps.
  const actions = [isDraggable && "Enter to drag", isResizable && "R to resize"].filter(Boolean);
  const hint = keyboardActive
    ? "Mode: " + keyboardActive + ". Use arrows to " + (keyboardActive === "drag" ? "move." : "resize.")
    : actions.length ? "Press " + actions.join(", ") + "." : "";
  const defaultAriaLabel = `Item ${item.i}, Position ${item.x + 1}, ${item.y + 1}. Size ${item.w}x${item.h}.` +
    (keyboardInteractionsEnabled && !item.static && hint ? " " + hint : "");
  const ariaLabel = getItemAriaLabel?.(item, keyboardActive) ?? defaultAriaLabel;

  return (
    <div
      ref={(node) => {
        elementRef.current = node;
        if (typeof ref === "function") {
          ref(node);
        } else if (ref) {
          (ref as React.MutableRefObject<HTMLDivElement | null>).current = node;
        }
      }}
      style={itemStyle}
      aria-grabbed={localDragging || isDragging || keyboardActive === "drag"}
      aria-label={ariaLabel}
      aria-roledescription={keyboardInteractionsEnabled ? itemAriaRoleDescription : undefined}
      className={`grid-engine-item ${className} ${animateLayoutChanges ? "grid-engine-animate-layout" : "grid-engine-no-animate-layout"} ${localDragging || isDragging ? "grid-engine-dragging" : ""} ${localResizing || isResizing ? "grid-engine-resizing" : ""} ${settlingInteraction ? "grid-engine-settling" : ""} ${settlingInteraction === "drag" ? "grid-engine-settling-drag" : ""} ${settlingInteraction === "resize" ? "grid-engine-settling-resize" : ""} ${item.static ? "grid-engine-static" : ""} ${keyboardActive ? "grid-engine-keyboard-active" : ""} ${effectiveAnimationEngine === "gsap" ? "grid-engine-item-gsap" : ""} ${effectiveDragPhysics.enabled ? "grid-engine-drag-physics" : ""}`}
      data-animation-engine={effectiveAnimationEngine}
      data-drag-physics={effectiveDragPhysics.enabled ? "enabled" : "disabled"}
      data-grid-id={item.i}
      data-scrollable={draggableHandle || !isDraggable || item.static ? "" : undefined}
      data-keyboard-mode={keyboardActive ?? undefined}
      onKeyDown={handleKeyDown}
      onPointerDown={handleDragStart}
      aria-hidden={isPlaceholder || ariaHiddenProp ? true : undefined}
      role="gridcell"
      tabIndex={
        isPlaceholder || !keyboardInteractionsEnabled
          ? -1
          : (tabIndexProp ?? 0)
      }
    >
      {children}
      {isDraggable && !item.static && dragHandleConfig && dragHandleConfig.enabled !== false
        ? (dragHandleConfig.render?.({ isDragging: localDragging || isDragging }) ?? (
            <DragHandle
              className={dragHandleConfig.className ?? "grid-engine-drag-handle"}
              position={dragHandleConfig.position}
              size={Math.max(24, dragHandleConfig.size ?? 24)}
              style={dragHandleConfig.style}
            >
              {dragHandleConfig.children}
            </DragHandle>
          ))
        : null}
      {controlsNode}
      {resizeHandlesNode}
    </div>
  );

});

GridItemComponent.displayName = "GridItem";

export const GridItem = memo(GridItemComponent, gridItemPropsAreEqual);
