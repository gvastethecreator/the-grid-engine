/**
 * Grid Engine - Animation Factory
 *
 * Factory function to get the appropriate animation adapter.
 * Available engines: "waapi" (Web Animations API, default), "css" (CSS transitions), "none".
 */

import { CSSAdapter } from "./css-adapter"; // CSS transitions — zero external deps
import type { AnimationAdapter, AnimationAdapterConfig, AnimationEngine } from "./types";
import { WaapiAdapter } from "./waapi-adapter"; // WAAPI — zero external deps

const MISSING_GSAP_ADAPTER_WARNING =
  "[the-grid-engine] GSAP adapter not registered. Call registerAdapter(GSAPAdapter) first.";

const adapters: Record<AnimationEngine, AnimationAdapter | null> = {
  waapi: null,
  css: null,
  gsap: null,
  none: null,
};

// Track which adapters need recreation due to config changes
let adapterVersion: Record<AnimationEngine, number> = {
  waapi: 0,
  css: 0,
  gsap: 0,
  none: 0,
};

/**
 * Registry for externally provided adapters (e.g. GSAPAdapter).
 * Call `registerAdapter(GSAPAdapter)` once before using `engine: "gsap"`.
 */
const externalAdapters = new Map<AnimationEngine, AnimationAdapter>();
const warnedMissingExternalAdapters = new Set<AnimationEngine>();

/**
 * Register an external animation adapter.
 * Use this to add optional adapters like GSAP without bundling them
 * for consumers that don't need it.
 *
 * @example
 * import { GSAPAdapter } from "the-grid-engine/gsap";
 * import { registerAdapter } from "the-grid-engine";
 * registerAdapter(GSAPAdapter);
 */
export function registerAdapter(adapter: AnimationAdapter): void {
  externalAdapters.set(adapter.name, adapter);
  warnedMissingExternalAdapters.delete(adapter.name);
  // Reset version so consumers pick up the new adapter
  adapterVersion[adapter.name] = (adapterVersion[adapter.name] ?? 0) + 1;
}

/**
 * Remove an externally registered adapter.
 * Useful in advanced runtime setups and in tests.
 */
export function unregisterAdapter(engine: AnimationEngine): void {
  externalAdapters.delete(engine);
  adapters[engine] = null;
  warnedMissingExternalAdapters.delete(engine);
  adapterVersion[engine] = (adapterVersion[engine] ?? 0) + 1;
}

/**
 * Resolve the effective engine that will actually be used at runtime.
 *
 * - Built-in engines resolve to themselves.
 * - `gsap` resolves to `gsap` only if an adapter was registered.
 * - Missing GSAP degrades to `waapi` for full runtime compatibility.
 */
export function resolveAnimationEngine(
  engine: AnimationAdapterConfig["engine"],
  warnOnFallback = false,
): AnimationEngine {
  if (engine === "none" || engine === "waapi" || engine === "css") {
    return engine;
  }

  if (externalAdapters.has(engine)) {
    return engine;
  }

  if (engine === "gsap") {
    if (warnOnFallback && !warnedMissingExternalAdapters.has(engine)) {
      console.warn(MISSING_GSAP_ADAPTER_WARNING);
      warnedMissingExternalAdapters.add(engine);
    }
    return "waapi";
  }

  return "none";
}

export function getAnimationAdapter(
  engine: AnimationAdapterConfig["engine"],
  forceNew = false,
): AnimationAdapter {
  const effectiveEngine = resolveAnimationEngine(engine, true);

  if (effectiveEngine === "none") {
    return NoopAdapter;
  }

  // Check externally registered adapters first (e.g. GSAPAdapter)
  if (externalAdapters.has(effectiveEngine)) {
    return externalAdapters.get(effectiveEngine)!;
  }

  // Return cached adapter if available and not forcing new
  if (!forceNew && adapters[effectiveEngine]) {
    return adapters[effectiveEngine]!;
  }

  let adapter: AnimationAdapter;

  switch (effectiveEngine) {
    case "waapi":
      adapter = WaapiAdapter;
      break;
    case "css":
      adapter = CSSAdapter;
      break;
    default:
      adapter = NoopAdapter;
  }

  adapters[effectiveEngine] = adapter;
  adapterVersion[effectiveEngine]++;

  if (engine !== effectiveEngine) {
    adapters[engine] = adapter;
  }

  return adapter;
}

export function getAdapterVersion(engine: AnimationAdapterConfig["engine"]): number {
  return adapterVersion[engine];
}

export type AnimationRuntime = ReturnType<typeof createAnimationRuntime>;

/** Instance adapter registry for one grid. Register optional adapters (GSAP) here instead of the global `registerAdapter`. */
export function createAnimationRuntime() {
  const instanceAdapters = new Map<AnimationEngine, AnimationAdapter>();

  const resolveBuiltIn = (engine: AnimationEngine): AnimationAdapter => {
    if (engine === "none") return NoopAdapter;
    if (engine === "css") return CSSAdapter;
    if (engine === "gsap") {
      return instanceAdapters.get("gsap") ?? WaapiAdapter;
    }
    return WaapiAdapter;
  };

  return {
    register(adapter: AnimationAdapter) {
      instanceAdapters.set(adapter.name, adapter);
    },
    getAdapter(engine: AnimationAdapterConfig["engine"]): AnimationAdapter {
      const requested = engine ?? "waapi";
      if (instanceAdapters.has(requested)) {
        return instanceAdapters.get(requested)!;
      }
      const effective = resolveAnimationEngine(requested, true);
      if (instanceAdapters.has(effective)) {
        return instanceAdapters.get(effective)!;
      }
      const adapter = resolveBuiltIn(effective);
      instanceAdapters.set(effective, adapter);
      return adapter;
    },
    dispose() {
      instanceAdapters.clear();
    },
  };
}

// No-op adapter for when animations are disabled
const NoopAdapter: AnimationAdapter = {
  name: "none",

  animate(_target, _props, _options) {
    return {
      stop: () => {},
      finished: Promise.resolve(),
    };
  },

  set(target, props) {
    const element =
      typeof target === "string" ? (document.querySelector(target) as HTMLElement) : target;

    if (!element) return;

    if (props.x !== undefined || props.y !== undefined) {
      const currentTransform = element.style.transform || "";
      const translateMatch = currentTransform.match(/translate\(([^,]+)(?:,\s*([^)]+))?\)/);
      const currentX = translateMatch ? parseFloat(translateMatch[1]) || 0 : 0;
      const currentY = translateMatch ? parseFloat(translateMatch[2] || "0") || 0 : 0;

      const newX = props.x ?? currentX;
      const newY = props.y ?? currentY;
      element.style.transform = `translate(${newX}px, ${newY}px)`;
    }

    if (props.width !== undefined) element.style.width = `${props.width}px`;
    if (props.height !== undefined) element.style.height = `${props.height}px`;
    if (props.left !== undefined) element.style.left = `${props.left}px`;
    if (props.top !== undefined) element.style.top = `${props.top}px`;
  },

  kill(_target) {
    // No-op
  },

  prefersReducedMotion() {
    return false;
  },
};

export * from "./types";
