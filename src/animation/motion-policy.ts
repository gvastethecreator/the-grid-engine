/**
 * Motion tokens and the per-grid motion policy.
 *
 * `MOTION_TOKENS` mirrors the `--grid-engine-ease-*` and `--grid-engine-duration-*` tokens in
 * `styles.css` (a test keeps them equal). `--grid-engine-ease-spring` is the `linear()`
 * that {@link springToLinearEasing} bakes for the default spring.
 *
 * A grid owns one {@link ReducedMotionSource} (one `matchMedia` listener) and turns
 * it into a {@link MotionPolicy}: the only place that decides reduced motion (system,
 * forced on or forced off) and the duration of each motion phase, times the grid's
 * `durationScale`. Adapters only receive the resolved duration.
 */

import type { ReducedMotionMode } from "../types";

/** JS side of the motion tokens. Durations are in ms. */
export const MOTION_TOKENS = {
  /** `--grid-engine-ease-out`: pickup, release, settle, resize follow. */
  easeOut: "cubic-bezier(0.23, 1, 0.32, 1)",
  /** `--grid-engine-ease-in-out`. */
  easeInOut: "cubic-bezier(0.77, 0, 0.175, 1)",
  /** `--grid-engine-duration-feedback`: hover, handles, shadow and opacity changes. */
  durationFeedback: 120,
  /** `--grid-engine-duration-lift`: pickup of the dragged tile. */
  durationLift: 100,
  /**
   * `--grid-engine-duration-release`: the dropped tile glides to its cell with the default
   * preset ("marked"). Each feedback preset and `motion.settleDuration` set their own.
   */
  durationRelease: 300,
  /** `--grid-engine-duration-settle`: last step after a release or a resize. */
  durationSettle: 96,
  /** `--grid-engine-duration-reflow`: tiles moved by a layout change (`animationDuration` default). */
  durationReflow: 300,
  /** `--grid-engine-duration-resize`: the resized tile follows its preview box. */
  durationResize: 80,
} as const;

/** Motion phases a grid tile runs. */
export type MotionPhase = "feedback" | "lift" | "release" | "settle" | "reflow" | "resize";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** One `matchMedia` list and at most one `change` listener, shared by its subscribers. */
export interface ReducedMotionSource {
  subscribe(listener: () => void): () => void;
  getSnapshot(): boolean;
}

/** Read the system preference once, without a listener (SSR and jsdom without `matchMedia`: false). */
export function readReducedMotionPreference(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

export function createReducedMotionSource(): ReducedMotionSource {
  const listeners = new Set<() => void>();
  let list: MediaQueryList | null = null;
  let matches = false;

  const onChange = () => {
    matches = list?.matches ?? false;
    for (const listener of listeners) listener();
  };

  const attach = () => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    list = window.matchMedia(REDUCED_MOTION_QUERY);
    matches = list.matches;
    if (typeof list.addEventListener === "function") list.addEventListener("change", onChange);
    else list.addListener?.(onChange);
  };

  const detach = () => {
    if (!list) return;
    if (typeof list.removeEventListener === "function") list.removeEventListener("change", onChange);
    else list.removeListener?.(onChange);
    list = null;
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) attach();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) detach();
      };
    },
    getSnapshot() {
      return list ? matches : readReducedMotionPreference();
    },
  };
}

/** Inline `transition` values a tile uses for each motion phase. */
export interface MotionTransitions {
  /** Reduced motion: non-spatial feedback only. */
  reduced: string;
  /** Pointer resize with the WAAPI or CSS engine (position lives in left/top). */
  resize: string;
  /** Pointer resize with GSAP (position lives in `transform`). */
  resizeGsap: string;
  /** Settle step after a release or resize. */
  settle: string;
}


export interface MotionPolicy {
  /** True when the grid runs its reduced path (forced, or the system asks and the grid respects it). */
  readonly reduced: boolean;
  /** Multiplier on every duration (1: token speed). Reduced motion still zeroes spatial phases. */
  readonly durationScale: number;
  /**
   * Duration of a phase in ms, times `durationScale`. `requested` overrides the token
   * (`animationDuration` for reflow). Reduced motion returns 0 for every spatial phase
   * and keeps feedback.
   */
  duration(phase: MotionPhase, requested?: number): number;
  readonly transitions: MotionTransitions;
}

// A function, not a module-level map: importing only MOTION_TOKENS must not bundle it.
const tokenDuration = (phase: MotionPhase): number =>
  ({
    feedback: MOTION_TOKENS.durationFeedback,
    lift: MOTION_TOKENS.durationLift,
    release: MOTION_TOKENS.durationRelease,
    settle: MOTION_TOKENS.durationSettle,
    reflow: MOTION_TOKENS.durationReflow,
    resize: MOTION_TOKENS.durationResize,
  })[phase];

function buildTransitions(scale: number): MotionTransitions {
  const { easeOut } = MOTION_TOKENS;
  const feedback = MOTION_TOKENS.durationFeedback * scale;
  const resize = MOTION_TOKENS.durationResize * scale;
  const settle = MOTION_TOKENS.durationSettle * scale;
  const each = (properties: string[], ms: number, easing: string) =>
    properties.map((property) => `${property} ${ms}ms ${easing}`).join(", ");
  return {
    reduced: `box-shadow ${feedback}ms ease, opacity ${feedback}ms ease`,
    resize: `${each(["left", "top", "width", "height"], resize, easeOut)}, box-shadow ${feedback}ms ease`,
    resizeGsap: `${each(["width", "height"], resize, easeOut)}, box-shadow ${feedback}ms ease`,
    settle: `${each(["transform", "left", "top", "width", "height"], settle, easeOut)}, box-shadow ${settle}ms ease`,
  };
}

/** A valid duration scale: finite and ≥ 0, else 1. */
export function normalizeDurationScale(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 1;
}

function createMotionPolicy(reduced: boolean, durationScale = 1): MotionPolicy {
  const scale = normalizeDurationScale(durationScale);
  return {
    reduced,
    durationScale: scale,
    duration(phase, requested) {
      if (reduced && phase !== "feedback") return 0;
      const value = (requested ?? tokenDuration(phase)) * scale;
      return Number.isFinite(value) && value > 0 ? value : 0;
    },
    transitions: buildTransitions(scale),
  };
}

/** Full motion. */
export const FULL_MOTION_POLICY: MotionPolicy = /* @__PURE__ */ createMotionPolicy(false);
/** Reduced motion: spatial phases jump to place, feedback stays. */
export const REDUCED_MOTION_POLICY: MotionPolicy = /* @__PURE__ */ createMotionPolicy(true);

/** Whether a grid reads the system preference: only in `"system"` mode with `respectReducedMotion`. */
export function followsSystemReducedMotion(options: {
  reducedMotion?: ReducedMotionMode;
  respectReducedMotion: boolean;
}): boolean {
  return (options.reducedMotion ?? "system") === "system" && options.respectReducedMotion;
}

/**
 * Policy for a grid. Reduced when `reducedMotion` is `"always"`, or in `"system"` mode
 * when the grid respects the preference and the system asks for it. Reduced motion
 * wins over `durationScale`: spatial phases stay 0, feedback is scaled.
 */
export function resolveMotionPolicy(options: {
  respectReducedMotion: boolean;
  systemPrefersReduced: boolean;
  reducedMotion?: ReducedMotionMode;
  durationScale?: number;
}): MotionPolicy {
  const reduced =
    options.reducedMotion === "always" ||
    (followsSystemReducedMotion(options) && options.systemPrefersReduced);
  const scale = normalizeDurationScale(options.durationScale);
  if (scale === 1) return reduced ? REDUCED_MOTION_POLICY : FULL_MOTION_POLICY;
  return createMotionPolicy(reduced, scale);
}

/**
 * `--grid-engine-duration-*` values a grid writes on its root when it leaves "follow the
 * system at token speed": each token times `durationScale`, and 0ms for the spatial
 * tokens when reduced. `undefined` when the stylesheet values already apply.
 */
export function motionTokenStyle(
  policy: MotionPolicy,
  forced: boolean,
): Record<`--grid-engine-duration-${MotionPhase}`, string> | undefined {
  if (!forced && policy.durationScale === 1) return undefined;
  const phases: MotionPhase[] = ["feedback", "lift", "release", "settle", "reflow", "resize"];
  return Object.fromEntries(
    phases.map((phase) => [`--grid-engine-duration-${phase}`, `${policy.duration(phase)}ms`]),
  ) as Record<`--grid-engine-duration-${MotionPhase}`, string>;
}
