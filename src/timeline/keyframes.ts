import { createGridGeometry, type GridLinearLength } from "../utils/grid-geometry";
import { compileTimeline } from "./compile";
import type { CompiledTimeline, TimelineDocument, TimelineKey } from "./types";

/** A document, or one `compileTimeline` already compiled. */
export type TimelineInput = TimelineDocument | CompiledTimeline;

export const toCompiled = (input: TimelineInput): CompiledTimeline =>
  "tracks" in input ? input : compileTimeline(input);

/**
 * Stand-in for a `linear()` easing (baked springs) where the browser cannot parse it:
 * a fast ease-out without the overshoot.
 */
export const LINEAR_FALLBACK = "cubic-bezier(0.22, 1, 0.36, 1)";

/** The key in effect at `time` (the later one of a jump pair). Exact at rest, like a step's `reached` time. */
export const keyAt = (keys: TimelineKey[], time: number) => keys.filter((key) => key.time <= time).pop() ?? keys[0];

/**
 * How a track becomes CSS: `"px"` moves tiles with `transform` and px sizes for
 * one stage width (rebuild on resize); `"linear"` writes `left`/`width` as
 * `calc(% + px)`, which fits any width, like the HTML export.
 */
export type TimelineUnits = "px" | "linear";

/** A number for CSS: at most 3 decimals, no `-0`. */
export const cssNumber = (value: number) => String(Math.round(value * 1000) / 1000 || 0);

/** `percent% + px` as a CSS length. */
export const cssLinear = ({ percent, px }: GridLinearLength) =>
  percent === 0
    ? `${cssNumber(px)}px`
    : px === 0
      ? `${cssNumber(percent)}%`
      : `calc(${cssNumber(percent)}% ${px < 0 ? "-" : "+"} ${cssNumber(Math.abs(px))}px)`;

/**
 * WAAPI keyframes for one compiled track. `width` is the stage width in px and is
 * only read for `"px"` units. Offsets run from 0 to 1; two equal offsets are a jump.
 */
export function timelineKeyframes(
  compiled: CompiledTimeline,
  keys: TimelineKey[],
  units: TimelineUnits,
  width = 0,
): Keyframe[] {
  const grid = createGridGeometry({ ...compiled.geometry, width });
  return keys.map((key) => {
    const frame: Keyframe = {
      offset: key.time / compiled.duration,
      easing: key.easing,
      opacity: key.opacity,
      zIndex: String(key.z),
    };
    if (units === "px") {
      const rect = grid.itemRect(key);
      frame.transform = `translate(${rect.left}px, ${rect.top}px) scale(${key.scale})`;
      frame.width = `${rect.width}px`;
      frame.height = `${rect.height}px`;
    } else {
      const rect = grid.itemLinearRect(key);
      frame.left = cssLinear(rect.left);
      frame.top = `${cssNumber(rect.top)}px`;
      frame.width = cssLinear(rect.width);
      frame.height = `${cssNumber(rect.height)}px`;
      frame.transform = `scale(${key.scale})`;
    }
    return frame;
  });
}
