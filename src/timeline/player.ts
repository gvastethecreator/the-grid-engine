import { createReducedMotionSource } from "../animation/motion-policy";
import { resolveBreakpoint } from "../utils/breakpoints";
import { LINEAR_FALLBACK, timelineKeyframes, toCompiled, type TimelineInput, type TimelineUnits } from "./keyframes";
import { isUnsafeUrl } from "./sanitize";
import type { CompiledTimeline, CompiledTimelineBreakpoint, TimelineTile } from "./types";

/** Timing shared by every track of a player: one clock for all tiles. */
export interface TimelineTrackTiming {
  /** Whole timeline length in ms. */
  duration: number;
  loop: boolean;
  /** Playback rate (1 is real time). */
  rate: number;
}

/** One tile's animation in a driver. Created paused at 0. */
export interface TimelineTrack {
  play(): void;
  pause(): void;
  /** Time in ms since the start. It keeps growing across loop iterations. */
  readonly currentTime: number;
  seek(time: number): void;
  setKeyframes(keyframes: Keyframe[]): void;
  setTiming(timing: TimelineTrackTiming): void;
  /** Settles when the track ends (never while it loops). */
  readonly finished: Promise<unknown>;
  cancel(): void;
}

/** Runs keyframe tracks. `waapiDriver` is the default; a GSAP driver can fill the same shape. */
export interface TimelineDriver {
  createTrack(element: HTMLElement, keyframes: Keyframe[], timing: TimelineTrackTiming): TimelineTrack;
}

let linearSupport: boolean | undefined;

/** Replace `linear()` easings where the browser cannot parse them (WAAPI throws on them). */
const supported = (frames: Keyframe[]) => {
  linearSupport ??=
    typeof CSS === "undefined" || typeof CSS.supports !== "function" || CSS.supports("transition-timing-function", "linear(0, 1)");
  return linearSupport
    ? frames
    : frames.map((frame) => (frame.easing?.startsWith("linear(") ? { ...frame, easing: LINEAR_FALLBACK } : frame));
};

/** Label in `<strong>`, then text in `<span>` or an `<img>`: the export markup without HTML content. */
function renderPlain(tile: TimelineTile, element: HTMLElement) {
  const add = (tag: string, props: object) => element.appendChild(Object.assign(document.createElement(tag), props));
  const content = tile.content;
  add("strong", { textContent: tile.label ?? tile.id });
  if (content?.kind === "text") add("span", { textContent: content.text });
  if (content?.kind === "image" && !isUnsafeUrl(content.src)) add("img", { src: content.src, alt: content.alt });
}

/** Web Animations driver: one `element.animate` per tile, all with the full timeline duration. */
export const waapiDriver: TimelineDriver = {
  createTrack(element, keyframes, timing) {
    const options = ({ duration, loop }: TimelineTrackTiming) => ({ duration, iterations: loop ? Infinity : 1 });
    const animation = element.animate(supported(keyframes), { ...options(timing), fill: "both" });
    animation.pause();
    animation.currentTime = 0;
    animation.playbackRate = timing.rate;
    return {
      play: () => animation.play(),
      pause: () => animation.pause(),
      get currentTime() {
        return Number(animation.currentTime ?? 0);
      },
      seek: (time) => {
        animation.currentTime = time;
      },
      setKeyframes: (frames) => (animation.effect as KeyframeEffect).setKeyframes(supported(frames)),
      setTiming: (next) => {
        animation.effect?.updateTiming(options(next));
        animation.playbackRate = next.rate;
      },
      get finished() {
        return animation.finished;
      },
      cancel: () => animation.cancel(),
    };
  },
};

/** Options of {@link createTimelinePlayer}. */
export interface TimelinePlayerOptions {
  /** Default {@link waapiDriver}. */
  driver?: TimelineDriver;
  /**
   * `"px"` (default) animates `transform` and px sizes and rebuilds the keyframes when
   * the stage resizes; `"linear"` animates `left`/`width` as `calc(% + px)`, like the
   * HTML export, and only rebuilds them when the breakpoint changes.
   */
  units?: TimelineUnits;
  /** Start playing (default true). Off under reduced motion. */
  autoplay?: boolean;
  /** Default the document's `loop`. */
  loop?: boolean;
  /** Playback rate (default 1). */
  rate?: number;
  /**
   * Show the poster step and do not autoplay. Default: `prefers-reduced-motion: reduce`,
   * read once. `play()` still plays on request.
   */
  reducedMotion?: boolean;
  /**
   * Fill each tile element. Default: the label, then the tile's text or image. HTML
   * content is left out; pass `renderTimelineTile` to render it sanitized.
   */
  renderTile?: (tile: TimelineTile, element: HTMLElement) => void;
}

/** Controls and state of a playing timeline. All tracks share one clock. */
export interface TimelinePlayer {
  readonly compiled: CompiledTimeline;
  /** Length in ms. */
  readonly duration: number;
  /** Position in ms, within `[0, duration]`. */
  readonly currentTime: number;
  readonly playing: boolean;
  /** Index of the step at `currentTime` (its transition or its hold). */
  readonly step: number;
  /** Name of the breakpoint the stage width selects, or undefined without breakpoints. */
  readonly breakpoint: string | undefined;
  /** Settles when a non-looping run ends. */
  readonly finished: Promise<void>;
  /** The tile elements, in `tiles` order. */
  readonly elements: HTMLElement[];
  play(): void;
  pause(): void;
  /** Jump to a time in ms (kept in `[0, duration]`). Keeps playing or paused. */
  seek(time: number): void;
  /** Jump to the moment step `index` reaches its layout. */
  seekStep(index: number): void;
  setLoop(loop: boolean): void;
  setRate(rate: number): void;
  /** Called with the step index when it changes, while playing and on seek. Returns the unsubscribe. */
  on(event: "step", listener: (step: number) => void): () => void;
  /** Stop, remove the tile elements and restore the stage style. */
  destroy(): void;
}

/**
 * Play a timeline in a stage element. The player adds one absolutely positioned
 * `div.tl-tile[data-tile]` per tile, sizes the stage to the tallest step, and runs all
 * tracks on one clock through the driver. Style the tiles with your own CSS. With
 * breakpoints, the stage width picks the breakpoint (like `ResponsiveGridEngine`), and
 * a resize across one swaps every track's keyframes and keeps the time.
 *
 * @example
 * const player = createTimelinePlayer(doc, document.querySelector("#stage")!);
 * player.seekStep(2);
 * player.play();
 */
export function createTimelinePlayer(
  input: TimelineInput,
  stage: HTMLElement,
  options: TimelinePlayerOptions = {},
): TimelinePlayer {
  const compiled = toCompiled(input);
  const { duration, steps } = compiled;
  const { driver = waapiDriver, units = "px", renderTile = renderPlain } = options;
  const preference = options.reducedMotion === undefined ? createReducedMotionSource() : null;
  const timing: TimelineTrackTiming = { duration, loop: options.loop ?? compiled.loop, rate: options.rate ?? 1 };
  const stageStyle = stage.style.cssText;
  if (getComputedStyle(stage).position === "static") stage.style.position = "relative";

  const elements = compiled.document.tiles.map((tile) => {
    const element = document.createElement("div");
    element.className = "tl-tile";
    element.dataset.tile = tile.id;
    element.style.cssText = "position:absolute;left:0;top:0;box-sizing:border-box";
    element.style.background = tile.style?.background ?? "";
    element.style.color = tile.style?.color ?? "";
    renderTile(tile, element);
    stage.append(element);
    return element;
  });

  const widths = Object.fromEntries(compiled.breakpoints.map(({ name, minWidth }) => [name, minWidth]));
  let width = stage.clientWidth;
  let view: CompiledTimelineBreakpoint | undefined;
  let source = compiled;
  /** Select the breakpoint of the stage width and size the stage. True when it changed. */
  const fit = () => {
    const next = compiled.breakpoints.find(({ name }) => name === resolveBreakpoint(width, widths));
    const changed = next !== view;
    view = next;
    source = next ? { ...compiled, ...next } : compiled;
    stage.style.height = `${source.height}px`;
    return changed;
  };
  fit();
  const frames = (index: number) => timelineKeyframes(source, source.tracks[index].keys, units, width);
  const tracks = elements.map((element, index) => driver.createTrack(element, frames(index), timing));
  const observer =
    (units === "px" || view) && typeof ResizeObserver === "function"
      ? new ResizeObserver(() => {
          if (stage.clientWidth === width) return;
          width = stage.clientWidth;
          if (fit() || units === "px") tracks.forEach((track, index) => track.setKeyframes(frames(index)));
        })
      : null;
  observer?.observe(stage);

  const listeners = new Set<(step: number) => void>();
  let running = false;
  let frame = 0;
  let last = -1;
  const emit = () => {
    const step = player.step;
    if (step !== last) listeners.forEach((listener) => listener((last = step)));
  };
  const tick = () => {
    emit();
    frame = player.playing && listeners.size ? requestAnimationFrame(tick) : 0;
  };
  const watch = () => {
    if (!frame && running && listeners.size && typeof requestAnimationFrame === "function") frame = requestAnimationFrame(tick);
  };
  const retime = () => tracks.forEach((track) => track.setTiming(timing));

  const player: TimelinePlayer = {
    compiled,
    duration,
    get currentTime() {
      const time = tracks[0]?.currentTime ?? 0;
      return timing.loop ? time % duration : Math.min(time, duration);
    },
    get playing() {
      return running && (timing.loop || (tracks[0]?.currentTime ?? 0) < duration);
    },
    get step() {
      const time = player.currentTime;
      let index = 0;
      steps.forEach((step, i) => {
        if (step.start <= time) index = i;
      });
      return index;
    },
    get breakpoint() {
      return view?.name;
    },
    get finished() {
      return Promise.all(tracks.map((track) => track.finished)).then(() => undefined);
    },
    elements,
    play() {
      running = true;
      tracks.forEach((track) => track.play());
      watch();
    },
    pause() {
      running = false;
      tracks.forEach((track) => track.pause());
    },
    seek(time) {
      const clamped = Math.max(0, Math.min(Number(time) || 0, duration));
      tracks.forEach((track) => track.seek(clamped));
      emit();
    },
    seekStep: (index) => player.seek(steps[index]?.reached ?? 0),
    setLoop(loop) {
      timing.loop = loop;
      retime();
    },
    setRate(rate) {
      timing.rate = rate;
      retime();
    },
    on(_event, listener) {
      listeners.add(listener);
      watch();
      return () => listeners.delete(listener);
    },
    destroy() {
      running = false;
      if (frame) cancelAnimationFrame(frame);
      unsubscribe?.();
      observer?.disconnect();
      tracks.forEach((track) => track.cancel());
      elements.forEach((element) => element.remove());
      listeners.clear();
      stage.style.cssText = stageStyle;
    },
  };

  const unsubscribe = preference?.subscribe(() => {
    if (preference.getSnapshot() && player.playing) player.pause();
  });
  if (options.reducedMotion ?? preference?.getSnapshot()) player.seek(steps[compiled.poster].reached);
  else if (options.autoplay ?? true) player.play();
  last = player.step;
  return player;
}
