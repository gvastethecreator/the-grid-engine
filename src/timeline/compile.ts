import { bakeSpring, mapEasingToCss } from "../animation/easing-model";
import { MOTION_TOKENS } from "../animation/motion-policy";
import { createGridGeometry, resolveGridPadding } from "../utils/grid-geometry";
import { changesIn, isEasingName, timelineViews } from "./model";
import {
  TIMELINE_FORMAT,
  TIMELINE_PRESENCE_SCALE,
  TIMELINE_VERSION,
  TimelineError,
  type CompiledTimeline,
  type CompiledTimelineStep,
  type TimelineDocument,
  type TimelineEasing,
  type TimelineKey,
  type TimelineLayoutItem,
  type TimelinePresence,
  type TimelineSpring,
  type TimelineStep,
} from "./types";

type State = Omit<TimelineKey, "time" | "easing">;

/** Default step duration in ms: the `--grid-engine-duration-reflow` token. */
const DEFAULT_DURATION = MOTION_TOKENS.durationReflow;
/** Default step easing: the `--grid-engine-ease-in-out` token. */
const DEFAULT_EASING = MOTION_TOKENS.easeInOut;
/** Keys closer than this (ms) are the same instant. */
const SAME_TIME = 0.5;

const state = (item: TimelineLayoutItem, opacity: number, scale = 1): State => ({
  x: item.x,
  y: item.y,
  w: item.w,
  h: item.h,
  z: item.z ?? 0,
  opacity,
  scale,
});

const sameState = (a: State, b: State) =>
  a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h && a.z === b.z && a.opacity === b.opacity && a.scale === b.scale;

const hidden = (from: State, presence: TimelinePresence): State => ({
  ...from,
  opacity: 0,
  scale: presence === "scale" ? TIMELINE_PRESENCE_SCALE : 1,
});

const fail = (path: string, message: string): never => {
  throw new TimelineError([{ severity: "error", code: "invalid", path, message, fix: "Run validateTimeline for every problem and its fix" }]);
};

/** CSS easing and, for a spring, its settle time. */
function resolveEasing(easing: TimelineEasing, path: string): { css: string; duration?: number } {
  const spring: TimelineSpring | null = easing === "spring" ? { type: "spring" } : typeof easing === "object" ? easing : null;
  if (!spring) {
    if (typeof easing !== "string" || !isEasingName(easing)) fail(path, `Unknown easing ${JSON.stringify(easing)}`);
    return { css: mapEasingToCss(easing as string) };
  }
  const baked = bakeSpring(spring);
  return { css: baked.easing, duration: baked.duration };
}

/**
 * Timing of one changing tile in a step: delay (override, else stagger times its
 * order among the changing tiles), duration (override, else a spring's settle time,
 * else the step duration) and easing. Shared with `describeTimeline`.
 */
export function tileTiming(step: TimelineStep, tile: string, order: number, path: string) {
  const override = step.overrides?.[tile] ?? {};
  const source = override.easing ?? step.easing ?? DEFAULT_EASING;
  const easing = resolveEasing(source, path);
  return {
    override,
    source,
    easing,
    delay: override.delay ?? (step.stagger ?? 0) * order,
    duration: override.duration ?? easing.duration ?? step.duration ?? DEFAULT_DURATION,
  };
}

/** Merge keys of the same instant: equal states collapse, different states stay as a jump pair. */
function normalizeTrack(keys: TimelineKey[], duration: number): TimelineKey[] {
  const out: TimelineKey[] = [];
  for (const key of keys) {
    const last = out[out.length - 1];
    if (last && key.time - last.time < SAME_TIME) {
      key.time = last.time;
      const before = out[out.length - 2];
      const pair = before !== undefined && before.time === last.time;
      if (sameState(last, key)) {
        out[out.length - 1] = key;
      } else if (pair && sameState(before, key)) {
        out.pop();
        out[out.length - 1] = key;
      } else if (pair) {
        out[out.length - 1] = key;
      } else {
        last.easing = "linear";
        out.push(key);
      }
      continue;
    }
    out.push(key);
  }
  const last = out[out.length - 1];
  if (last.time < duration) out.push({ ...last, time: duration, easing: "linear" });
  out[out.length - 1].easing = "linear";
  // A key between two equal states at other times holds nothing.
  return out.filter(
    (key, index) =>
      index === 0 ||
      index === out.length - 1 ||
      !(sameState(out[index - 1], key) && sameState(key, out[index + 1]) && out[index - 1].time !== key.time && key.time !== out[index + 1].time),
  );
}

/**
 * Compile a timeline into one keyframe track per tile over the whole duration.
 * Pure and cheap; the result is not meant to be stored. Pass a document that
 * `validateTimeline` accepts: compiling checks only what keeps the output safe (format,
 * version, easings, every tile shown once) and throws `TimelineError` for that.
 *
 * Timing: the first step only holds. Each later step starts when the previous hold
 * ends; a tile that changes starts after its delay (override `delay`, else `stagger`
 * times its index among the changing tiles) and runs for its duration (override,
 * else a spring's settle time, else the step duration). The step layout is reached
 * when the last tile ends, then the step holds. Tiles that do not change get no keys.
 *
 * With `breakpoints`, `breakpoints` in the result holds one set of tracks per
 * breakpoint on the same clock: a tile that changes at any breakpoint takes its
 * stagger slot and its time at every one, so a player can switch sets and keep the time.
 */
export function compileTimeline(doc: TimelineDocument): CompiledTimeline {
  if (doc.format !== TIMELINE_FORMAT || doc.version !== TIMELINE_VERSION) {
    fail("version", `Expected a ${TIMELINE_FORMAT} document, version ${TIMELINE_VERSION}`);
  }

  const geometry = {
    ...doc.geometry,
    containerPadding: resolveGridPadding(doc.geometry.margin, doc.geometry.containerPadding),
  };
  const grid = createGridGeometry({ ...geometry, width: 0 });
  const views = timelineViews(doc);
  const shown = new Set(views.flatMap(({ lists }) => lists.flat().map((item) => item.i)));
  doc.tiles.forEach(({ id }, index) => shown.has(id) || fail(`tiles[${index}]`, `Tile "${id}" is in no step layout`));

  let steps: CompiledTimelineStep[] = [];
  let duration = 1;
  // One set of tracks per view. Timing counts the tiles that change in any view, so
  // every view gets the same step times.
  const compileView = ({ name, lists, layouts }: (typeof views)[number], view: number) => {
    // Per tile and step: the visible box, or hidden at the last box shown (the first one
    // before it appears; a corner cell when this view never shows the tile).
    const states = doc.tiles.map((tile) => {
      const items = layouts.map((layout) => layout.get(tile.id));
      let last = items.find(Boolean) ?? { i: tile.id, x: 0, y: 0, w: 1, h: 1 };
      return items.map((item) => {
        if (item) last = item;
        return state(last, item ? 1 : 0);
      });
    });
    const tracks: TimelineKey[][] = states.map((tileStates) => [{ time: 0, ...tileStates[0], easing: "linear" }]);

    steps = [];
    let cursor = 0;
    doc.steps.forEach((step, index) => {
      const start = cursor;
      let span = 0;
      let order = 0;
      if (index > 0) {
        doc.tiles.forEach((tile, tileIndex) => {
          const changes = changesIn(views, index, tile.id);
          if (!changes.includes(true)) return;
          const { override, easing, delay, duration } = tileTiming(step, tile.id, order, `steps[${index}]`);
          order += 1;
          span = Math.max(span, delay + duration);
          if (!changes[view]) return;
          const from = start + delay;
          const to = from + duration;
          const prev = states[tileIndex][index - 1];
          const next = states[tileIndex][index];
          const track = tracks[tileIndex];
          const push = (time: number, value: State, css = "linear") => track.push({ time, ...value, easing: css });

          if (prev.opacity && next.opacity) {
            push(from, prev, easing.css);
            push(to, next);
          } else if (next.opacity) {
            const presence = override.enter ?? step.enter ?? "fade";
            push(from, prev);
            if (presence === "none") {
              push(from, next);
            } else {
              push(from, hidden(next, presence), easing.css);
              push(to, next);
            }
          } else {
            const presence = override.exit ?? step.exit ?? "fade";
            if (presence === "none") {
              push(to, prev);
              push(to, next);
            } else {
              push(from, prev, easing.css);
              push(to, hidden(prev, presence));
            }
          }
        });
      }
      const reached = start + span;
      cursor = reached + (step.hold ?? 0);
      steps.push({ id: step.id, label: step.label ?? step.id, start, reached, end: cursor });
    });

    duration = Math.max(1, cursor);
    const breakpoint = doc.breakpoints?.[name];
    return {
      name,
      minWidth: breakpoint?.minWidth ?? 0,
      geometry: { ...geometry, cols: breakpoint?.cols ?? geometry.cols },
      height: Math.max(...lists.map((list) => grid.containerHeight(list))),
      tracks: doc.tiles.map((tile, index) => ({ tile: tile.id, keys: normalizeTrack(tracks[index], duration) })),
    };
  };
  const [base, ...breakpoints] = views.map(compileView);

  return {
    document: doc,
    geometry,
    duration,
    loop: doc.loop ?? false,
    poster: doc.poster === undefined ? doc.steps.length - 1 : doc.steps.findIndex((step) => step.id === doc.poster),
    height: base.height,
    steps,
    tracks: base.tracks,
    breakpoints,
  };
}
