/**
 * `the-grid-engine/timeline`: author grid animations as data (steps of layout
 * snapshots), check them, compile them to keyframe tracks, play them in the DOM
 * (`createTimelinePlayer`), and export them as standalone HTML or an ES module.
 * No React. Only the player touches the DOM.
 */

export { bakeSpring } from "../animation/easing-model";
export type { BakedSpring } from "../animation/easing-model";
export { compileTimeline } from "./compile";
export { exportTimelineHtml, exportTimelineModule } from "./export";
export type { TimelineHtmlOptions } from "./export";
export { timelineKeyframes } from "./keyframes";
export type { TimelineInput, TimelineUnits } from "./keyframes";
export { migrateTimeline } from "./migrate";
export { createTimelinePlayer, waapiDriver } from "./player";
export type {
  TimelineDriver,
  TimelinePlayer,
  TimelinePlayerOptions,
  TimelineTrack,
  TimelineTrackTiming,
} from "./player";
export { renderTimelineTile, sanitizeHtml } from "./sanitize";
export { validateTimeline } from "./validate";
export { TIMELINE_FORMAT, TIMELINE_PRESENCE_SCALE, TIMELINE_VERSION, TimelineError } from "./types";
export type {
  CompiledTimeline,
  CompiledTimelineBreakpoint,
  CompiledTimelineStep,
  CompiledTimelineTracks,
  TimelineBreakpoint,
  TimelineDiagnostic,
  TimelineDocument,
  TimelineEasing,
  TimelineGeometry,
  TimelineKey,
  TimelineLayoutItem,
  TimelinePresence,
  TimelineSpring,
  TimelineStep,
  TimelineTile,
  TimelineTileContent,
  TimelineTileTiming,
  TimelineValidation,
} from "./types";
