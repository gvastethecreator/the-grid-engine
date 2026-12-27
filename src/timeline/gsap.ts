/**
 * `the-grid-engine/timeline/gsap`: a GSAP driver for `createTimelinePlayer`. Needs the
 * optional `gsap` peer; `the-grid-engine/timeline` itself never imports GSAP.
 */
import gsap from "gsap";

import { parseLinearEasing, type EaseFunction } from "../animation/easing-model";
import type { TimelineDriver, TimelineTrackTiming } from "./player";

type Vars = Record<string, string | number>;

const LENGTHS = ["left", "top", "width", "height"] as const;
const CLEAR = "transform,translate,rotate,scale,opacity,zIndex,left,top,width,height";
// Write now (not at the end of the tick) and keep subpixels like WAAPI (GSAP rounds px by default).
const EXACT = { lazy: false, autoRound: false };
const TRANSFORM = /^(?:translate\(([^,]+),([^)]+)\))?\s*(?:scale\(([^)]+)\))?$/;
const BEZIER: Record<string, number[]> = {
  ease: [0.25, 0.1, 0.25, 1],
  "ease-in": [0.42, 0, 1, 1],
  "ease-out": [0, 0, 0.58, 1],
  "ease-in-out": [0.42, 0, 0.58, 1],
};

/** CSS `cubic-bezier()` as an ease: Newton steps, then bisection where they stall. */
function cubicBezier(x1: number, y1: number, x2: number, y2: number): EaseFunction {
  const at = (t: number, p1: number, p2: number) => ((1 - 3 * p2 + 3 * p1) * t + 3 * p2 - 6 * p1) * t * t + 3 * p1 * t;
  const slope = (t: number) => 3 * (1 - 3 * x2 + 3 * x1) * t * t + 2 * (3 * x2 - 6 * x1) * t + 3 * x1;
  return (x) => {
    if (x <= 0 || x >= 1) return x <= 0 ? 0 : 1;
    let t = x;
    for (let i = 0; i < 8; i += 1) {
      const error = at(t, x1, x2) - x;
      if (Math.abs(error) < 1e-7) return at(t, y1, y2);
      const d = slope(t);
      if (Math.abs(d) < 1e-6) break;
      t -= error / d;
    }
    let low = 0;
    let high = 1;
    t = x;
    while (high - low > 1e-7) {
      if (at(t, x1, x2) < x) low = t;
      else high = t;
      t = (low + high) / 2;
    }
    return at(t, y1, y2);
  };
}

/** CSS `steps(n, position)` as an ease. */
function steps(count: number, position = "jump-end"): EaseFunction {
  const starts = /start|both/.test(position);
  const jumps = position === "jump-none" ? count - 1 : position === "jump-both" ? count + 1 : count;
  return (x) => Math.min(1, Math.max(0, (Math.floor(x * count) + (starts ? 1 : 0)) / jumps));
}

const eases = new Map<string, EaseFunction>();

/** The exact curve of a CSS easing (what WAAPI plays), as a GSAP ease. */
function cssEase(easing = "linear"): EaseFunction {
  const cached = eases.get(easing);
  if (cached) return cached;
  const args = easing.match(/\(([^)]*)\)/)?.[1].split(",").map((part) => part.trim()) ?? [];
  const ease =
    (easing.startsWith("linear(") && parseLinearEasing(easing)) ||
    (BEZIER[easing] && cubicBezier(...(BEZIER[easing] as [number, number, number, number]))) ||
    (easing.startsWith("cubic-bezier(") && cubicBezier(...(args.map(Number) as [number, number, number, number]))) ||
    (easing.startsWith("steps(") && steps(Number(args[0]), args[1])) ||
    ((x: number) => x);
  eases.set(easing, ease);
  return ease;
}

/** `P%`, `Xpx` or `calc(P% ± Xpx)` as `calc(P% + Xpx)`: one shape GSAP can interpolate. */
function asCalc(value: string) {
  const percent = value.match(/(-?[\d.]+)%/)?.[1] ?? 0;
  const px = value.match(/([+-]?)\s*([\d.]+)px/);
  return `calc(${percent}% + ${px ? (px[1] === "-" ? -px[2] : px[2]) : 0}px)`;
}

/** One keyframe as GSAP vars: the timeline's `translate() scale()` becomes x, y and scale. */
function toVars(frame: Keyframe, calc: Set<string>): Vars {
  const vars: Vars = {};
  if (frame.opacity != null) vars.opacity = Number(frame.opacity);
  if (frame.zIndex != null) vars.zIndex = Number(frame.zIndex);
  if (typeof frame.transform === "string") {
    const match = frame.transform.trim().match(TRANSFORM);
    if (match && (match[1] || match[3])) {
      if (match[1]) Object.assign(vars, { x: parseFloat(match[1]), y: parseFloat(match[2]) });
      if (match[3]) vars.scale = parseFloat(match[3]);
    } else vars.transform = frame.transform;
  }
  for (const key of LENGTHS) {
    const value = frame[key];
    if (value != null) vars[key] = calc.has(key) ? asCalc(String(value)) : String(value);
  }
  return vars;
}

/**
 * GSAP driver for {@link createTimelinePlayer}: each track is a paused `gsap.timeline`
 * with one tween per keyframe segment, eased with the segment's exact CSS curve
 * (a baked spring `linear()` included), so it draws the same frames as `waapiDriver`.
 * The tracks run on GSAP's ticker, so `gsap.globalTimeline` controls reach them.
 *
 * @example
 * import { createTimelinePlayer } from "the-grid-engine/timeline";
 * import { gsapDriver } from "the-grid-engine/timeline/gsap";
 * createTimelinePlayer(doc, stage, { driver: gsapDriver });
 */
export const gsapDriver: TimelineDriver = {
  createTrack(element, keyframes, initial) {
    let frames = keyframes;
    let timing: TimelineTrackTiming = { ...initial };
    let playing = false;
    let settled = true; // no promise yet: `arm` makes the first one
    let settle = () => {};
    let abort = (_reason: unknown) => {};
    let finished!: Promise<void>;
    let tl: gsap.core.Timeline | undefined;

    const arm = () => {
      if (!settled) return;
      settled = false;
      finished = new Promise<void>((resolve, reject) => {
        settle = () => {
          settled = true;
          resolve();
        };
        abort = reject;
      });
      finished.catch(() => {});
    };
    const onEnd = () => {
      if (playing) settle();
    };

    // Render forward from 0: GSAP renders tweens backwards when the playhead moves
    // back, so a jump (two keys at one time) would show its earlier key. WAAPI shows
    // the later one, and a looping clock shows a whole lap as the start, not the end.
    const render = (ms: number) => {
      if (!tl) return;
      const lap = timing.duration / 1000;
      const sec = Math.max(0, ms) / 1000;
      tl.totalTime(0, true);
      tl.totalTime(timing.loop && sec > 0 && sec % lap === 0 ? sec + 1e-6 : sec);
    };

    const build = () => {
      const time = tl ? tl.totalTime() * 1000 : 0;
      tl?.kill();
      const lap = timing.duration / 1000;
      tl = gsap.timeline({ paused: true, repeat: timing.loop ? -1 : 0, onComplete: onEnd, onReverseComplete: onEnd });
      tl.timeScale(timing.rate);
      const calc = new Set(LENGTHS.filter((key) => frames.some((frame) => String(frame[key] ?? "").includes("%"))));
      const vars = frames.map((frame) => toVars(frame, calc));
      const at = (index: number) => (frames[index].offset ?? (frames.length > 1 ? index / (frames.length - 1) : 0)) * lap;
      for (let index = 0; index < frames.length - 1; index += 1) {
        const span = at(index + 1) - at(index);
        // A jump needs no tween: the next segment starts from its later key.
        if (span > 0) {
          tl.fromTo(element, vars[index], {
            ...vars[index + 1],
            duration: span,
            ease: cssEase(frames[index].easing),
            immediateRender: false,
            ...EXACT,
          }, at(index));
        }
      }
      // Keys that no tween ends on: all keys at 0 (set once), or a jump at the end.
      const last = frames.length - 1;
      if (last >= 0 && at(last) === 0) gsap.set(element, { ...vars[last], ...EXACT });
      else if (last > 0 && at(last) === at(last - 1)) tl.set(element, { ...vars[last], ...EXACT }, at(last));
      if (tl.duration() < lap) tl.set({}, {}, lap);
      // Init every tween (from the end back to the start), then render the kept time.
      tl.progress(1, true).progress(0, true);
      render(timing.loop ? time : Math.min(time, timing.duration));
      if (playing) tl.play();
    };

    arm();
    build();
    return {
      // Like WAAPI: playing at the end (or at 0 backwards) starts over.
      play() {
        if (!tl) return;
        const time = tl.totalTime() * 1000;
        if (!timing.loop && timing.rate > 0 && time >= timing.duration) render(0);
        if (!timing.loop && timing.rate < 0 && time <= 0) render(timing.duration);
        arm();
        playing = true;
        tl.play();
      },
      pause() {
        playing = false;
        tl?.pause();
      },
      get currentTime() {
        return tl ? tl.totalTime() * 1000 : 0;
      },
      seek(time) {
        if (timing.loop || time < timing.duration) arm();
        render(time);
      },
      setKeyframes(next) {
        frames = next;
        build();
      },
      setTiming(next) {
        timing = { ...next };
        if (timing.loop) arm();
        build();
      },
      get finished() {
        return finished;
      },
      cancel() {
        playing = false;
        tl?.kill();
        tl = undefined;
        if (!settled) abort(new DOMException("The track was cancelled", "AbortError"));
        gsap.set(element, { clearProps: CLEAR });
      },
    };
  },
};
