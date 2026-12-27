import { resolveBreakpoint } from "../utils/breakpoints";
import { keyAt, LINEAR_FALLBACK, timelineKeyframes, toCompiled, type TimelineInput } from "./keyframes";
import { escapeHtml, SAFE_CSS, tileHtml } from "./sanitize";
import { TimelineError, type CompiledTimeline, type CompiledTimelineBreakpoint } from "./types";

/** Options of {@link exportTimelineHtml}. */
export interface TimelineHtmlOptions {
  /** Page title (default `"Timeline"`). */
  title?: string;
  /** Play, pause and scrub controls driven by a small inline script (default true). Without them the page still animates. */
  controls?: boolean;
}

const QUERY = "(prefers-reduced-motion: reduce)";

const cssName = (key: string) =>
  key === "easing" ? "animation-timing-function" : key.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);

/** `prop:value` pairs of a keyframe. Refuses any value that could leave its declaration. */
export function declarations(frame: Record<string, unknown>, path: string): string {
  return Object.entries(frame)
    .filter(([key, value]) => key !== "offset" && value !== undefined && value !== null && value !== "")
    .map(([key, value]) => {
      const text = String(value);
      if (!SAFE_CSS.test(text)) {
        throw new TimelineError([
          { severity: "error", code: "unsafe-css", path, message: `Unsafe CSS value ${JSON.stringify(text)}`, fix: "Run validateTimeline and fix its errors" },
        ]);
      }
      const declaration = `${cssName(key)}:${text}`;
      // A browser without linear() drops the second declaration and keeps the first.
      return key === "easing" && text.startsWith("linear(")
        ? `animation-timing-function:${LINEAR_FALLBACK};${declaration}`
        : declaration;
    })
    .join(";");
}

const round = (value: number) => Number(value.toFixed(4));

/** Keyframe selectors: CSS merges equal selectors, so a jump pair is split by 0.0001 %. */
function percents(frames: Keyframe[]): number[] {
  const out = frames.map((frame) => round(Number(frame.offset) * 100));
  for (let i = 1; i < out.length; i += 1) out[i] = round(Math.max(out[i], out[i - 1] + 1e-4));
  for (let i = out.length - 1; i >= 0; i -= 1) out[i] = round(Math.min(out[i], i === out.length - 1 ? 100 : out[i + 1] - 1e-4));
  return out;
}

/** The compiled timeline seen at one breakpoint: its geometry, height and tracks. */
const at = (compiled: CompiledTimeline, view: CompiledTimelineBreakpoint): CompiledTimeline => ({ ...compiled, ...view });

/** Poster frame of each track: its state when the poster step reaches its layout. */
const posterFrame = (compiled: CompiledTimeline, index: number) => {
  const { keys } = compiled.tracks[index];
  const [{ offset: _offset, easing: _easing, ...frame }] = timelineKeyframes(
    compiled,
    [keyAt(keys, compiled.steps[compiled.poster].reached)],
    "linear",
  );
  return frame;
};

/** Escape JSON for a script or module: no `</script>`, `<!--` or line separators. */
export const json = (value: unknown) =>
  JSON.stringify(value).replace(/[<\u2028\u2029]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);

/**
 * The CSS of an export: one `@keyframes` per tile in `% + px` units (fits any stage
 * width), base styles at the poster frame, and no animation under reduced motion
 * until the stage gets the `tl-play` class.
 *
 * With breakpoints the stage is a size container: the narrowest breakpoint's rules
 * apply by default and each wider one overrides them in `@container (min-width)`, with
 * its own keyframes and stage height. Crossing a breakpoint restarts the CSS animations.
 */
export function timelineCss(compiled: CompiledTimeline): string {
  const { duration, loop, height, breakpoints } = compiled;
  const rules = [
    breakpoints.length ? ".tl-stage{position:relative;container-type:inline-size}" : `.tl-stage{position:relative;height:${height}px}`,
    `.tl-tile{position:absolute;box-sizing:border-box;animation-duration:${duration}ms;animation-iteration-count:${loop ? "infinite" : 1};animation-fill-mode:both}`,
    `@media ${QUERY}{.tl-stage:not(.tl-play) .tl-tile{animation:none}}`,
  ];
  const views = breakpoints.length ? [...breakpoints].reverse() : [undefined];
  views.forEach((view, viewIndex) => {
    const source = view ? at(compiled, view) : compiled;
    const suffix = view ? `-${viewIndex}` : "";
    // The default rules go straight in; a wider breakpoint's go in its container query.
    const scoped = viewIndex ? [] : rules;
    if (view) scoped.push(`.tl-stage::before{content:"";display:block;height:${view.height}px}`);
    const keyframes = source.tracks.map(({ keys }, index) => {
      const tile = compiled.document.tiles[index];
      const path = `tiles[${index}]`;
      // Colors are the same at every breakpoint: only the default rules carry them.
      const colors = viewIndex ? {} : { background: tile.style?.background, color: tile.style?.color };
      const base = declarations({ ...colors, ...posterFrame(source, index) }, `${path}.style`);
      const frames = timelineKeyframes(source, keys, "linear");
      const offsets = percents(frames);
      const body = frames.map((frame, key) => `${offsets[key]}%{${declarations(frame as Record<string, unknown>, path)}}`);
      scoped.push(`.tl-t${index}{${base};animation-name:tl-k${index}${suffix}}`);
      const rule = `@keyframes tl-k${index}${suffix}{\n${body.join("\n")}\n}`;
      if (!viewIndex) rules.push(rule);
      return rule;
    });
    if (viewIndex) rules.push(`@container (min-width:${view!.minWidth}px){\n${scoped.join("\n")}\n}`, ...keyframes);
  });
  return rules.join("\n");
}

/** Markup of the tiles, with escaped text and sanitized content. */
export const tilesHtml = (compiled: CompiledTimeline) =>
  compiled.document.tiles
    .map((tile, index) => `<div class="tl-tile tl-t${index}" data-tile="${escapeHtml(tile.id)}">${tileHtml(tile)}</div>`)
    .join("\n");

/**
 * Play/Pause, scrub and time (with the current step id), driven by a small script over
 * the page's CSS animations. `#t=1234` in the URL pauses at that time, on load and on
 * every hash change. Elements with `data-step="<id>"` get `aria-current="step"` while
 * that step plays.
 */
export const controlsHtml = ({ duration, loop, steps }: CompiledTimeline) => `<div class="tl-controls">
<button type="button" id="tl-toggle">Pause</button>
<input id="tl-scrub" type="range" min="0" max="${duration}" step="10" value="0" aria-label="Timeline position">
<output id="tl-time" for="tl-scrub">0 ms</output>
</div>
<script>
(function () {
  var total = ${duration}, loop = ${loop}, steps = ${json(steps.map((step) => [step.start, step.id]))}, current;
  var stage = document.querySelector(".tl-stage");
  var toggle = document.getElementById("tl-toggle");
  var scrub = document.getElementById("tl-scrub");
  var out = document.getElementById("tl-time");
  var playing = !matchMedia("${QUERY}").matches, prev, time = 0;
  function anims() { return stage.getAnimations({ subtree: true }); }
  function set(next) { playing = next; toggle.textContent = next ? "Pause" : "Play"; }
  function seek(t) { time = t; anims().forEach(function (a) { a.currentTime = t; }); }
  function pause() { anims().forEach(function (a) { a.pause(); }); set(false); }
  function play() { stage.classList.add("tl-play"); anims().forEach(function (a) { a.play(); }); set(true); }
  set(playing);
  toggle.addEventListener("click", function () { playing ? pause() : play(); });
  scrub.addEventListener("input", function () { stage.classList.add("tl-play"); pause(); seek(Number(scrub.value)); });
  (function tick() {
    var list = anims(), a = list[0];
    // A breakpoint change restarts the CSS animations: put them back at their time and state.
    if (a && prev && a !== prev) list.forEach(function (x) { x.currentTime = time; if (!playing) x.pause(); });
    prev = a;
    if (a && a.currentTime != null) {
      time = a.currentTime;
      var t = loop ? time % total : Math.min(time, total);
      var id = "";
      steps.forEach(function (s) { if (s[0] <= t) id = s[1]; });
      out.textContent = Math.round(t) + " ms · " + id;
      if (id !== current) {
        current = id;
        document.querySelectorAll("[data-step]").forEach(function (el) {
          if (el.getAttribute("data-step") === id) el.setAttribute("aria-current", "step");
          else el.removeAttribute("aria-current");
        });
      }
      if (playing) scrub.value = t;
      if (a.playState === "finished") set(false);
    }
    requestAnimationFrame(tick);
  })();
  function fromHash() {
    var m = location.hash.match(/t=(\\d+)/);
    if (m) { stage.classList.add("tl-play"); pause(); seek(Number(m[1])); scrub.value = m[1]; }
  }
  fromHash();
  addEventListener("hashchange", function () { fromHash(); stage.scrollIntoView({ block: "nearest" }); });
})();
</script>`;

/**
 * One standalone HTML page that plays the timeline with CSS only: no React, no
 * server, opens from `file://`. Tile text is escaped, tile HTML is sanitized
 * (`sanitizeHtml`), image URLs and CSS values are checked; an unsafe CSS value throws
 * `TimelineError`. Under `prefers-reduced-motion: reduce` the poster step shows until
 * the user presses Play. Heights are fixed px; widths follow the page.
 */
export function exportTimelineHtml(input: TimelineInput, options: TimelineHtmlOptions = {}): string {
  const compiled = toCompiled(input);
  const controls = options.controls ?? true;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(options.title ?? "Timeline")}</title>
<style>
body{margin:0;font:14px/1.4 system-ui,sans-serif;background:#0f1115;color:#e8eaf0;color-scheme:dark}
main{width:min(100% - 32px,1200px);margin:24px auto}
.tl-stage{background:#171a21;border-radius:8px}
.tl-tile{padding:10px;border-radius:6px;color:#fff;background:#334;display:flex;flex-direction:column;gap:4px;overflow:hidden}
.tl-tile span{opacity:.8;font-size:12px}
.tl-tile img{max-width:100%;min-height:0;object-fit:cover}
.tl-controls{display:flex;gap:12px;align-items:center;margin-top:12px}
.tl-controls button{min-height:32px;min-width:64px}
.tl-controls input{flex:1}
.tl-controls :focus-visible{outline:2px solid #8ab4ff;outline-offset:2px}
${timelineCss(compiled)}
</style>
</head>
<body>
<main>
<div class="tl-stage">
${tilesHtml(compiled)}
</div>${
    controls ? `\n${controlsHtml(compiled)}` : ""
  }
</main>
</body>
</html>
`;
}

/**
 * An ES module with no dependencies: `timeline` (the document) and
 * `mount(stage, { autoplay, reducedMotion })`, which adds the tiles to `stage` and plays
 * them with the Web Animations API in `% + px` units. `mount` returns `{ animations,
 * play, pause, seek, destroy }`. Tile content is sanitized at export time. With
 * breakpoints, the stage width picks the breakpoint and a resize across one swaps the
 * keyframes and keeps the time.
 */
export function exportTimelineModule(input: TimelineInput): string {
  const compiled = toCompiled(input);
  const tiles = compiled.document.tiles.map((tile, index) => ({
    id: tile.id,
    html: tileHtml(tile),
    background: tile.style?.background ?? "",
    color: tile.style?.color ?? "",
    frames: timelineKeyframes(compiled, compiled.tracks[index].keys, "linear"),
  }));
  // Widest first, like `compiled.breakpoints`.
  const breakpoints = compiled.breakpoints.map((view) => ({
    name: view.name,
    minWidth: view.minWidth,
    height: view.height,
    frames: view.tracks.map(({ keys }) => timelineKeyframes(at(compiled, view), keys, "linear")),
  }));
  return `// Generated by the-grid-engine/timeline (exportTimelineModule). No dependencies.
export const timeline = ${json(compiled.document)};

const DURATION = ${compiled.duration};
const LOOP = ${compiled.loop};
const HEIGHT = ${compiled.height};
const POSTER_TIME = ${compiled.steps[compiled.poster].reached};
const FALLBACK = ${json(LINEAR_FALLBACK)};
const BREAKPOINTS = ${json(breakpoints)};
const NAMES = BREAKPOINTS.map((breakpoint) => breakpoint.name);
const WIDTHS = Object.fromEntries(BREAKPOINTS.map((breakpoint) => [breakpoint.name, breakpoint.minWidth]));
// The engine's breakpoint resolver (the-grid-engine ResponsiveGridEngine), called with NAMES.
const resolveBreakpoint = ${resolveBreakpoint.toString()};
const TILES = ${json(tiles)};

export function mount(stage, options = {}) {
  const reduced = options.reducedMotion ?? (typeof matchMedia === "function" && matchMedia(${json(QUERY)}).matches);
  const linear = typeof CSS === "undefined" || typeof CSS.supports !== "function" || CSS.supports("transition-timing-function", "linear(0, 1)");
  const stageStyle = stage.style.cssText;
  if (getComputedStyle(stage).position === "static") stage.style.position = "relative";
  let view;
  const fit = () => {
    const next = BREAKPOINTS.find((breakpoint) => breakpoint.name === resolveBreakpoint(stage.clientWidth, WIDTHS, NAMES));
    stage.style.height = (next ? next.height : HEIGHT) + "px";
    if (next === view) return false;
    view = next;
    return true;
  };
  const framesOf = (index) => {
    const frames = view ? view.frames[index] : TILES[index].frames;
    return linear ? frames : frames.map((frame) => (frame.easing.startsWith("linear(") ? { ...frame, easing: FALLBACK } : frame));
  };
  fit();
  const elements = [];
  const animations = TILES.map((tile, index) => {
    const element = document.createElement("div");
    element.className = "tl-tile";
    element.dataset.tile = tile.id;
    element.style.cssText = "position:absolute;box-sizing:border-box";
    element.style.background = tile.background;
    element.style.color = tile.color;
    element.innerHTML = tile.html;
    stage.append(element);
    elements.push(element);
    return element.animate(framesOf(index), { duration: DURATION, iterations: LOOP ? Infinity : 1, fill: "both" });
  });
  const observer = BREAKPOINTS.length && typeof ResizeObserver === "function"
    ? new ResizeObserver(() => { if (fit()) animations.forEach((animation, index) => animation.effect.setKeyframes(framesOf(index))); })
    : null;
  observer?.observe(stage);
  const control = {
    animations,
    play: () => animations.forEach((animation) => animation.play()),
    pause: () => animations.forEach((animation) => animation.pause()),
    seek: (time) => animations.forEach((animation) => { animation.currentTime = time; }),
    destroy() {
      observer?.disconnect();
      animations.forEach((animation) => animation.cancel());
      elements.forEach((element) => element.remove());
      stage.style.cssText = stageStyle;
    },
  };
  if (reduced || options.autoplay === false) {
    control.pause();
    control.seek(reduced ? POSTER_TIME : 0);
  }
  return control;
}
`;
}
