import { tileTiming } from "./compile";
import { toCompiled, type TimelineInput } from "./keyframes";
import { changesIn, sourceOf, timelineViews } from "./model";
import type { CompiledTimeline, TimelineEasing, TimelineLayoutItem } from "./types";

/** One step in plain words. Tiles are named by id, their stable tag. */
export interface TimelineStepSummary {
  id: string;
  /** The step label, or the id. */
  label: string;
  /** `1400–2446 ms, then holds 300 ms` */
  times: string;
  /** `s2 "Resize B": ` followed by `times`. */
  heading: string;
  /**
   * One line per tile that changes (the first step: what shows and what is hidden).
   * With breakpoints, the first line names the layout each breakpoint shows, and tile
   * lines start with `[lg, md]` when breakpoints differ in what changes.
   */
  lines: string[];
}

/** A timeline in plain words, for an agent to explain it without rendering it. */
export interface TimelineSummary {
  /** Counts, length, loop, grid, breakpoints and poster. */
  overview: string;
  /** Tile ids with their labels. */
  tiles: string;
  steps: TimelineStepSummary[];
}

const box = (item: TimelineLayoutItem) => `(${item.x},${item.y}) ${item.w}×${item.h}${item.z ? ` layer ${item.z}` : ""}`;

const easingText = (easing: TimelineEasing) => {
  if (typeof easing === "string") return easing;
  const params = (["stiffness", "damping", "mass"] as const).filter((key) => easing[key] !== undefined);
  return params.length ? `spring (${params.map((key) => `${key} ${easing[key]}`).join(", ")})` : "spring";
};

const quoted = (label: string | undefined, id: string) => (label && label !== id ? ` ${JSON.stringify(label)}` : "");

/** What one tile does between two layouts: enters, exits, moves, resizes, changes layer. */
function change(prev: TimelineLayoutItem | undefined, next: TimelineLayoutItem | undefined, enter: string, exit: string) {
  if (!prev) return `enters (${enter}) at ${box(next!)}`;
  if (!next) return `exits (${exit}) from ${box(prev)}`;
  const parts: string[] = [];
  if (prev.x !== next.x || prev.y !== next.y) parts.push(`moves (${prev.x},${prev.y})→(${next.x},${next.y})`);
  if (prev.w !== next.w || prev.h !== next.h) parts.push(`resizes ${prev.w}×${prev.h}→${next.w}×${next.h}`);
  if ((prev.z ?? 0) !== (next.z ?? 0)) parts.push(`goes to layer ${next.z ?? 0}`);
  return parts.join(" and ");
}

/** The structured form of {@link describeTimeline}, used by the review page. */
export function summarizeTimeline(input: TimelineInput): TimelineSummary {
  const compiled: CompiledTimeline = toCompiled(input);
  const { document: doc, geometry, steps } = compiled;
  const poster = steps[compiled.poster].id;
  const views = timelineViews(doc);
  const names = views.slice(1).map((view) => view.name);
  // The views a viewer can see: each breakpoint, or `layout` without breakpoints.
  const shownViews = names.length ? views.slice(1) : views;

  const summaries = doc.steps.map((step, index): TimelineStepSummary => {
    const times = steps[index];
    const hold = times.end - times.reached;
    const span = index === 0 ? `0–${times.end} ms` : `${times.start}–${times.reached} ms`;
    const time = `${span}${index > 0 && hold ? `, then holds ${hold} ms` : ""}`;
    const heading = `${step.id}${quoted(step.label, step.id)}: ${time}`;
    const lines: string[] = [];
    if (names.length) lines.push(`breakpoints: ${shownViews.map((view) => `${view.name} → ${sourceOf(view.keys[index])}`).join(", ")}`);
    // What each visible view shows (first step) or changes; views with the same lines read as one group.
    const groups = new Map<string, string[]>();
    for (const view of shownViews) {
      const { layouts, lists } = view;
      const own: string[] = [];
      if (index === 0) {
        const hidden = doc.tiles.filter((tile) => !layouts[0].has(tile.id)).map((tile) => tile.id);
        own.push(`shows ${lists[0].map((item) => `${item.i} ${box(item)}`).join(", ") || "nothing"}`);
        if (hidden.length) own.push(`hidden: ${hidden.join(", ")}`);
      } else {
        let order = 0;
        for (const tile of doc.tiles) {
          const changes = changesIn(views, index, tile.id);
          if (!changes.includes(true)) continue;
          // The stagger order counts tiles that change in any view, like compileTimeline.
          const { override, source, delay, duration } = tileTiming(step, tile.id, order, `steps[${index}]`);
          order += 1;
          if (!changes[views.indexOf(view)]) continue;
          const what = change(layouts[index - 1].get(tile.id), layouts[index].get(tile.id), override.enter ?? step.enter ?? "fade", override.exit ?? step.exit ?? "fade");
          own.push(`${tile.id} ${what}: +${delay} ms, ${duration} ms, ${easingText(source)}`);
        }
        if (!own.length) own.push("no tile changes");
      }
      const key = own.join("\n");
      groups.set(key, [...(groups.get(key) ?? []), view.name]);
    }
    groups.forEach((group, key) => {
      const prefix = groups.size > 1 ? `[${group.join(", ")}] ` : "";
      lines.push(...key.split("\n").map((line) => prefix + line));
    });
    return { id: step.id, label: step.label ?? step.id, times: time, heading, lines };
  });

  const [gapX, gapY] = geometry.margin;
  return {
    overview:
      `${doc.tiles.length} tiles, ${doc.steps.length} steps, ${compiled.duration} ms${compiled.loop ? ", loops" : ""}. ` +
      `Grid: ${geometry.cols} columns, rows ${geometry.rowHeight} px, gaps ${gapX}×${gapY} px. ` +
      (names.length
        ? `Breakpoints: ${compiled.breakpoints.map((bp) => `${bp.name} from ${bp.minWidth} px (${bp.geometry.cols} columns)`).join(", ")}. `
        : "") +
      `Poster: ${poster}.`,
    tiles: `Tiles: ${doc.tiles.map((tile) => `${tile.id}${quoted(tile.label, tile.id)}`).join(", ")}.`,
    steps: summaries,
  };
}

/**
 * A short plain-text summary of a timeline: length, tiles, and per step what each
 * tile does (enters, exits, moves, resizes) with its delay, duration and easing.
 * Tiles and steps are named by id, so a reviewer can say "at s2, b enters earlier".
 * Pass a document that `validateTimeline` accepts.
 *
 * @example
 * describeTimeline(doc);
 * // 5 tiles, 4 steps, 4346 ms, loops. Grid: 12 columns, …
 * // s1 "Move A down-right": 400–1100 ms, then holds 300 ms
 * //   - a moves (0,0)→(6,2): +0 ms, 700 ms, ease-in-out
 */
export function describeTimeline(input: TimelineInput): string {
  const summary = summarizeTimeline(input);
  return [
    summary.overview,
    summary.tiles,
    ...summary.steps.map((step) => [step.heading, ...step.lines.map((line) => `  - ${line}`)].join("\n")),
  ].join("\n");
}
