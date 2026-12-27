/**
 * `the-grid-engine/timeline/tools`: helpers for agents that build a timeline with a
 * person. `describeTimeline` explains it in text; `renderTimelineReview` makes one
 * HTML page to review it. A separate subpath, so a player bundle never includes them.
 */

export { describeTimeline, summarizeTimeline } from "./describe";
export type { TimelineStepSummary, TimelineSummary } from "./describe";
export { renderTimelineReview } from "./review";
export type { TimelineReviewOptions } from "./review";
