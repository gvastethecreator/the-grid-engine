/**
 * Grid Engine - GSAP Animation Adapter
 *
 * Uses GSAP (GreenSock Animation Platform) for high-performance animations.
 * Supports elastic/spring-like easing, Draggable, and precise animation control.
 *
 * @see https://gsap.com
 * Note: `gsap` is an optional peer dependency of the-grid-engine.
 * Install: pnpm add gsap @gsap/react
 *
 * This adapter is intentionally NOT re-exported from the main `animation/index.ts`
 * to avoid bundling GSAP when unused. Import directly:
 *   import { GSAPAdapter } from "the-grid-engine/gsap"
 * Then register it once before using the "gsap" engine:
 *   import { registerAdapter } from "the-grid-engine"
 *   registerAdapter(GSAPAdapter)
 */

import gsap from "gsap";

import { mapEasingToGsap } from "./easing-model";
import { readReducedMotionPreference } from "./motion-policy";
import { getCurrentTranslate } from "./transform-utils";
import type { AnimationAdapter, AnimationController } from "./types";

type BoxKey = "width" | "height" | "left" | "top";

const BOX_KEYS: readonly BoxKey[] = ["width", "height", "left", "top"];

/**
 * Tween timing for GSAP. `"spring"` uses the same baked curve as WAAPI and CSS
 * (as an ease function) and keeps the caller's duration.
 */
export function resolveGsapTweenConfig(
  options: {
    damping?: number;
    duration?: number;
    easing?: string;
    mass?: number;
    stiffness?: number;
  } = {},
) {
  const durationMs = Math.max(0, options.duration ?? 300);
  const { stiffness, damping, mass } = options;
  return {
    durationSec: durationMs / 1000,
    ease: mapEasingToGsap(options.easing ?? "spring", { stiffness, damping, mass }),
  };
}

function readDomBoxValue(element: HTMLElement, key: BoxKey): number {
  const inline = element.style[key];
  if (inline.endsWith("px")) {
    const value = Number.parseFloat(inline);
    if (Number.isFinite(value)) return value;
  }
  switch (key) {
    case "width":
      return element.offsetWidth;
    case "height":
      return element.offsetHeight;
    case "left":
      return element.offsetLeft;
    case "top":
      return element.offsetTop;
  }
}

function readTweenValue(element: HTMLElement, key: "x" | "y" | BoxKey): number | undefined {
  const value = Number(gsap.getProperty(element, key));
  return Number.isFinite(value) ? value : undefined;
}

/**
 * Normalise GSAP's final transform state so that `getCurrentTranslate()` can
 * read the position back from the inline style.
 *
 * Instead of `clearProps` (which wipes GSAP's internal cache and causes
 * flicker on the next animation), we use `gsap.set` to write the canonical
 * x/y values — GSAP will compose the inline `transform` accordingly and keep
 * its internal cache in sync for the next `fromTo()` call.
 */
function commitFinalTransform(element: HTMLElement, finalX: number, finalY: number): void {
  gsap.set(element, { x: finalX, y: finalY });
}

/** Optional GSAP adapter (needs `gsap` installed). Register it on a runtime and use `animationEngine="gsap"`. */
export const GSAPAdapter: AnimationAdapter = {
  name: "gsap",

  init() {
    // GSAP is synchronous and ready immediately.
  },

  animate(target, props, options = {}) {
    const element =
      typeof target === "string" ? (document.querySelector(target) as HTMLElement) : target;

    if (!element) {
      return { stop: () => {}, finished: Promise.resolve() };
    }

    const { from: fromOverride } = options;
    const duration = Math.max(0, options.duration ?? 300);
    const { durationSec, ease } = resolveGsapTweenConfig(options);

    // Retarget from where the tile is on screen: a tween in flight wins over
    // `from` (the caller's last target), which wins over the DOM. Read before
    // killing the tween.
    const inFlight = gsap.isTweening(element);
    const live = (key: "x" | "y" | BoxKey) =>
      inFlight ? readTweenValue(element, key) : undefined;

    const fromVars: gsap.TweenVars = {};
    const toVars: gsap.TweenVars = {
      duration: durationSec,
      ease,
      overwrite: true,
    };

    let hasTransform = false;
    let finalX: number | undefined;
    let finalY: number | undefined;

    if (props.x !== undefined || props.y !== undefined) {
      const current = getCurrentTranslate(element);
      const fromX = live("x") ?? fromOverride?.x ?? current.x;
      const fromY = live("y") ?? fromOverride?.y ?? current.y;
      finalX = props.x ?? fromX;
      finalY = props.y ?? fromY;
      hasTransform = true;
      if (fromX !== finalX || fromY !== finalY) {
        fromVars.x = fromX;
        fromVars.y = fromY;
        toVars.x = finalX;
        toVars.y = finalY;
      }
    }

    // Only tween box properties that change: width/height run layout every frame.
    for (const key of BOX_KEYS) {
      const next = props[key];
      if (next === undefined) continue;
      const start = live(key) ?? fromOverride?.[key] ?? readDomBoxValue(element, key);
      if (start !== next) {
        fromVars[key] = start;
        toVars[key] = next;
      }
    }

    gsap.killTweensOf(element);

    const commitFinalState = () => {
      if (hasTransform && finalX !== undefined && finalY !== undefined) {
        commitFinalTransform(element, finalX, finalY);
      }
      if (props.width !== undefined) element.style.width = `${props.width}px`;
      if (props.height !== undefined) element.style.height = `${props.height}px`;
      if (props.left !== undefined) element.style.left = `${props.left}px`;
      if (props.top !== undefined) element.style.top = `${props.top}px`;
    };

    const animatableKeys = Object.keys(toVars).filter(
      (k) => k !== "duration" && k !== "ease" && k !== "overwrite",
    );
    if (duration <= 0 || animatableKeys.length === 0) {
      commitFinalState();
      return { stop: () => {}, finished: Promise.resolve() };
    }

    let resolveFinished!: () => void;
    const finished = new Promise<void>((resolve) => {
      resolveFinished = resolve;
    });

    toVars.onComplete = () => {
      commitFinalState();
      resolveFinished();
    };
    // A newer animate() or kill() interrupts this tween; settle the promise.
    toVars.onInterrupt = () => resolveFinished();

    const tween = gsap.fromTo(element, fromVars, toVars);

    const controller: AnimationController = {
      stop: () => {
        tween.kill();
        // Jump to final state on stop (same as WAAPI adapter behaviour)
        commitFinalState();
        resolveFinished();
      },
      finished,
    };

    return controller;
  },
  set(target, props) {
    const element =
      typeof target === "string" ? (document.querySelector(target) as HTMLElement) : target;

    if (!element) return;

    gsap.killTweensOf(element);

    if (props.x !== undefined || props.y !== undefined) {
      const { x: currentX, y: currentY } = getCurrentTranslate(element);
      const finalX = props.x ?? currentX;
      const finalY = props.y ?? currentY;
      // Use gsap.set so the internal cache stays in sync for future fromTo calls
      gsap.set(element, { x: finalX, y: finalY });
    }

    if (props.width !== undefined) element.style.width = `${props.width}px`;
    if (props.height !== undefined) element.style.height = `${props.height}px`;
    if (props.left !== undefined) element.style.left = `${props.left}px`;
    if (props.top !== undefined) element.style.top = `${props.top}px`;
  },

  kill(target) {
    const element =
      typeof target === "string" ? (document.querySelector(target) as HTMLElement) : target;

    if (!element) return;
    gsap.killTweensOf(element);
  },

  // Grids decide reduced motion in their motion policy and pass duration 0;
  // this is for direct callers of the adapter.
  prefersReducedMotion: readReducedMotionPreference,
};
