/**
 * Timeline document model, version 1. Plain JSON: no functions, no React.
 *
 * A timeline is a cast of tiles plus a list of steps. Each step stores the full
 * layout reached at its end (a snapshot, not a delta). A tile missing from a
 * step's layout is hidden in that step: it enters and exits in place, at its
 * nearest visible rect, never flying in from (0, 0).
 */

/** Value of `TimelineDocument.format`. */
export const TIMELINE_FORMAT = "the-grid-engine/timeline";
/** Current document version. `migrateTimeline` upgrades older versions to it. */
export const TIMELINE_VERSION = 1;

/** Grid geometry shared by every step. `containerPadding` defaults to `margin`. */
export interface TimelineGeometry {
  cols: number;
  rowHeight: number;
  margin: [number, number];
  containerPadding?: [number, number];
}

/** A damped spring. Missing params use the engine default spring. */
export interface TimelineSpring {
  type: "spring";
  stiffness?: number;
  damping?: number;
  mass?: number;
}

/**
 * CSS easing (`"ease-in-out"`, `"cubic-bezier(…)"`, `"steps(…)"`, `"linear(…)"`),
 * an engine name (`"bounce"`, `"power2.out"`, `"spring"`), or a spring object.
 * A spring sets its own duration: its settle time.
 */
export type TimelineEasing = string | TimelineSpring;

/**
 * How a tile appears or disappears: `"fade"` (default) fades in place, `"scale"`
 * fades and scales from {@link TIMELINE_PRESENCE_SCALE}, `"none"` cuts (enter at
 * the start of the tile's transition, exit at its end).
 */
export type TimelinePresence = "fade" | "scale" | "none";

/** Per-tile timing in one step. Every field overrides the step's own value. */
export interface TimelineTileTiming {
  /** Extra wait before this tile moves, in ms. Replaces the stagger delay. */
  delay?: number;
  duration?: number;
  easing?: TimelineEasing;
  enter?: TimelinePresence;
  exit?: TimelinePresence;
}

/** One tile box in a step. Grid units; `z` orders overlapping tiles. */
export interface TimelineLayoutItem {
  i: string;
  x: number;
  y: number;
  w: number;
  h: number;
  z?: number;
}

/**
 * A range of stage widths with its own columns, like a `ResponsiveGridEngine`
 * breakpoint. The widest breakpoint whose `minWidth` fits the stage applies; the
 * narrowest one also applies below its `minWidth`.
 */
export interface TimelineBreakpoint {
  /** Smallest stage width in px where this breakpoint applies. */
  minWidth: number;
  /** Columns at this breakpoint (default `geometry.cols`). */
  cols?: number;
}

/** A step: the transition into `layout`, then `hold` ms at rest. */
export interface TimelineStep {
  /** Stable id (`s0`, `intro`); letters, digits, `_` and `-`. */
  id: string;
  label?: string;
  /** Full layout at the end of this step. Tiles not listed are hidden. */
  layout: TimelineLayoutItem[];
  /**
   * Full layout per breakpoint name, for the breakpoint's `cols`. A breakpoint
   * without one uses the closest larger breakpoint's, else `layout`. Timing is shared:
   * a tile that changes at any breakpoint takes its stagger slot at all of them.
   */
  layouts?: Record<string, TimelineLayoutItem[]>;
  /** Transition length in ms (default 300). Ignored on the first step and for springs. */
  duration?: number;
  /** Transition easing (default the `--grid-engine-ease-in-out` token). */
  easing?: TimelineEasing;
  /** Extra delay in ms per changing tile, in `tiles` order. */
  stagger?: number;
  /** Time in ms to rest on this layout after the transition. */
  hold?: number;
  /** How tiles that appear in this step enter (default `"fade"`). */
  enter?: TimelinePresence;
  /** How tiles that leave in this step exit (default `"fade"`). */
  exit?: TimelinePresence;
  /** Per-tile timing, keyed by tile id. */
  overrides?: Record<string, TimelineTileTiming>;
}

/** Static tile content for exports. Text is escaped; HTML is sanitized by the exporter. */
export type TimelineTileContent =
  | { kind: "text"; text: string }
  | { kind: "image"; src: string; alt: string }
  | { kind: "html"; html: string };

/** A tile in the cast. */
export interface TimelineTile {
  /** Stable id (`a`, `revenue`); letters, digits, `_` and `-`. */
  id: string;
  /** Human label (default the id). */
  label?: string;
  content?: TimelineTileContent;
  /** CSS colors. No `;`, braces, quotes or angle brackets. */
  style?: { background?: string; color?: string };
}

/** A timeline document, version 1. Validate it with `validateTimeline`. */
export interface TimelineDocument {
  format: typeof TIMELINE_FORMAT;
  version: typeof TIMELINE_VERSION;
  geometry: TimelineGeometry;
  /** Breakpoints by name (letters, digits, `_` and `-`). Steps set their layout per breakpoint in `layouts`. */
  breakpoints?: Record<string, TimelineBreakpoint>;
  tiles: TimelineTile[];
  steps: TimelineStep[];
  /** Restart after the last step (default false). */
  loop?: boolean;
  /** Step id shown as a still frame, for example under reduced motion (default the last step). */
  poster?: string;
}

/** One problem in a document. `path` is like `steps[2].layout[0].w`. */
export interface TimelineDiagnostic {
  severity: "error" | "warning";
  /** Stable machine code, for example `unknown-tile`. */
  code: string;
  path: string;
  message: string;
  /** What to change to fix it. */
  fix: string;
}

/** Result of `validateTimeline`: `valid` is false when any diagnostic is an error. */
export interface TimelineValidation {
  valid: boolean;
  diagnostics: TimelineDiagnostic[];
}

/** Thrown by `migrateTimeline` and `compileTimeline` for a document with errors. */
export class TimelineError extends Error {
  readonly diagnostics: TimelineDiagnostic[];

  constructor(diagnostics: TimelineDiagnostic[]) {
    const first = diagnostics[0];
    super(first ? `${first.path}: ${first.message}` : "Invalid timeline");
    this.name = "TimelineError";
    this.diagnostics = diagnostics;
  }
}

/** Scale of a hidden tile with `"scale"` presence. */
export const TIMELINE_PRESENCE_SCALE = 0.9;

/**
 * One keyframe of a tile track. Box in grid units, `opacity` 0 or 1, `scale` for
 * presence. `easing` is the CSS easing of the segment that starts at this key.
 */
export interface TimelineKey {
  /** Absolute time in ms. Two keys with the same time are a jump (before, after). */
  time: number;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  opacity: number;
  scale: number;
  easing: string;
}

/** Times of one step in a compiled timeline, in ms. */
export interface CompiledTimelineStep {
  id: string;
  label: string;
  /** The transition into this step starts. */
  start: number;
  /** The step layout is reached (seek target for "go to step"). */
  reached: number;
  /** The hold ends and the next step starts. */
  end: number;
}

/** One keyframe track per tile, in `tiles` order. Keys are sorted by time. */
export type CompiledTimelineTracks = { tile: string; keys: TimelineKey[] }[];

/** The tracks of one breakpoint. Same clock and step times as the whole timeline. */
export interface CompiledTimelineBreakpoint {
  name: string;
  minWidth: number;
  /** The timeline geometry with this breakpoint's `cols`. */
  geometry: Required<TimelineGeometry>;
  /** Tallest container height in px at this breakpoint. */
  height: number;
  tracks: CompiledTimelineTracks;
}

/** A validated document compiled to one keyframe track per tile over the whole duration. */
export interface CompiledTimeline {
  document: TimelineDocument;
  /** `geometry` with `containerPadding` resolved. */
  geometry: Required<TimelineGeometry>;
  /** Total length in ms (at least 1). Every track spans `[0, duration]`. */
  duration: number;
  loop: boolean;
  /** Index of the poster step. */
  poster: number;
  /** Tallest container height in px over all steps, padding included. */
  height: number;
  steps: CompiledTimelineStep[];
  /** One track per tile for `layout` and `geometry.cols`, in `tiles` order. */
  tracks: CompiledTimelineTracks;
  /** One set of tracks per breakpoint, widest first. Empty without `breakpoints`. */
  breakpoints: CompiledTimelineBreakpoint[];
}
