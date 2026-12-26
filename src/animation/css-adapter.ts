/**
 * Grid Engine - CSS Transition Animation Adapter
 *
 * Lightweight adapter that uses native CSS transitions.
 */

import type { AnimationAdapter, AnimationTarget } from "./types";
import { mapEasingToCss } from "./easing-model";
import { readReducedMotionPreference } from "./motion-policy";
import { applyAnimationTargetStyles, resolveAnimationElement } from "./target-style-model";

const activeTransitions = new Map<HTMLElement, () => void>();

function transitionPropertiesFor(props: AnimationTarget): string[] {
  const properties: string[] = [];
  if (props.x !== undefined || props.y !== undefined) properties.push("transform");
  for (const key of ["left", "top", "width", "height"] as const) {
    if (props[key] !== undefined) properties.push(key);
  }
  return properties;
}

function clearTransition(element: HTMLElement): void {
  const cleanup = activeTransitions.get(element);
  if (cleanup) {
    cleanup();
    activeTransitions.delete(element);
  }
}

export const CSSAdapter: AnimationAdapter = {
  name: "css",

  init() {
    // No initialization needed for CSS transitions
  },

  animate(target, props, options = {}) {
    const element = resolveAnimationElement(target);
    if (!element) {
      return { stop: () => {}, finished: Promise.resolve() };
    }

    const { duration = 300, easing = "ease", stiffness, damping, mass } = options;

    // A running transition is not cancelled here: the browser starts the next
    // one from the in-flight value, so a redirected push does not jump.
    clearTransition(element);

    const transitionProperties = transitionPropertiesFor(props);

    if (duration <= 0 || transitionProperties.length === 0) {
      applyAnimationTargetStyles(element, props);
      return { stop: () => {}, finished: Promise.resolve() };
    }

    const previousTransition = element.style.transition;
    const timing = `${duration}ms ${mapEasingToCss(easing, { stiffness, damping, mass })}`;
    const transition = transitionProperties.map((property) => `${property} ${timing}`).join(", ");

    element.style.transition = transition;

    const finished = new Promise<void>((resolve) => {
      let settled = false;
      let applyFrameId: number | null = null;

      const cleanup = () => {
        if (settled) return;
        settled = true;
        if (applyFrameId !== null) {
          cancelAnimationFrame(applyFrameId);
          applyFrameId = null;
        }
        element.removeEventListener("transitionend", onTransitionEnd);
        element.style.transition = previousTransition;
        activeTransitions.delete(element);
        resolve();
      };

      const onTransitionEnd = (event: TransitionEvent) => {
        if (event.target !== element) return;
        if (!transitionProperties.includes(event.propertyName)) return;
        cleanup();
      };

      const timeoutId = window.setTimeout(cleanup, duration + 40);
      const cleanupWithTimeout = () => {
        window.clearTimeout(timeoutId);
        cleanup();
      };

      element.addEventListener("transitionend", onTransitionEnd);
      activeTransitions.set(element, cleanupWithTimeout);

      applyFrameId = requestAnimationFrame(() => {
        applyFrameId = null;
        if (settled) return;
        applyAnimationTargetStyles(element, props);
      });
    });

    return {
      stop: () => {
        clearTransition(element);
        applyAnimationTargetStyles(element, props);
      },
      finished,
    };
  },

  set(target, props) {
    const element = resolveAnimationElement(target);
    if (!element) return;

    clearTransition(element);
    applyAnimationTargetStyles(element, props);
  },

  kill(target) {
    const element = resolveAnimationElement(target);
    if (!element) return;
    clearTransition(element);
  },

  // Grids decide reduced motion in their motion policy and pass duration 0;
  // this is for direct callers of the adapter.
  prefersReducedMotion: readReducedMotionPreference,
};
