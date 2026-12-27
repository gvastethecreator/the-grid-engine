import { describe, expect, it } from "vitest";
import type { TimelineDocument } from "../timeline";
import { describeTimeline, renderTimelineReview } from "../timeline/tools";
import { breakpointTimeline, demoTimeline } from "./timeline-fixture";

const small: TimelineDocument = {
  format: "the-grid-engine/timeline",
  version: 1,
  geometry: { cols: 12, rowHeight: 40, margin: [8, 8] },
  tiles: [{ id: "a", label: "Alpha" }, { id: "b" }, { id: "c" }],
  steps: [
    { id: "s0", layout: [{ i: "a", x: 0, y: 0, w: 2, h: 1 }, { i: "b", x: 4, y: 0, w: 2, h: 1 }] },
    {
      id: "s1",
      label: "Swap",
      layout: [{ i: "a", x: 0, y: 0, w: 2, h: 1, z: 2 }, { i: "c", x: 8, y: 0, w: 2, h: 2 }],
      duration: 200,
      stagger: 50,
      exit: "scale",
      overrides: { c: { enter: "none", easing: { type: "spring", damping: 20 }, duration: 250 } },
      hold: 100,
    },
    { id: "s2", layout: [{ i: "a", x: 0, y: 0, w: 2, h: 1, z: 2 }, { i: "c", x: 8, y: 0, w: 2, h: 2 }] },
  ],
};

describe("describeTimeline", () => {
  it("names each change with its tile, delay, duration and easing", () => {
    expect(describeTimeline(small)).toBe(
      [
        "3 tiles, 3 steps, 450 ms. Grid: 12 columns, rows 40 px, gaps 8×8 px. Poster: s2.",
        'Tiles: a "Alpha", b, c.',
        "s0: 0–0 ms",
        "  - shows a (0,0) 2×1, b (4,0) 2×1",
        "  - hidden: c",
        's1 "Swap": 0–350 ms, then holds 100 ms',
        "  - a goes to layer 2: +0 ms, 200 ms, cubic-bezier(0.77, 0, 0.175, 1)",
        "  - b exits (scale) from (4,0) 2×1: +50 ms, 200 ms, cubic-bezier(0.77, 0, 0.175, 1)",
        "  - c enters (none) at (8,0) 2×2: +100 ms, 250 ms, spring (damping 20)",
        "s2: 450–450 ms",
        "  - no tile changes",
      ].join("\n"),
    );
  });

  it("names the layout each breakpoint shows and groups breakpoints by what changes", () => {
    const text = describeTimeline(breakpointTimeline);
    expect(text).toContain("Breakpoints: lg from 900 px (12 columns), md from 600 px (8 columns), sm from 0 px (4 columns). Poster: s2.");
    expect(text).toContain(
      [
        "s2: 1000–1300 ms",
        "  - breakpoints: lg → layout, md → layouts.md, sm → layouts.sm",
        "  - [lg, md] no tile changes",
        "  - [sm] c resizes 4×1→2×1: +0 ms, 300 ms, cubic-bezier(0.77, 0, 0.175, 1)",
      ].join("\n"),
    );
    expect(text).toContain("  - [md] c enters (fade) at (0,2) 8×1: +200 ms, 400 ms, cubic-bezier(0.77, 0, 0.175, 1)");
    expect(text).toContain("  - [lg, md] shows a (0,0) 4×2, b (4,0) 4×2\n  - [lg, md] hidden: c\n  - [sm] shows a (0,0) 4×2, b (0,2) 4×2");
  });

  it("summarizes the spike fixture", () => {
    expect(describeTimeline(demoTimeline)).toMatchSnapshot();
  });
});

describe("renderTimelineReview", () => {
  it("renders the fixture review page", () => {
    expect(renderTimelineReview(demoTimeline, { title: "Timeline review: 5-tile demo" })).toMatchSnapshot();
  });

  it("draws one captioned frame per breakpoint for each step", () => {
    const html = renderTimelineReview(breakpointTimeline);
    expect(html.match(/<figure class="tl-bp"/g)).toHaveLength(9);
    expect(html).toContain('<figure class="tl-bp" data-breakpoint="md"><a class="tl-frame" href="#t=0" style="aspect-ratio:899/152"');
    expect(html).toContain("<figcaption>md · 8 columns · layout</figcaption>");
    expect(html).toContain("<figcaption>sm · 4 columns · layouts.sm</figcaption>");
    expect(html).toContain("“at s1, a starts later”");
  });

  it("tags steps and tiles and escapes every piece of user content", () => {
    const hostile: TimelineDocument = {
      ...small,
      tiles: [
        { id: "a", label: "<img src=x onerror=alert(1)>", content: { kind: "html", html: "<b>ok</b><script>alert(2)</script>" } },
        { id: "b", style: { background: "#123456" } },
        { id: "c" },
      ],
      steps: small.steps.map((step, index) => (index === 1 ? { ...step, label: "</h3><script>alert(3)</script>" } : step)),
    };
    const html = renderTimelineReview(hostile, { title: "<script>alert(4)</script>", meta: { 'x"><script>': '"><script>' } });
    expect(html.match(/<script/g)).toHaveLength(1); // the preview controls
    expect(html).not.toMatch(/<(img|svg|iframe)|<[^>]*\son\w+=/i);
    expect(html).toContain('<meta name="x&quot;&gt;&lt;script&gt;" content="&quot;&gt;&lt;script&gt;">');
    // Stable tags: step links seek to the step's reached time; frames draw tiles by id.
    expect(html).toContain('<a href="#t=350" data-step="s1">s1 · &lt;/h3&gt;&lt;script&gt;alert(3)&lt;/script&gt;</a>');
    expect(html).toContain('<span class="tl-box tl-gone" style="left:');
    expect(html).toMatch(/<span class="tl-box tl-changed" style="[^"]*">c<\/span>/);
    expect(html).toContain('<span class="tl-swatch" style="background:#123456"></span><code>b</code>');

    const unsafe = { ...small, tiles: [{ id: "a", style: { color: "red;}x{" } }, ...small.tiles.slice(1)] };
    expect(() => renderTimelineReview(unsafe)).toThrow(/Unsafe CSS/);
  });
});
