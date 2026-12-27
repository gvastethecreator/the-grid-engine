import { describe, expect, it } from "vitest";
import { MOTION_TOKENS } from "../animation/motion-policy";
import {
  bakeSpring,
  compileTimeline,
  migrateTimeline,
  TimelineError,
  validateTimeline,
  type TimelineDocument,
  type TimelineKey,
  type TimelineStep,
} from "../timeline";
import { breakpointTimeline, demoTimeline } from "./timeline-fixture";

const doc = (steps: TimelineStep[], tiles = ["a"]): TimelineDocument => ({
  format: "the-grid-engine/timeline",
  version: 1,
  geometry: { cols: 12, rowHeight: 40, margin: [8, 8] },
  tiles: tiles.map((id) => ({ id })),
  steps,
});
const keysOf = (compiled: ReturnType<typeof compileTimeline>, tile: string) =>
  compiled.tracks.find((track) => track.tile === tile)!.keys;
const at = (keys: TimelineKey[], time: number) => keys.filter((key) => key.time === time);

describe("compileTimeline", () => {
  const compiled = compileTimeline(demoTimeline);
  const spring = bakeSpring({ stiffness: 170, damping: 12 });

  it("times each step from the changing tiles, spring settle time and stagger", () => {
    const s2Span = Math.max(500, spring.duration);
    const s3Start = 1400 + s2Span + 300;
    expect(compiled.steps).toEqual([
      { id: "s0", label: "Start", start: 0, reached: 0, end: 400 },
      { id: "s1", label: "Move A down-right", start: 400, reached: 1100, end: 1400 },
      { id: "s2", label: "Resize B (spring)", start: 1400, reached: 1400 + s2Span, end: s3Start },
      // Five tiles change in s3: the last one starts after 4 × 80 ms of stagger.
      { id: "s3", label: "Reorder C/D, E enters", start: s3Start, reached: s3Start + 320 + 800, end: s3Start + 1720 },
    ]);
    expect(compiled.duration).toBe(s3Start + 1720);
    expect(compiled.poster).toBe(3);
    expect(compiled.loop).toBe(true);
    // Tallest step: rows 0–5 → 5 × 60 + 4 × 12 + 2 × 12.
    expect(compiled.height).toBe(372);
  });

  it("gives every track sorted keys over [0, duration] and only jump pairs share a time", () => {
    for (const { keys } of compiled.tracks) {
      expect(keys[0].time).toBe(0);
      expect(keys[keys.length - 1].time).toBe(compiled.duration);
      keys.slice(1).forEach((key, index) => expect(key.time).toBeGreaterThanOrEqual(keys[index].time));
      for (const key of keys) expect(at(keys, key.time).length).toBeLessThanOrEqual(2);
    }
    // c does not change until s3: one hold key, then its staggered segment.
    const s3 = compiled.steps[3].start;
    expect(keysOf(compiled, "c").map((key) => key.time)).toEqual([0, s3 + 160, s3 + 960, compiled.duration]);
  });

  it("applies per-tile overrides over the step easing and the spring duration", () => {
    const a = keysOf(compiled, "a");
    const [start] = at(a, 1400);
    expect(start).toMatchObject({ x: 6, y: 2, easing: "ease-out" });
    expect(at(a, 1900)[0]).toMatchObject({ x: 8, y: 2 });
    const [bStart] = at(keysOf(compiled, "b"), 1400);
    expect(bStart.easing).toBe(spring.easing);
    expect(at(keysOf(compiled, "b"), 1400 + spring.duration)[0]).toMatchObject({ x: 0, w: 8 });
  });

  it("uses the spring settle time as duration, shorter for a stiffer spring", () => {
    expect(spring.easing.startsWith("linear(")).toBe(true);
    expect(spring.duration).toBeGreaterThan(500);
    expect(bakeSpring({ stiffness: 600, damping: 40 }).duration).toBeLessThan(spring.duration);
    const custom = compileTimeline(
      doc([
        { id: "s0", layout: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }] },
        { id: "s1", layout: [{ i: "a", x: 3, y: 0, w: 1, h: 1 }], easing: "spring" },
      ]),
    );
    expect(custom.duration).toBe(bakeSpring().duration);
  });

  it("enters a hidden tile in place at its first box, with the stagger of its index", () => {
    const e = keysOf(compiled, "e");
    const s3 = compiled.steps[3];
    expect(e[0]).toMatchObject({ time: 0, x: 6, y: 4, opacity: 0 });
    expect(at(e, s3.start + 320)[0]).toMatchObject({ x: 6, y: 4, opacity: 0, easing: "cubic-bezier(0.65, 0, 0.35, 1)" });
    expect(at(e, s3.reached)[0]).toMatchObject({ x: 6, y: 4, opacity: 1 });
  });

  it("merges keys of the same instant and keeps a jump as a pair", () => {
    const one = (x: number) => [{ i: "a", x, y: 0, w: 1, h: 1 }];
    const keys = keysOf(
      compileTimeline(
        doc([
          { id: "s0", layout: one(0) },
          { id: "s1", layout: one(2), duration: 100, easing: "linear" },
          // Starts the instant s1 ends: one key at 100 that carries this segment's easing.
          { id: "s2", layout: one(4), duration: 100, easing: "ease-in", hold: 50 },
          // Zero duration: a jump at 250 after holding x = 4.
          { id: "s3", layout: one(6), duration: 0 },
        ]),
      ),
      "a",
    );
    expect(keys.map(({ time, x, easing }) => ({ time, x, easing }))).toEqual([
      { time: 0, x: 0, easing: "linear" },
      { time: 100, x: 2, easing: "ease-in" },
      { time: 200, x: 4, easing: "linear" },
      { time: 250, x: 4, easing: "linear" },
      { time: 250, x: 6, easing: "linear" },
    ]);
  });

  it("exits in place and re-enters at a new box without moving while visible", () => {
    const keys = keysOf(
      compileTimeline(
        doc(
          [
            { id: "s0", layout: [{ i: "a", x: 0, y: 0, w: 2, h: 1 }, { i: "b", x: 6, y: 0, w: 1, h: 1 }] },
            { id: "s1", layout: [{ i: "b", x: 6, y: 0, w: 1, h: 1 }], duration: 100, exit: "scale" },
            { id: "s2", layout: [{ i: "a", x: 8, y: 2, w: 2, h: 1 }, { i: "b", x: 6, y: 0, w: 1, h: 1 }], duration: 100, enter: "none" },
          ],
          ["a", "b"],
        ),
      ),
      "a",
    );
    expect(keys.map(({ time, x, opacity, scale }) => ({ time, x, opacity, scale }))).toEqual([
      { time: 0, x: 0, opacity: 1, scale: 1 },
      { time: 100, x: 0, opacity: 0, scale: 0.9 },
      { time: 100, x: 8, opacity: 1, scale: 1 },
      { time: 200, x: 8, opacity: 1, scale: 1 },
    ]);
  });

  it("defaults to the reflow duration and ease-in-out motion tokens", () => {
    const keys = keysOf(
      compileTimeline(
        doc([
          { id: "s0", layout: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }] },
          { id: "s1", layout: [{ i: "a", x: 1, y: 0, w: 1, h: 1 }] },
        ]),
      ),
      "a",
    );
    expect(keys.map(({ time, easing }) => ({ time, easing }))).toEqual([
      { time: 0, easing: MOTION_TOKENS.easeInOut },
      { time: MOTION_TOKENS.durationReflow, easing: "linear" },
    ]);
  });

  it("refuses a hidden-only tile or an easing that could break out of CSS", () => {
    const one = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];
    expect(() => compileTimeline(doc([{ id: "s0", layout: [] }]))).toThrow(/in no step layout/);
    expect(() =>
      compileTimeline(doc([{ id: "s0", layout: one }, { id: "s1", layout: [{ ...one[0], x: 1 }], easing: "cubic-bezier(0,0,1,1);}" }])),
    ).toThrow(TimelineError);
  });
});

describe("compileTimeline with breakpoints", () => {
  const compiled = compileTimeline(breakpointTimeline);
  const [lg, md, sm] = compiled.breakpoints;
  const last = (keys: TimelineKey[]) => keys[keys.length - 1];

  it("compiles one track set per breakpoint, widest first, on one clock", () => {
    expect(compiled.breakpoints.map(({ name, minWidth, geometry, height }) => [name, minWidth, geometry.cols, height])).toEqual([
      ["lg", 900, 12, 104],
      ["md", 600, 8, 152],
      ["sm", 0, 4, 248],
    ]);
    // s1: a, b and c change somewhere, so they take stagger slots 0, 100 and 200 ms at every
    // breakpoint. s2: only c changes, only at sm, and the step still lasts its 300 ms.
    expect(compiled.steps.map(({ start, reached, end }) => [start, reached, end])).toEqual([
      [0, 0, 200],
      [200, 800, 1000],
      [1000, 1300, 1300],
    ]);
    // c enters at md in place at its md box, after its 200 ms slot.
    expect(at(md.tracks[2].keys, 400)[0]).toMatchObject({ x: 0, y: 2, w: 8, h: 1, opacity: 0 });
    expect(at(md.tracks[2].keys, 800)[0]).toMatchObject({ x: 0, y: 2, w: 8, h: 1, opacity: 1 });
    expect(at(sm.tracks[2].keys, 1000)[0]).toMatchObject({ w: 4, opacity: 1 });
    expect(last(sm.tracks[2].keys)).toMatchObject({ time: 1300, x: 0, y: 4, w: 2 });
    expect(at(lg.tracks[2].keys, 1000)).toEqual([]);
  });

  it("falls back like the engine: own layout, else the closest larger breakpoint's, else layout", () => {
    // lg has no own layouts: it shows `layout`, so its tracks are the base tracks.
    expect(lg.tracks).toEqual(compiled.tracks);
    // md has no layout in s0, and lg has none either: md starts from `layout`.
    expect(md.tracks[1].keys[0]).toMatchObject({ x: 4, y: 0, w: 4 });
    expect(sm.tracks[1].keys[0]).toMatchObject({ x: 0, y: 2, w: 4 });
    const inherit = compileTimeline({
      ...breakpointTimeline,
      steps: breakpointTimeline.steps.map((step) => ({ ...step, layouts: { md: step.layouts?.md ?? step.layout } })),
    });
    // Without its own layouts, sm takes md's (the closest larger breakpoint with one).
    expect(inherit.breakpoints[2].tracks).toEqual(inherit.breakpoints[1].tracks);
  });
});

describe("validateTimeline", () => {
  it("accepts the demo without diagnostics", () => {
    expect(validateTimeline(demoTimeline)).toEqual({ valid: true, diagnostics: [] });
  });

  it("reports path, message and fix for each problem", () => {
    const input = {
      ...doc(
        [
          { id: "s0", layout: [{ i: "a", x: 11, y: 0, w: 2, h: 1 }], duration: 200 },
          {
            id: "s1",
            layout: [{ i: "ghost", x: 0, y: 0, w: 1, h: 1 }, { i: "a", x: 0, y: 0, w: 1, h: 1 }],
            easing: { type: "spring", damping: 12 },
            duration: 400,
            overrides: { a: { easing: "cubic-bezier(0, 0, 1, 1);} body{color:red" } },
          },
        ],
        ["a", "b"],
      ),
      poster: "s9",
      tiles: [{ id: "a", style: { background: "red;}" } }, { id: "b", lable: "typo" }],
    };
    const { valid, diagnostics } = validateTimeline(input);
    expect(valid).toBe(false);
    const found = diagnostics.map(({ severity, code, path }) => `${severity} ${code} ${path}`);
    expect(found).toEqual(
      expect.arrayContaining([
        "error unsafe-css tiles[0].style.background",
        "warning unknown-field tiles[1].lable",
        "error out-of-bounds steps[0].layout[0]",
        "warning ignored steps[0].duration",
        "error unknown-tile steps[1].layout[0].i",
        "error invalid-easing steps[1].overrides.a.easing",
        "error never-shown tiles[1]",
        "error unknown-step poster",
      ]),
    );
    // The spring step keeps its duration: tile a's override easing is not a spring.
    expect(found).not.toContain("warning ignored steps[1].duration");
    const springOnly = doc([
      { id: "s0", layout: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }] },
      { id: "s1", layout: [{ i: "a", x: 1, y: 0, w: 1, h: 1 }], easing: "spring", duration: 400 },
    ]);
    expect(validateTimeline(springOnly).diagnostics).toEqual([
      expect.objectContaining({ severity: "warning", code: "ignored", path: "steps[1].duration" }),
    ]);
    for (const diagnostic of diagnostics) {
      expect(diagnostic.message.length).toBeGreaterThan(0);
      expect(diagnostic.fix.length).toBeGreaterThan(0);
    }
    expect(diagnostics.find((d) => d.code === "out-of-bounds")?.fix).toBe("Set x to at most 10 or w to at most 1");
    expect(diagnostics.find((d) => d.code === "unknown-tile")?.fix).toBe("Add it to tiles, or use one of: a, b");
  });

  it("checks breakpoints, layouts per breakpoint and layouts a breakpoint inherits", () => {
    expect(validateTimeline(breakpointTimeline)).toEqual({ valid: true, diagnostics: [] });
    const [s0, s1, s2] = breakpointTimeline.steps;
    const input = {
      ...breakpointTimeline,
      breakpoints: { ...breakpointTimeline.breakpoints, "x l": { minWidth: 1200 }, xs: { minWidth: 600 }, xxs: { minWidth: -1, cols: 0 } },
      steps: [
        { ...s0, layouts: { ...s0.layouts, xl: [] } },
        { ...s1, layouts: { ...s1.layouts, sm: [{ i: "a", x: 0, y: 2, w: 6, h: 2 }, ...s1.layouts!.sm.slice(1)] } },
        { ...s2, layouts: { sm: s2.layouts!.sm } },
      ],
    };
    const { valid, diagnostics } = validateTimeline(input);
    expect(valid).toBe(false);
    expect(diagnostics.map(({ severity, code, path }) => `${severity} ${code} ${path}`)).toEqual([
      "error invalid-id breakpoints.x l",
      "error duplicate-width breakpoints.xs.minWidth",
      "error range breakpoints.xxs.minWidth",
      "error range breakpoints.xxs.cols",
      "error unknown-breakpoint steps[0].layouts.xl",
      "error out-of-bounds steps[1].layouts.sm[0]",
      "error out-of-bounds steps[2].layouts.md",
    ]);
    expect(diagnostics.find((d) => d.path === "steps[2].layouts.md")).toMatchObject({
      message: 'Breakpoint "md" (8 columns) shows steps[2].layout, which needs 12 columns',
      fix: "Add steps[2].layouts.md for 8 columns, or set breakpoints.md.cols to at least 12",
    });
    expect(diagnostics.find((d) => d.code === "unknown-breakpoint")?.fix).toBe('Use one of: lg, md, sm, or add "xl" to breakpoints');
    expect(validateTimeline({ ...doc([{ id: "s0", layout: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }], layouts: { sm: [] } }]) }).diagnostics).toEqual([
      expect.objectContaining({ code: "unknown-breakpoint", path: "steps[0].layouts.sm", fix: 'Add "sm" to breakpoints' }),
    ]);
  });

  it("rejects a value that is not a timeline", () => {
    expect(validateTimeline(null).valid).toBe(false);
    expect(validateTimeline({ ...demoTimeline, version: 2 }).diagnostics[0]).toMatchObject({ code: "version", fix: "Upgrade the-grid-engine" });
  });
});

describe("migrateTimeline", () => {
  it("returns a current document as is and refuses unknown or future versions", () => {
    expect(migrateTimeline(demoTimeline)).toBe(demoTimeline);
    // Breakpoints are additive fields of version 1: nothing to migrate.
    expect(migrateTimeline(breakpointTimeline)).toBe(breakpointTimeline);
    expect(() => migrateTimeline({ ...demoTimeline, version: 2 })).toThrow(/newer than this package/);
    expect(() => migrateTimeline({ ...demoTimeline, version: 0 })).toThrow(TimelineError);
    expect(() => migrateTimeline({ format: "other" })).toThrow(/Not a the-grid-engine timeline/);
  });
});
