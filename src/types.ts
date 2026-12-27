import type { CSSProperties, MouseEvent, ReactNode, RefObject, TouchEvent } from "react";
import type { AnimationEngine } from "./animation/types";
import type {
  Breakpoint,
  CollisionMode,
  ResizeNeighbors,
  CompactType,
  Layout,
  LayoutItem,
  OverlapLayering,
  ResizeHandleAxis,
  ResponsiveLayouts,
} from "./layout-types";
import type { LayoutResolution } from "./utils/collision";
import type { LayoutConstraints } from "./utils/constraints";
import type { SnapConfig } from "./utils/snapping";

export type {
  Breakpoint,
  CollisionMode,
  ResizeNeighbors,
  CompactType,
  DragState,
  Layout,
  LayoutInput,
  LayoutItem,
  OverlapLayering,
  ResizeHandleAxis,
  ResizeState,
  ResponsiveLayouts,
} from "./layout-types";
export type { LayoutRejectionReason, LayoutResolution, LayoutResolutionStatus } from "./utils/collision";
export type { LayoutConstraints } from "./utils/constraints";

export interface DragPhysicsConfig {
  /** Enable the drag physics (velocity skew and follow smoothing). */
  enabled?: boolean;
  /**
   * Degrees of skew for each px the pointer covers in 100 ms (default 0.08). The tile
   * leans against its velocity and straightens when the pointer stops.
   */
  strength?: number;
  /** Absolute clamp for each skew axis in degrees (default 4.5). 0 turns the skew off. */
  maxSkewDeg?: number;
  /**
   * Time constant in ms of the follow smoothing, the same at any frame rate (default 0:
   * the tile follows the pointer 1:1). About 3× this value covers 95% of a jump.
   */
  smoothingMs?: number;
}

export type DragPhysicsInput = boolean | DragPhysicsConfig;

/**
 * Context passed to custom position strategies.
 */
export interface PositionStrategyContext {
  /** Item being positioned. */
  item: LayoutItem;
  /** The engine's current layout, read when accessed (not frozen at the tile's last render). */
  layout: Layout;
  /** Number of columns. */
  cols: number;
  /** Container width in pixels. */
  containerWidth: number;
  /** Row height in pixels. */
  rowHeight: number;
  /** Margin between items. */
  margin: [number, number];
  /** Container padding. */
  containerPadding: [number, number];
  /** Whether CSS transforms are enabled. */
  useCSSTransforms: boolean;
  /** Current transform scale. */
  transformScale: number;
  /** Whether item is dragging. */
  isDragging: boolean;
  /** Whether item is resizing. */
  isResizing: boolean;
  /** Whether item is a placeholder. */
  isPlaceholder: boolean;
}

/**
 * Context passed to custom drag position strategies.
 */
export interface DragPositionStrategyContext extends PositionStrategyContext {
  /** Original grid position before strategy adjustments. */
  originalPosition: { x: number; y: number };
  /** Pixel position calculated from the layout before strategy adjustments. */
  pixelPosition: Position;
  /** Pointer coordinates in client space. */
  client: { x: number; y: number };
  /** Pointer delta in grid space. */
  delta: { x: number; y: number };
  /** Pointer offset within the item at drag start. */
  pointerOffset: { x: number; y: number };
  /** Drag phase. */
  phase: "start" | "move" | "keyboard";
}

/**
 * Extension point for custom item positioning.
 */
export interface PositionStrategy {
  /**
   * Override rendered item style.
   * Merge the returned style on top of the engine defaults.
   */
  calcStyle?: (position: Position, context: PositionStrategyContext) => CSSProperties;
  /**
   * Override drag target grid position before collision resolution.
   * Return the adjusted grid coordinates or `undefined` to keep defaults.
   */
  calcDragPosition?: (
    position: { x: number; y: number },
    context: DragPositionStrategyContext,
  ) => { x: number; y: number } | undefined;
}

/**
 * Predefined handle positions
 * - "nw", "n", "ne": top row (north)
 * - "w", "c", "e": middle row
 * - "sw", "s", "se": bottom row (south)
 */
type HandlePositionPreset = "nw" | "n" | "ne" | "w" | "c" | "e" | "sw" | "s" | "se";

/**
 * Custom position with coordinates in percent or pixels
 */
interface HandlePositionAbsolute {
  /** Horizontal position (percent 0-100 or pixels) */
  x?: number | string;
  /** Vertical position (percent 0-100 or pixels) */
  y?: number | string;
  /** Position from the top */
  top?: number | string;
  /** Position from the left */
  left?: number | string;
  /** Position from the right */
  right?: number | string;
  /** Position from the bottom */
  bottom?: number | string;
}

/**
 * Flexible handle position - can be a preset or custom
 */
export type HandlePosition = HandlePositionPreset | HandlePositionAbsolute;

/**
 * Props received by a custom handle render function
 */
interface HandleRenderProps {
  /** Resize handle axis/direction */
  axis?: ResizeHandleAxis;
  /** Whether the handle is active (being dragged) */
  isActive: boolean;
  /** Grid item */
  item: LayoutItem;
  /** Handle coordinates relative to the item */
  position: { x: number; y: number };
  /** Handle dimensions */
  size: { width: number; height: number };
}

/**
 * Handle event information
 */
interface HandleEventInfo {
  item: LayoutItem;
  handleId?: string;
  axis?: ResizeHandleAxis;
  clientX: number;
  clientY: number;
}

/**
 * Configuration for a customized handle
 */
export interface CustomHandleConfig {
  /** Unique handle identifier */
  id: string;
  /** Handle position */
  position: HandlePosition;
  /** Custom render function - returns handle content */
  render?: (props: HandleRenderProps) => ReactNode;
  /** React nodes as handle content */
  children?: ReactNode;
  /** Additional CSS classes */
  className?: string;
  /** Custom CSS styles */
  style?: CSSProperties;
  /** Handle width (default: 20) */
  width?: number;
  /** Handle height (default: 20) */
  height?: number;
  /** CSS cursor (default: based on axis) */
  cursor?: string;
  /** Event when drag/resize starts */
  onDragStart?: (e: MouseEvent | TouchEvent, info: HandleEventInfo) => void;
  /** Z-index override */
  zIndex?: number;
}

/**
 * Configuration for an individual control (lock/delete)
 */
interface ControlConfig {
  /** Custom render function */
  render?: (props: { isLocked: boolean }) => ReactNode;
  /** React nodes as content */
  children?: ReactNode;
  /** Additional CSS classes */
  className?: string;
  /** Custom CSS styles */
  style?: CSSProperties;
  /** Whether it is enabled (default: true) */
  enabled?: boolean;
  /** Callback on click */
  onClick?: (itemId: string, e: MouseEvent) => void;
  /** Title/tooltip */
  title?: string;
}

/**
 * Full configuration for item controls
 */
export interface ControlsConfig {
  /** Lock control configuration */
  lock?: ControlConfig;
  /** Delete control configuration */
  delete?: ControlConfig;
  /** Tile corner that holds the controls group (default: "bottom-left") */
  position?: ControlsPosition;
  /** Gap between controls */
  gap?: number;
  /** Flex direction (default: row) */
  direction?: "row" | "row-reverse" | "column" | "column-reverse";
}

/**
 * Global drag handle configuration
 */
export interface DragHandleConfig {
  /** Drag handle position */
  position?: HandlePosition;
  /** Custom render function */
  render?: (props: { isDragging: boolean }) => ReactNode;
  /** React nodes as content */
  children?: ReactNode;
  /** Additional CSS classes */
  className?: string;
  /** Custom CSS styles */
  style?: CSSProperties;
  /** Handle size */
  size?: number;
  /** Whether it is enabled */
  enabled?: boolean;
}

/** Keyboard mode owned by a grid item while it is being moved or resized. */
export type GridItemKeyboardMode = "drag" | "resize";

/** Localized accessible name/instructions for an interactive grid item. */
export type GridItemAriaLabelFormatter = (
  item: LayoutItem,
  mode: GridItemKeyboardMode | null,
) => string;

/** Localized accessible name for a resize handle. */
export type GridResizeHandleAriaLabelFormatter = (handle: ResizeHandleAxis) => string;

/**
 * Tile corner for the item controls group (lock, delete buttons), set with
 * `controlsConfig.position`. The default is "bottom-left".
 */
export type ControlsPosition = "top-left" | "top-right" | "bottom-left" | "bottom-right";

/** Visual style of the ghost/placeholder item while dragging */
export type PlaceholderStyle = "none" | "minimal" | "soft" | "strong";

/**
 * Look of the handles and the drop feedback, from `the-grid-engine/styles.css`.
 * - `"subtle"`: only the corner mark on hover; borderless tinted drop target.
 * - `"marked"` (default): grip chip, corner marks and edge bars; dashed drop target with a tint.
 * - `"expressive"`: round handles; drop target with a halo.
 */
export type FeedbackPreset = "subtle" | "marked" | "expressive";

/** Curve of the dropped tile's glide to its cell: the default spring or `--grid-engine-ease-out`. */
export type MotionSettleEasing = "spring" | "ease-out";

/**
 * Drag motion. Each feedback preset brings its own values (`MOTION_PRESETS`); a field
 * set here overrides the preset. Reduced motion (`respectReducedMotion`) wins over all
 * of them: no lift scale, no tilt, and the dropped tile jumps to its cell.
 */
export interface MotionSettings {
  /**
   * Scale of the dragged tile while it is lifted, around the grab point; 1 keeps its size.
   * Presets: subtle 1, marked 1.02, expressive 1.03.
   */
  liftScale?: number;
  /**
   * Largest lean in degrees from the pointer velocity; 0 turns it off. Presets: subtle
   * and marked 0, expressive 3. An explicit `dragPhysics` prop replaces it.
   */
  tilt?: number;
  /** Glide of the dropped tile to its cell in ms. Presets: subtle 180, marked and expressive 300. */
  settleDuration?: number;
  /** Curve of that glide. Presets: subtle "ease-out", marked and expressive "spring". */
  settleEasing?: MotionSettleEasing;
}

/** One group of feedback tokens. `thickness` as a number is in px. */
export interface FeedbackTokenSettings {
  /** Any CSS color. */
  color?: string;
  /** 0 to 1. */
  opacity?: number;
  thickness?: number | string;
}

/**
 * Feedback tokens written as `--grid-engine-*` custom properties on the grid element.
 * Unset fields keep the stylesheet value (light and dark).
 */
export interface FeedbackStyle {
  /** `--grid-engine-handle-color`, `--grid-engine-handle-opacity`, `--grid-engine-handle-thickness` */
  handle?: FeedbackTokenSettings;
  /** `--grid-engine-drop-color`, `--grid-engine-drop-opacity`, `--grid-engine-drop-thickness` */
  drop?: FeedbackTokenSettings;
}

/**
 * Visual offset of the floating item while dragging.
 * - `number`: applies the same offset on X and Y
 * - object: configure axes separately
 */
export type DragPreviewOffset = number | { x?: number; y?: number };

/**
 * Layering strategy when `allowOverlap` is active.
 */


/**
 * Result of a collision resolution operation
 */
interface CollisionResolveResult {
  /** Resulting layout */
  layout: Layout;
  /** Whether it fully resolved */
  resolved: boolean;
  /** Items that could not be re-placed */
  unresolved: string[];
  /** Operations performed (for debug) */
  operations: string[];
  /** Additional metadata */
  metadata?: Record<string, unknown>;
}

/**
 * Options for collision resolution
 */
interface CollisionOptions {
  /** Maximum number of iterations */
  maxIterations?: number;
  /** Maximum number of items that can be pushed */
  maxPushItems?: number;
  /** Use compaction direction */
  useCompactDirection?: boolean;
  /** Allow temporary overflow */
  allowOverflow?: boolean;
  /** Preferred push direction */
  preferredDirection?: "up" | "down" | "left" | "right" | null;
  /** Original item position (to compute direction) */
  originalPosition?: { x: number; y: number };
  /** Preservar adyacencia de items */
  preserveAdjacency?: boolean;
  /** Threshold de swap para modo swap (0-1) */
  swapThreshold?: number;
  /** Custom strategy (for extensibility) */
  customStrategy?: CollisionStrategy;
}

/**
 * Collision context passed to strategies
 */
interface CollisionContext {
  /** Layout actual */
  layout: Layout;
  /** Item currently being moved */
  movingItem: LayoutItem;
  /** Number of columns */
  cols: number;
  /** Compaction type */
  compactType: CompactType;
  /** Configuration options */
  options: CollisionOptions;
  /** Spatial grid pre-calculado (opcional) */
  spatialGrid?: unknown;
}

/**
 * Collision resolution strategy
 */
interface CollisionStrategy {
  /** Unique strategy identifier */
  id: string;
  /** Nombre legible */
  name: string;
  /** Strategy description */
  description?: string;
  /** Resolve collisions */
  resolve: (ctx: CollisionContext) => CollisionResolveResult;
  /** Validate whether the strategy can be applied */
  canApply?: (ctx: CollisionContext) => boolean;
}

/**
 * Global collision configuration
 */
interface _CollisionConfig {
  /** Collision mode: 'swap' | 'push' | 'fluid' | 'none' */
  mode: "swap" | "push" | "fluid" | "none";
  /** Resolution options */
  options?: CollisionOptions;
  /** Collision detection throttle in ms */
  throttleMs?: number;
}

interface _DragConfig {
  /** Enable dragging */
  enabled: boolean;
  /** CSS selector for drag handle */
  handle?: string;
  /** CSS selector to cancel drag */
  cancel?: string;
  /** Keep items within container */
  bounded: boolean;
}

interface _ResizeConfig {
  /** Enable resizing */
  enabled: boolean;
  /** Resize handle positions */
  handles: ResizeHandleAxis[];
}

/**
 * Calculated position for a grid item
 */
export interface Position {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type InteractionOutcome = "accepted" | "cancelled" | "rejected" | "no-op" | "preview";

/**
 * Event callback signature.
 * `outcome` distinguishes accepted completion from cancellation/rejection.
 */
type EventCallback = (
  layout: Layout,
  oldItem: LayoutItem,
  newItem: LayoutItem,
  placeholder: LayoutItem | null,
  event: Event | null,
  element: HTMLElement | null,
  outcome?: InteractionOutcome,
) => void;

/**
 * Animation configuration for GridEngine
 */
interface GridAnimationConfig {
  /** Animation engine to use: "waapi" (Web Animations API, default), "css", "gsap" or "none" */
  animationEngine?: AnimationEngine;
  /** Optional instance-owned animation runtime. When omitted, the grid creates one. */
  animationRuntime?: import("./animation").AnimationRuntime;
  /** Enable animations (default: true) */
  animateLayoutChanges?: boolean;
  /** Reflow duration in milliseconds (default: 300, the `--grid-engine-duration-reflow` token) */
  animationDuration?: number;
  /**
   * Easing function (default: "spring"). `"spring"` is the same `linear()` curve in
   * every engine; with the default stiffness and damping it equals `--grid-engine-ease-spring`.
   */
  animationEasing?:
    | "linear"
    | "ease"
    | "ease-in"
    | "ease-out"
    | "ease-in-out"
    | "spring"
    | "bounce";
  /** Spring stiffness (for spring easing, default: 600) */
  animationStiffness?: number;
  /** Spring damping (for spring easing, default: 40) */
  animationDamping?: number;
  /**
   * Respect `prefers-reduced-motion: reduce` (default: true). The grid holds one
   * `matchMedia` listener and follows system changes live. When reduced, reflow,
   * pickup, release and settle jump to place (duration 0, no follow lerp, no scale or
   * skew); shadow and opacity feedback keep `--grid-engine-duration-feedback`.
   * `false` is the same as `reducedMotion="never"`.
   */
  respectReducedMotion?: boolean;
  /**
   * Reduced-motion mode (default: `"system"`). `"system"` follows
   * `prefers-reduced-motion` (when `respectReducedMotion` is on); `"always"` runs the
   * reduced path whatever the system says (it also wins over
   * `respectReducedMotion={false}`); `"never"` runs full motion. A forced mode sets
   * `data-reduced-motion` on the grid root and writes the `--grid-engine-duration-*` tokens there.
   */
  reducedMotion?: ReducedMotionMode;
  /**
   * Multiplier on every motion duration the grid uses (default: 1; finite and ≥ 0, else 1):
   * reflow, lift, release glide, settle, resize, feedback, follow smoothing, in every
   * animation engine, and the `--grid-engine-duration-*` tokens on the grid root. `4` plays
   * motion four times slower. Reduced motion still wins: spatial phases stay 0.
   */
  durationScale?: number;
}

/** Reduced-motion mode of a grid (`GridEngineProps.reducedMotion`). */
export type ReducedMotionMode = "system" | "always" | "never";

/**
 * Core GridEngine props
 */
export interface GridEngineProps extends GridAnimationConfig {
  /** Container width in pixels (required) */
  width: number;
  /** Layout definition */
  layout: Layout;
  /** Grid children */
  children: ReactNode;

  // Grid configuration
  /** Number of columns (default: 12) */
  cols?: number;
  /** Row height in pixels (default: 150) */
  rowHeight?: number;
  /** Make each row match the calculated column width for 1:1 cells */
  squareCells?: boolean;
  /** Margin between items [x, y] (default: [10, 10]) */
  margin?: [number, number];
  /** Container padding [x, y] (default: null, uses margin) */
  containerPadding?: [number, number] | null;
  /** Maximum rows (default: Infinity) */
  maxRows?: number;
  /** Optional instance-owned animation runtime. When omitted, the grid creates one. */
  animationRuntime?: import("./animation").AnimationRuntime;
  /** Extra shared constraints (steps, aspect ratio, allowed region). cols/maxRows come from the grid. */
  layoutConstraints?: Omit<LayoutConstraints, "cols" | "maxRows"> & {
    itemConstraints?: Record<
      string,
      Partial<Omit<LayoutConstraints, "cols" | "custom">> & {
        custom?: LayoutConstraints["custom"];
      }
    >;
  };
  /** Temporary palette item. Preview is not persisted until `onPaletteDrop` accepts. */
  droppingItem?: LayoutItem | null;
  /** Pointer id that started the current palette gesture. When omitted, the engine adopts the last primary pointerdown. */
  droppingPointerId?: number | null;
  /** Visual-only transfer/palette preview owned by an external session. */
  transferPreview?: LayoutItem | null;
  /** Called once when a palette pointer drop produces a proposal. */
  onPaletteDrop?: (resolution: LayoutResolution, event: PointerEvent | null) => void;

  // Behavior
  /** Enable dragging (default: true) */
  isDraggable?: boolean;
  /** Enable resizing (default: true) */
  isResizable?: boolean;
  /** Enable keyboard drag/resize affordances on grid items (default: true) */
  keyboardInteractionsEnabled?: boolean;
  /** Resolve the localized accessible name and keyboard instructions for each grid item. */
  getItemAriaLabel?: GridItemAriaLabelFormatter;
  /** Localized role description for keyboard-interactive grid items. */
  itemAriaRoleDescription?: string;
  /** Resolve the localized accessible name for each resize handle. */
  getResizeHandleAriaLabel?: GridResizeHandleAriaLabelFormatter;
  /** Localized live-region text for selection and interaction outcomes. */
  formatAnnouncement?: (info: {
    itemId: string;
    kind: "selected" | "accepted" | "blocked" | "cancelled";
  }) => string;
  /** Auto-size container height (default: true) */
  autoSize?: boolean;
  /** Extra grid rows (row height plus row gap) added below the content when autoSize is enabled (default: 2) */
  autoSizeBottomBufferRows?: number;
  /** Compaction type (default: null, no automatic gravity) */
  compactType?: CompactType;
  /** Collision mode (default: "push") */
  collisionMode?: CollisionMode;
  /**
   * What neighbours do when a resize grows into them (default "push"). "shrink": they give
   * up cells down to their minimum; static and `isResizable: false` items give none, and
   * the resize stops there. No effect in "overlap" and "none".
   */
  resizeNeighbors?: ResizeNeighbors;
  /**
   * When true and collisionMode is "swap", items whose dimensions differ are
   * still swapped by exchanging BOTH position AND size (each item takes the
   * other's exact bounding box).  Defaults to true. Size constraints still apply.
   */
  adaptiveSwap?: boolean;
  /** Layering strategy applied to the active item while dragging with overlap enabled */
  overlapLayering?: OverlapLayering;

  // Drag config
  /** Drag behavior mode: "item" (whole item) or "handle" (requires handle selector) */
  dragHandleMode?: "item" | "handle";
  /** CSS selector for drag handle */
  draggableHandle?: string;
  /**
   * Extra CSS selectors that cancel a pointer drag. These interactive controls
   * always cancel it unless they match `draggableHandle`: `button, a, input,
   * textarea, select, summary, label, [contenteditable], [role='button'],
   * [role='link'], [role='textbox']`. A `role="button"` or `role="link"` element
   * that is the tile's content root counts as the tile, so clickable cards stay draggable.
   */
  draggableCancel?: string;
  /** Use CSS transforms for positioning (default: true) */
  useCSSTransforms?: boolean;
  /** Transform scale for scaled containers */
  transformScale?: number;

  // Resize config
  /** Custom resize handle configuration */
  resizeHandleConfig?: CustomHandleConfig[];

  // Styling
  /** Additional class name */
  className?: string;
  /** Additional styles */
  style?: CSSProperties;
  /** Ref to container element */
  innerRef?: RefObject<HTMLDivElement | null>;

  // Debug options
  /** Show grid background (default: true) */
  showGridBackground?: boolean;
  /** Force grid background to be always visible regardless of interaction state */
  alwaysShowGrid?: boolean;
  /** Show debug overlay */
  showDebugOverlay?: boolean;

  // Callbacks
  onLayoutChange?: (layout: Layout) => void;
  onDragStart?: EventCallback;
  onDrag?: EventCallback;
  onDragStop?: EventCallback;
  onResizeStart?: EventCallback;
  onResize?: EventCallback;
  onResizeStop?: EventCallback;
  /** Called when an item's lock state is toggled */
  onItemLockToggle?: (itemId: string, isLocked: boolean) => void;
  /** Called when an item is deleted */
  onItemDelete?: (itemId: string) => void;

  // =========================================================================
  // NEW HANDLERS API - Advanced handle and control configuration
  // =========================================================================

  /** Item controls configuration (lock/delete) */
  controlsConfig?: ControlsConfig;
  /** Global drag handle configuration */
  dragHandleConfig?: DragHandleConfig;
  /** Snapping configuration */
  snapConfig?: SnapConfig;
  /** Ghost placeholder style while dragging (default: "soft") */
  placeholderStyle?: PlaceholderStyle;
  /** Look of handles and drop feedback (default: "marked"). Set as `data-feedback-preset`. */
  feedbackPreset?: FeedbackPreset;
  /** Color, opacity and thickness of handles and drop feedback, written as `--grid-engine-*` tokens. */
  feedbackStyle?: FeedbackStyle;
  /**
   * Drag motion: lift scale, tilt and the drop glide. Defaults come from `feedbackPreset`
   * (`MOTION_PRESETS`); each field set here overrides its preset value.
   */
  motion?: MotionSettings;
  /** Show the original item while dragging (default: false) */
  showDraggedItem?: boolean;
  /** Visual offset of the floating item while dragging (useful with `showDraggedItem`) */
  draggedItemOffset?: DragPreviewOffset;
  /**
   * Drag physics: velocity skew and optional follow smoothing. When unset, the tilt of
   * `motion` (or of the feedback preset) drives the skew and the tile follows the pointer
   * 1:1. When set, it replaces that tilt. Off under reduced motion.
   */
  dragPhysics?: DragPhysicsInput;
  /** Custom strategy for positioning and drag. */
  positionStrategy?: PositionStrategy;

  // Runtime tuning (playground/performance)
  /**
   * Minimum ms between two resolved drag moves (default 0: the animation frame is the
   * only limit). A move inside the window still resolves when the window ends.
   */
  collisionThrottleMs?: number;
  /** Maximum iterations for collision resolution */
  collisionMaxIterations?: number;
  /** Maximum items to push in a preview cascade (default 50) */
  collisionMaxPushItems?: number;
  /** Enable cache/spatial-grid for collision detection */
  collisionEnableCache?: boolean;
  /** Item threshold to enable spatial-grid */
  collisionSpatialGridThreshold?: number;
  /** Overlap required to start swap with another item (0-1, default 0.6) */
  swapEnterThreshold?: number;
  /** Overlap required to keep the active swap candidate (0-1, default 0.25) */
  swapExitThreshold?: number;
  /** Delay required before activating a new swap candidate (ms, default 0) */
  swapActivationDelayMs?: number;
  /** Minimum distance to process drag updates (grid units) */
  dragMinDistance?: number;
  /** Minimum distance to process resize updates (grid units) */
  resizeMinDistance?: number;
  /** Minimum resize width in pixels */
  resizeMinWidth?: number;
  /** Minimum resize height in pixels */
  resizeMinHeight?: number;
}

/**
 * Responsive GridEngine props
 */
export interface ResponsiveGridEngineProps extends Omit<
  GridEngineProps,
  "layout" | "cols" | "margin" | "containerPadding" | "onLayoutChange" | "width"
> {
  /** Layouts for each breakpoint */
  layouts: ResponsiveLayouts;
  /** Breakpoint definitions (name → min-width) */
  breakpoints?: Record<Breakpoint, number>;
  /** Column counts per breakpoint */
  cols?: Record<Breakpoint, number>;
  /** Margin per breakpoint or fixed */
  margin?: [number, number] | Partial<Record<Breakpoint, [number, number]>>;
  /** Container padding per breakpoint or fixed */
  containerPadding?: [number, number] | Partial<Record<Breakpoint, [number, number] | null>> | null;

  // Callbacks
  onBreakpointChange?: (newBreakpoint: Breakpoint, cols: number) => void;
  onLayoutChange?: (layout: Layout, layouts: ResponsiveLayouts) => void;
  onWidthChange?: (
    width: number,
    margin: [number, number],
    cols: number,
    padding: [number, number] | null,
  ) => void;
  /** SSR/hydration width retained until a valid content-box measurement exists */
  initialWidth?: number;
}
