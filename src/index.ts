// the-grid-engine - Custom Grid Layout Engine
// A hybrid grid system with swap/push behavior
// https://github.com/gvastethecreator/the-grid-engine

// ============================================================================
// Runtime components
// ============================================================================
export { GridEngine } from "./components/grid-engine";
export { ResponsiveGridEngine } from "./components/responsive-grid-engine";

// ============================================================================
// Layout defaults
// ============================================================================
export { DEFAULT_BREAKPOINTS, DEFAULT_COLS, DEFAULT_ROW_HEIGHT, MOTION_PRESETS } from "./constants";

// ============================================================================
// Animation adapters
// ============================================================================
export { createAnimationRuntime, registerAdapter } from "./animation";
export type { AnimationRuntime } from "./animation";

// ============================================================================
// Auto-layout API
// ============================================================================
export { autoLayout, findOptimalStrategy } from "./utils/auto-layout";
export { generateGridCss, resolveStaticGridItemMetrics } from "./utils/css-generator";
export { calcGridColWidth } from "./utils/position";

// ============================================================================
// Public types used by package consumers
// ============================================================================
export type { AnimationAdapter, AnimationAdapterConfig, AnimationController, AnimationEngine, AnimationTarget } from "./animation/types";
export type {
  Breakpoint,
  CollisionMode,
  ResizeNeighbors,
  CompactType,
  DragPhysicsConfig,
  DragPhysicsInput,
  DragPositionStrategyContext,
  FeedbackPreset,
  FeedbackStyle,
  FeedbackTokenSettings,
  GridItemAriaLabelFormatter,
  GridItemKeyboardMode,
  GridResizeHandleAriaLabelFormatter,
  ControlsConfig,
  ControlsPosition,
  CustomHandleConfig,
  DragHandleConfig,
  DragPreviewOffset,
  HandlePosition,
  LayoutConstraints,
  LayoutRejectionReason,
  LayoutResolutionStatus,
  PlaceholderStyle,
  GridEngineProps,
  InteractionOutcome,
  Layout,
  LayoutInput,
  LayoutItem,
  LayoutResolution,
  MotionSettings,
  MotionSettleEasing,
  OverlapLayering,
  Position,
  PositionStrategy,
  PositionStrategyContext,
  ReducedMotionMode,
  ResizeHandleAxis,
  ResponsiveLayouts,
  ResponsiveGridEngineProps,
} from "./types";
export type { GridEngineRef } from "./components/grid-engine";
export type { AutoLayoutOptions, AutoLayoutStrategy } from "./utils/auto-layout";
export type {
  GenerateGridCssOptions,
  StaticGridCssRoundMode,
  StaticGridCssRoundOptions,
  StaticGridCssRoundProperty,
  StaticGridItemMetrics,
} from "./utils/css-generator";
