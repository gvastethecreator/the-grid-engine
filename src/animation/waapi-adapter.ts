/**
 * Grid Engine - WAAPI Animation Adapter
 *
 * Uses the Web Animations API (WAAPI) natively — zero external dependencies.
 */

import type { AnimationAdapter, AnimationController, AnimationTarget } from "./types";
import { getCurrentTranslate, getVisualTranslate } from "./transform-utils";
import { mapEasingToCss } from "./easing-model";
import { readReducedMotionPreference } from "./motion-policy";
import { applyAnimationTargetStyles, resolveAnimationElement } from "./target-style-model";

type BoxKey = "width" | "height" | "left" | "top";

const BOX_KEYS: readonly BoxKey[] = ["width", "height", "left", "top"];

const activeAnimations = new Map<HTMLElement, Animation>();

function isInFlight(animation: Animation): boolean {
  return animation.playState === "running" || animation.playState === "paused";
}

function cancelActive(element: HTMLElement): void {
  const animation = activeAnimations.get(element);
  if (!animation) return;
  activeAnimations.delete(element);
  animation.cancel();
}

/** Values the element shows right now, read while its animation is still applied. */
function readVisualValues(element: HTMLElement, props: AnimationTarget): AnimationTarget {
  const visual: AnimationTarget = {};
  if (props.x !== undefined || props.y !== undefined) {
    const { x, y } = getVisualTranslate(element);
    visual.x = x;
    visual.y = y;
  }
  const computed = window.getComputedStyle(element);
  for (const key of BOX_KEYS) {
    if (props[key] === undefined) continue;
    const value = Number.parseFloat(computed[key]);
    if (Number.isFinite(value)) visual[key] = value;
  }
  return visual;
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

export const WaapiAdapter: AnimationAdapter = {
  name: "waapi",

  init() {
    // No initialization needed — uses native Web Animations API
  },

  animate(target, props, options = {}) {
    const element = resolveAnimationElement(target);

    if (!element) {
      return { stop: () => {}, finished: Promise.resolve() };
    }

    const { duration = 300, easing = "spring", from: fromOverride, stiffness, damping, mass } =
      options;

    // Retarget from where the tile is on screen. An animation in flight wins over
    // `from` (the caller's last target) so a redirected push does not jump.
    const running = activeAnimations.get(element);
    const visual = running && isInFlight(running) ? readVisualValues(element, props) : null;
    cancelActive(element);

    const from: Keyframe = {};
    const to: Keyframe = {};

    if (props.x !== undefined || props.y !== undefined) {
      const current = getCurrentTranslate(element);
      const fromX = visual?.x ?? fromOverride?.x ?? current.x;
      const fromY = visual?.y ?? fromOverride?.y ?? current.y;
      const toX = props.x ?? fromX;
      const toY = props.y ?? fromY;
      if (fromX !== toX || fromY !== toY) {
        from.transform = `translate(${fromX}px, ${fromY}px)`;
        to.transform = `translate(${toX}px, ${toY}px)`;
      }
    }

    // Only keyframe box properties that change: width/height run layout every frame.
    for (const key of BOX_KEYS) {
      const next = props[key];
      if (next === undefined) continue;
      const start = visual?.[key] ?? fromOverride?.[key] ?? readDomBoxValue(element, key);
      if (start !== next) {
        from[key] = `${start}px`;
        to[key] = `${next}px`;
      }
    }

    if (typeof element.animate !== "function" || duration <= 0 || Object.keys(to).length === 0) {
      applyAnimationTargetStyles(element, props);
      return { stop: () => {}, finished: Promise.resolve() };
    }

    const animation = element.animate([from, to], {
      duration,
      easing: mapEasingToCss(easing, { stiffness, damping, mass }),
      fill: "forwards",
    });

    activeAnimations.set(element, animation);

    const finished = animation.finished
      .then(() => {
        if (activeAnimations.get(element) !== animation) return;
        activeAnimations.delete(element);
        // Write the end state inline, then drop the fill so no finished
        // animation keeps overriding later inline styles.
        applyAnimationTargetStyles(element, props);
        animation.cancel();
      })
      .catch(() => {
        if (activeAnimations.get(element) === animation) activeAnimations.delete(element);
      });

    const controller: AnimationController = {
      stop: () => {
        if (activeAnimations.get(element) === animation) activeAnimations.delete(element);
        applyAnimationTargetStyles(element, props);
        animation.cancel();
      },
      finished,
    };

    return controller;
  },

  set(target, props) {
    const element = resolveAnimationElement(target);
    if (!element) return;

    cancelActive(element);
    applyAnimationTargetStyles(element, props);
  },

  kill(target) {
    const element = resolveAnimationElement(target);
    if (!element) return;

    cancelActive(element);
  },

  // Grids decide reduced motion in their motion policy and pass duration 0;
  // this is for direct callers of the adapter.
  prefersReducedMotion: readReducedMotionPreference,
};
