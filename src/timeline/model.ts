/**
 * Small checks shared by `validateTimeline` and `compileTimeline`. Kept apart from
 * `validate.ts` so compiling does not bundle the diagnostic messages.
 */

import { resolveBreakpointKey, sortBreakpointsDescending } from "../utils/breakpoints";
import type { TimelineBreakpoint, TimelineLayoutItem } from "./types";

const NUM = "\\s*(-?\\d*\\.?\\d+(?:e-?\\d+)?)\\s*";
/** `cubic-bezier(x1, y1, x2, y2)`; groups 1–4 are the numbers. */
export const CUBIC_BEZIER = /* @__PURE__ */ new RegExp(`^cubic-bezier\\(${NUM},${NUM},${NUM},${NUM}\\)$`, "i");
const STEPS = /^steps\(\s*[1-9]\d*\s*(,\s*(jump-start|jump-end|jump-none|jump-both|start|end)\s*)?\)$/;
const POWER = /^power[1-4]\.(in|out|inOut)$/;
// Only characters a linear() can hold: safe inside a CSS declaration. validateTimeline also parses it.
const LINEAR = /^linear\([\d\s.,%e+-]*\)$/i;
const NAMES = ["linear", "none", "power0", "ease", "ease-in", "ease-out", "ease-in-out", "bounce", "spring"];

/**
 * True for an easing string the timeline accepts. Anything else could carry text
 * out of a CSS declaration in an export, so the compiler refuses it too.
 */
export const isEasingName = (value: string) =>
  NAMES.includes(value) ||
  POWER.test(value) ||
  CUBIC_BEZIER.test(value) ||
  STEPS.test(value) ||
  LINEAR.test(value);

/** Same box and layer, or both hidden (missing). */
export const sameItem = (a?: TimelineLayoutItem, b?: TimelineLayoutItem) =>
  a === b ||
  (!!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h && (a.z ?? 0) === (b.z ?? 0));

/** Layout items of a step by tile id. */
export const itemsById = (layout: TimelineLayoutItem[]) => new Map(layout.map((item) => [item.i, item]));

/** Breakpoint names, widest first. */
export const breakpointNames = (breakpoints: Record<string, TimelineBreakpoint> = {}) =>
  sortBreakpointsDescending(Object.fromEntries(Object.entries(breakpoints).map(([name, { minWidth }]) => [name, minWidth])));

/** `"layout"` or `"layouts.<name>"`: where a step's layout comes from at a breakpoint. */
export const sourceOf = (key: string) => (key ? `layouts.${key}` : "layout");

type Steps = {
  steps: { layout: TimelineLayoutItem[]; layouts?: Record<string, TimelineLayoutItem[]> }[];
  breakpoints?: Record<string, TimelineBreakpoint>;
};

/**
 * The layouts a timeline can show: `layout` (name `""`), then each breakpoint widest
 * first. A step shows, at a breakpoint, its own `layouts[name]`, else the closest
 * larger breakpoint's, else `layout`, which sits above every breakpoint (the engine
 * rule). Per step: the source key (a name, or `""` for `layout`), the items, and the
 * items by tile id.
 */
export function timelineViews(doc: Steps) {
  const names = breakpointNames(doc.breakpoints);
  return ["", ...names].map((name) => {
    const keys = doc.steps.map((step) => resolveBreakpointKey({ ...step.layouts, "": step.layout }, name, ["", ...names])!);
    const lists = doc.steps.map((step, index) => (keys[index] ? step.layouts![keys[index]] : step.layout));
    return { name, keys, lists, layouts: lists.map(itemsById) };
  });
}

/** Per view, whether tile `tile` changes in step `index` (> 0). Timing counts a tile that changes in any view. */
export const changesIn = (views: ReturnType<typeof timelineViews>, index: number, tile: string) =>
  views.map(({ layouts }) => !sameItem(layouts[index - 1].get(tile), layouts[index].get(tile)));
