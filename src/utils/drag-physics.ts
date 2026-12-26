import type { DragPhysicsConfig, DragPhysicsInput } from "../types";

export type { DragPhysicsConfig, DragPhysicsInput } from "../types";

export interface DragPhysicsState {
  skewXDeg: number;
  skewYDeg: number;
}

export interface DragRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const DEFAULT_DRAG_PHYSICS_STRENGTH = 0.08;
const DEFAULT_DRAG_PHYSICS_MAX_SKEW_DEG = 4.5;
const DRAG_PHYSICS_EPSILON = 0.01;
/** Skew is driven by the distance the pointer covers in this window (its velocity). */
const VELOCITY_WINDOW_MS = 100;
/** Time constant of the skew response, so a jittery pointer does not shake the tile. */
const SKEW_RESPONSE_MS = 40;
/** Below this distance (px) a smoothed follow snaps onto the pointer. */
const FOLLOW_SNAP_PX = 0.1;

export const DRAG_PHYSICS_REST_STATE: DragPhysicsState = {
  skewXDeg: 0,
  skewYDeg: 0,
};

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(min, Math.min(max, value));
}

function positiveNumberOrDefault(value: number | undefined, fallback: number): number {
  return Number.isFinite(value) && value !== undefined && value >= 0 ? value : fallback;
}

export function resolveDragPhysicsConfig(input?: DragPhysicsInput): Required<DragPhysicsConfig> {
  if (input === true) {
    return {
      enabled: true,
      strength: DEFAULT_DRAG_PHYSICS_STRENGTH,
      maxSkewDeg: DEFAULT_DRAG_PHYSICS_MAX_SKEW_DEG,
      smoothingMs: 0,
    };
  }

  if (!input) {
    return {
      enabled: false,
      strength: DEFAULT_DRAG_PHYSICS_STRENGTH,
      maxSkewDeg: DEFAULT_DRAG_PHYSICS_MAX_SKEW_DEG,
      smoothingMs: 0,
    };
  }

  return {
    enabled: input.enabled ?? true,
    strength: positiveNumberOrDefault(input.strength, DEFAULT_DRAG_PHYSICS_STRENGTH),
    maxSkewDeg: positiveNumberOrDefault(input.maxSkewDeg, DEFAULT_DRAG_PHYSICS_MAX_SKEW_DEG),
    smoothingMs: positiveNumberOrDefault(input.smoothingMs, 0),
  };
}

/**
 * Skew for a pointer velocity in px/ms: `strength` degrees per px the pointer covers in
 * 100 ms, leaning against the movement and clamped to `maxSkewDeg` per axis.
 */
export function computeDragPhysicsState(
  velocity: { x: number; y: number },
  config: Required<DragPhysicsConfig>,
): DragPhysicsState {
  if (!config.enabled || config.strength === 0 || config.maxSkewDeg === 0) {
    return DRAG_PHYSICS_REST_STATE;
  }

  const degreesPerPxPerMs = config.strength * VELOCITY_WINDOW_MS;
  return {
    skewXDeg: clamp(-velocity.x * degreesPerPxPerMs, -config.maxSkewDeg, config.maxSkewDeg),
    skewYDeg: clamp(-velocity.y * degreesPerPxPerMs, -config.maxSkewDeg, config.maxSkewDeg),
  };
}

export function dragPhysicsStatesAreEqual(
  current: DragPhysicsState,
  next: DragPhysicsState,
): boolean {
  return (
    Math.abs(current.skewXDeg - next.skewXDeg) <= DRAG_PHYSICS_EPSILON &&
    Math.abs(current.skewYDeg - next.skewYDeg) <= DRAG_PHYSICS_EPSILON
  );
}

export function dragPhysicsToTransform(state: DragPhysicsState): string {
  const transforms: string[] = [];

  if (Math.abs(state.skewXDeg) > DRAG_PHYSICS_EPSILON) {
    transforms.push(`skewX(${state.skewXDeg.toFixed(3)}deg)`);
  }

  if (Math.abs(state.skewYDeg) > DRAG_PHYSICS_EPSILON) {
    transforms.push(`skewY(${state.skewYDeg.toFixed(3)}deg)`);
  }

  return transforms.join(" ");
}

export function appendDragPhysicsTransform(
  baseTransform: string | undefined,
  state: DragPhysicsState,
): string | undefined {
  const physicsTransform = dragPhysicsToTransform(state);
  if (!physicsTransform) return baseTransform;
  if (!baseTransform || baseTransform === "none") return physicsTransform;
  return `${baseTransform} ${physicsTransform}`;
}

/**
 * Visual state of the pointer-dragged tile. The tile writes it straight to its style,
 * so following the pointer costs no React render.
 */
export interface DragFollow {
  /** Where the tile is drawn; null until the first step. */
  visual: DragRect | null;
  skew: DragPhysicsState;
  /** Current lift scale (1 at rest). */
  lift: number;
  /** When the lift started (first step with a lift); null before. */
  liftStartAt: number | null;
  lastStepAt: number | null;
  /** Pointer target samples of the last velocity window. */
  samples: Array<{ x: number; y: number; t: number }>;
}

export interface DragFollowOptions {
  /** Time constant of the follow smoothing in ms; 0 follows the pointer 1:1. */
  smoothingMs: number;
  physics: Required<DragPhysicsConfig>;
  /** Pickup lift: the tile grows to `scale` over `durationMs` (ease-out). Omitted: no lift. */
  lift?: { scale: number; durationMs: number };
}

export function createDragFollow(): DragFollow {
  return {
    visual: null,
    skew: DRAG_PHYSICS_REST_STATE,
    lift: 1,
    liftStartAt: null,
    lastStepAt: null,
    samples: [],
  };
}

/** Records where the pointer wants the tile at time `t` (ms). */
export function recordDragTarget(follow: DragFollow, target: DragRect, t: number): void {
  follow.samples.push({ x: target.left, y: target.top, t });
  pruneSamples(follow, t);
}

function pruneSamples(follow: DragFollow, now: number): void {
  const oldest = now - VELOCITY_WINDOW_MS;
  let drop = 0;
  while (drop < follow.samples.length && follow.samples[drop]!.t < oldest) drop += 1;
  if (drop > 0) follow.samples.splice(0, drop);
}

/**
 * Pointer velocity in px/ms over the last window. The span runs to `now`, so the value
 * falls off smoothly after the pointer stops and reaches 0 when the window empties.
 */
export function dragVelocity(follow: DragFollow, now: number): { x: number; y: number } {
  pruneSamples(follow, now);
  const first = follow.samples[0];
  const last = follow.samples.at(-1);
  if (!first || !last || first === last) return { x: 0, y: 0 };
  const span = Math.max(now - first.t, 1);
  return { x: (last.x - first.x) / span, y: (last.y - first.y) / span };
}

/** Share of the remaining distance to cover after `dtMs`, the same at any frame rate. */
export function followFactor(dtMs: number, timeConstantMs: number): number {
  if (timeConstantMs <= 0) return 1;
  if (dtMs <= 0) return 0;
  return 1 - Math.exp(-dtMs / timeConstantMs);
}

/**
 * Moves the drawn tile toward `target` for the time since the last step and updates the
 * velocity skew. Returns true when nothing is left to animate (the tile sits on the
 * target and the skew is at rest), so the caller can stop requesting frames.
 */
export function stepDragFollow(
  follow: DragFollow,
  target: DragRect,
  now: number,
  options: DragFollowOptions,
): boolean {
  const dt = follow.lastStepAt === null ? 0 : now - follow.lastStepAt;
  follow.lastStepAt = now;

  const current = follow.visual;
  if (!current || options.smoothingMs <= 0) {
    follow.visual = { ...target };
  } else {
    const k = followFactor(dt, options.smoothingMs);
    const next = {
      left: current.left + (target.left - current.left) * k,
      top: current.top + (target.top - current.top) * k,
      width: current.width + (target.width - current.width) * k,
      height: current.height + (target.height - current.height) * k,
    };
    const near =
      Math.abs(target.left - next.left) <= FOLLOW_SNAP_PX &&
      Math.abs(target.top - next.top) <= FOLLOW_SNAP_PX &&
      Math.abs(target.width - next.width) <= FOLLOW_SNAP_PX &&
      Math.abs(target.height - next.height) <= FOLLOW_SNAP_PX;
    follow.visual = near ? { ...target } : next;
  }

  const skewTarget = computeDragPhysicsState(dragVelocity(follow, now), options.physics);
  const sk = followFactor(dt, SKEW_RESPONSE_MS);
  const skew = {
    skewXDeg: follow.skew.skewXDeg + (skewTarget.skewXDeg - follow.skew.skewXDeg) * sk,
    skewYDeg: follow.skew.skewYDeg + (skewTarget.skewYDeg - follow.skew.skewYDeg) * sk,
  };
  const skewSettled =
    dragPhysicsStatesAreEqual(skewTarget, DRAG_PHYSICS_REST_STATE) &&
    dragPhysicsStatesAreEqual(skew, DRAG_PHYSICS_REST_STATE);
  follow.skew = skewSettled ? DRAG_PHYSICS_REST_STATE : skew;
  const liftSettled = stepLift(follow, now, options.lift);

  const v = follow.visual;
  const onTarget =
    v.left === target.left &&
    v.top === target.top &&
    v.width === target.width &&
    v.height === target.height;
  // Samples still in the window can lean the tile on a later frame.
  return (
    onTarget &&
    skewSettled &&
    liftSettled &&
    (!options.physics.enabled || follow.samples.length <= 1)
  );
}

/** Advances the pickup lift (ease-out cubic). Returns true once it reached its scale. */
function stepLift(follow: DragFollow, now: number, lift: DragFollowOptions["lift"]): boolean {
  const target = lift && Number.isFinite(lift.scale) && lift.scale > 0 ? lift.scale : 1;
  if (target === 1) {
    follow.lift = 1;
    return true;
  }
  follow.liftStartAt ??= now;
  const progress =
    lift!.durationMs > 0 ? Math.min(1, Math.max(0, (now - follow.liftStartAt) / lift!.durationMs)) : 1;
  follow.lift = 1 + (target - 1) * (1 - (1 - progress) ** 3);
  return progress >= 1;
}

/** `base` followed by the lift scale and the skew; functions at rest are left out. */
export function appendLiftTransform(
  base: string,
  lift: number,
  skew: DragPhysicsState,
): string {
  const scaled =
    Math.abs(lift - 1) > 1e-4 ? `${base === "none" ? "" : `${base} `}scale(${lift.toFixed(4)})` : base;
  return appendDragPhysicsTransform(scaled, skew) ?? scaled;
}

/**
 * Inline style of the pointer-dragged tile for its follow state. Lift and skew pivot on
 * `origin` (the grab point), or on `50% 12%` when no origin is given.
 */
export function dragFollowStyle(
  visual: DragRect,
  skew: DragPhysicsState,
  useCSSTransforms: boolean,
  lift = 1,
  origin?: string,
): { transform: string; left: number; top: number; width: number; height: number; transformOrigin: string } {
  const moved =
    !dragPhysicsStatesAreEqual(skew, DRAG_PHYSICS_REST_STATE) || Math.abs(lift - 1) > 1e-4;
  const base = useCSSTransforms ? `translate(${visual.left}px, ${visual.top}px)` : "none";
  return {
    transform: appendLiftTransform(base, lift, skew),
    left: useCSSTransforms ? 0 : visual.left,
    top: useCSSTransforms ? 0 : visual.top,
    width: visual.width,
    height: visual.height,
    transformOrigin: moved ? (origin ?? "50% 12%") : "",
  };
}
