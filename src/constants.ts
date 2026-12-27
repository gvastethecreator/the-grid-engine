import type { Breakpoint, FeedbackPreset, MotionSettings } from "./types";

/**
 * Default breakpoint definitions (min-width in pixels)
 */
export const DEFAULT_BREAKPOINTS: Record<Breakpoint, number> = {
  lg: 1200,
  md: 996,
  sm: 768,
  xs: 480,
  xxs: 0,
};

/**
 * Default column counts per breakpoint
 */
export const DEFAULT_COLS: Record<Breakpoint, number> = {
  lg: 12,
  md: 10,
  sm: 6,
  xs: 4,
  xxs: 2,
};

/**
 * Default row height in pixels
 */
export const DEFAULT_ROW_HEIGHT = 150;

/**
 * Default grid configuration
 */
export const DEFAULT_GRID_CONFIG = {
  cols: 12,
  rowHeight: DEFAULT_ROW_HEIGHT,
  margin: [10, 10] as [number, number],
  containerPadding: null as [number, number] | null,
  maxRows: Number.POSITIVE_INFINITY,
};

/** Runtime collision defaults. */
export const COLLISION_MAX_ITERATIONS = 50;
export const COLLISION_MAX_PUSH_ITEMS = 50;
export const COLLISION_ENABLE_CACHE = true;
export const COLLISION_SPATIAL_GRID_THRESHOLD = 5;

/** Runtime drag defaults. */
export const MIN_DRAG_DISTANCE = 10;
export const DRAG_SNAP_THRESHOLD = 0.25;
export const DRAG_CURSOR_OFFSET = 0;
/** Drag follow snaps to its target within this distance. Motion durations and curves: `MOTION_TOKENS`. */
export const DRAG_RELEASE_EPSILON_PX = 0.55;

/**
 * Drag motion of each feedback preset (GridEngine `feedbackPreset`). The `motion` prop
 * overrides any field. No preset carries momentum: inertia fights aiming at a cell.
 * - subtle: shadow only, no scale; `--grid-engine-ease-out` glide of 180 ms, no spring.
 * - marked: lift to 1.02 with the shadow; spring glide of 300 ms (1.2 % overshoot).
 * - expressive: lift to 1.03, lean up to 3° from the pointer velocity; spring glide of 300 ms.
 */
export const MOTION_PRESETS: Readonly<Record<FeedbackPreset, Readonly<Required<MotionSettings>>>> = {
  subtle: { liftScale: 1, tilt: 0, settleDuration: 180, settleEasing: "ease-out" },
  marked: { liftScale: 1.02, tilt: 0, settleDuration: 300, settleEasing: "spring" },
  expressive: { liftScale: 1.03, tilt: 3, settleDuration: 300, settleEasing: "spring" },
};
/** Degrees of `motion.tilt` lean per px the pointer covers in 100 ms (1.5° per px/ms). */
export const MOTION_TILT_STRENGTH = 0.015;

/** Runtime resize defaults. */
export const RESIZE_MIN_WIDTH = 50;
export const RESIZE_MIN_HEIGHT = 50;
export const MIN_RESIZE_DISTANCE = 0.5;

/**
 * Swap overlap threshold (percentage of overlap required to enter swap)
 */
export const SWAP_ENTER_THRESHOLD = 0.6;

/**
 * Swap overlap threshold (percentage of overlap required to keep current swap)
 */
export const SWAP_EXIT_THRESHOLD = 0.25;

/**
 * Delay before activating a new swap candidate (disabled by default for API compatibility).
 */
export const SWAP_ACTIVATION_DELAY_MS = 0;
