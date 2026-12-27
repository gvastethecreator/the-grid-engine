import { MIN_DRAG_DISTANCE, MOTION_PRESETS, MOTION_TILT_STRENGTH } from "../constants";
import type {
  ControlsConfig,
  ControlsPosition,
  CustomHandleConfig,
  DragPhysicsInput,
  FeedbackPreset,
  GridEngineProps,
  LayoutItem,
  MotionSettings,
  ResizeHandleAxis,
} from "../types";

const DEFAULT_RESIZE_HANDLES: readonly ResizeHandleAxis[] = ["se"];
export const EMPTY_RESIZE_HANDLES: readonly ResizeHandleAxis[] = [];

export interface GridItemConfigInput {
  resizeHandleConfig?: CustomHandleConfig[];
  resizeHandles?: readonly ResizeHandleAxis[];
  controlsConfig?: ControlsConfig;
  showControls?: boolean;
  dragMinDistance?: number;
}

export interface ResolvedGridItemConfig {
  resizeHandleConfig: CustomHandleConfig[] | undefined;
  resizeHandles: readonly ResizeHandleAxis[];
  controlsConfig: ControlsConfig | undefined;
  showControls: boolean;
  dragMinDistance: number;
}

export interface GridEngineConfigInput {
  resizeHandleConfig?: GridEngineProps["resizeHandleConfig"];
  controlsConfig?: GridEngineProps["controlsConfig"];
  dragHandleMode?: GridEngineProps["dragHandleMode"];
  draggableHandle?: GridEngineProps["draggableHandle"];
  dragMinDistance?: GridEngineProps["dragMinDistance"];
}

export interface ResolvedGridEngineConfig extends ResolvedGridItemConfig {
  controlsPosition: ControlsPosition;
  draggableHandle: string | undefined;
}

export function resolveGridItemConfig(input: GridItemConfigInput): ResolvedGridItemConfig {
  return {
    resizeHandleConfig: input.resizeHandleConfig,
    resizeHandles:
      input.resizeHandleConfig === undefined
        ? (input.resizeHandles ?? EMPTY_RESIZE_HANDLES)
        : EMPTY_RESIZE_HANDLES,
    controlsConfig: input.controlsConfig,
    showControls:
      input.controlsConfig === undefined
        ? (input.showControls ?? true)
        : input.controlsConfig.lock?.enabled !== false ||
          input.controlsConfig.delete?.enabled !== false,
    dragMinDistance: Math.max(0, input.dragMinDistance ?? MIN_DRAG_DISTANCE),
  };
}

export function resolveGridEngineConfig(input: GridEngineConfigInput): ResolvedGridEngineConfig {
  const itemConfig = resolveGridItemConfig({
    resizeHandleConfig: input.resizeHandleConfig,
    resizeHandles: input.resizeHandleConfig === undefined ? DEFAULT_RESIZE_HANDLES : EMPTY_RESIZE_HANDLES,
    controlsConfig: input.controlsConfig,
    showControls: true,
    dragMinDistance: input.dragMinDistance,
  });

  return {
    ...itemConfig,
    controlsPosition: input.controlsConfig?.position ?? "bottom-left",
    draggableHandle:
      input.dragHandleMode === "item"
        ? undefined
        : input.dragHandleMode === "handle"
          ? (input.draggableHandle ?? ".grid-engine-drag-handle")
          : input.draggableHandle,
  };
}

export function resolveLayoutItemConfig(
  config: ResolvedGridEngineConfig,
  item: LayoutItem,
): ResolvedGridItemConfig {
  if (config.resizeHandleConfig !== undefined || item.resizeHandles === undefined) {
    return config;
  }

  return {
    resizeHandleConfig: undefined,
    resizeHandles: item.resizeHandles,
    controlsConfig: config.controlsConfig,
    showControls: config.showControls,
    dragMinDistance: config.dragMinDistance,
  };
}

/** Drag motion with every field set: the preset's values with valid `motion` fields on top. */
export type ResolvedMotionSettings = Readonly<Required<MotionSettings>>;

const finiteAtLeast = (value: number | undefined, min: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) && value >= min ? value : fallback;

export function resolveMotionSettings(
  preset: FeedbackPreset | undefined,
  motion?: MotionSettings,
): ResolvedMotionSettings {
  const base = MOTION_PRESETS[preset ?? "marked"] ?? MOTION_PRESETS.marked;
  if (!motion) return base;
  return {
    liftScale: finiteAtLeast(motion.liftScale, Number.MIN_VALUE, base.liftScale),
    tilt: finiteAtLeast(motion.tilt, 0, base.tilt),
    settleDuration: finiteAtLeast(motion.settleDuration, 0, base.settleDuration),
    settleEasing:
      motion.settleEasing === "spring" || motion.settleEasing === "ease-out"
        ? motion.settleEasing
        : base.settleEasing,
  };
}

/** Drag physics a grid runs: an explicit `dragPhysics` prop, else the motion tilt. */
export function resolveDragPhysicsInput(
  dragPhysics: DragPhysicsInput | undefined,
  tilt: number,
): DragPhysicsInput {
  if (dragPhysics !== undefined) return dragPhysics;
  return tilt > 0 ? { maxSkewDeg: tilt, strength: MOTION_TILT_STRENGTH } : false;
}
