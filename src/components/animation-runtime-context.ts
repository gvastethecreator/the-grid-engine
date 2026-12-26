import { createContext, useContext, useSyncExternalStore } from "react";
import {
  createAnimationRuntime,
  getAnimationAdapter,
  type AnimationEngine,
} from "../animation";
import {
  createReducedMotionSource,
  resolveMotionPolicy,
  type MotionPolicy,
  type ReducedMotionSource,
} from "../animation/motion-policy";
import type { AnimationAdapter } from "../animation/types";

export type GridAnimationRuntime = ReturnType<typeof createAnimationRuntime>;

const AnimationRuntimeContext = createContext<GridAnimationRuntime | null>(null);

export const AnimationRuntimeProvider = AnimationRuntimeContext.Provider;

export function useGridAnimationAdapter(
  engine: AnimationEngine | undefined,
): AnimationAdapter {
  const runtime = useContext(AnimationRuntimeContext);
  if (runtime) return runtime.getAdapter(engine ?? "waapi");
  return getAnimationAdapter(engine ?? "waapi");
}

const MotionPolicyContext = createContext<MotionPolicy | null>(null);

/** A grid provides its motion policy so its tiles share one reduced-motion listener. */
export const MotionPolicyProvider = MotionPolicyContext.Provider;

const subscribeNever = () => () => undefined;
const getFalse = () => false;

/** Live reduced-motion preference from `source`; `false` (and no listener) when disabled. */
export function useReducedMotionPreference(source: ReducedMotionSource, enabled: boolean): boolean {
  return useSyncExternalStore(
    enabled ? source.subscribe : subscribeNever,
    enabled ? source.getSnapshot : getFalse,
    getFalse,
  );
}

// A GridItem rendered outside a GridEngine shares this one listener.
const standaloneReducedMotionSource = createReducedMotionSource();

/** The enclosing grid's motion policy, or null outside a grid. */
export function useEnclosingMotionPolicy(): MotionPolicy | null {
  return useContext(MotionPolicyContext);
}

/**
 * Motion policy for a tile: the grid's policy, or a standalone one outside a grid.
 * Inside a grid the grid already resolved `respectReducedMotion`, `reducedMotion` and
 * `durationScale`; outside one, `respectReducedMotion={false}` means full motion.
 */
export function useGridMotionPolicy(respectReducedMotion: boolean): MotionPolicy {
  const gridPolicy = useContext(MotionPolicyContext);
  if (gridPolicy) return gridPolicy;
  // Outside a grid only. Whether a provider sits above a tile cannot change without
  // remounting it, so this hook keeps a stable call order; inside a grid a tile pays
  // no store subscription (500 tiles, 500 fewer effects).
  return useStandaloneMotionPolicy(respectReducedMotion);
}

function useStandaloneMotionPolicy(respectReducedMotion: boolean): MotionPolicy {
  const systemPrefersReduced = useReducedMotionPreference(
    standaloneReducedMotionSource,
    respectReducedMotion,
  );
  return resolveMotionPolicy({ respectReducedMotion, systemPrefersReduced });
}
