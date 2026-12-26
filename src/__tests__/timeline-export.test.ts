import { describe, expect, it } from "vitest";
import {
  exportTimelineHtml,
  exportTimelineModule,
  sanitizeHtml,
  TimelineError,
  type TimelineDocument,
} from "../timeline";
import { breakpointTimeline, demoTimeline } from "./timeline-fixture";

const styleOf = (html: string) => html.slice(html.indexOf("<style>") + 7, html.indexOf("</style>"));
const keyframesOf = (css: string, index: number) => css.slice(css.indexOf(`@keyframes tl-k${index}{`)).split("\n}")[0];

const hostile: TimelineDocument = {
  ...demoTimeline,
  tiles: [
    {
      id: 'a"><script>alert(1)</script>',
      label: "<img src=x onerror=alert(1)>",
      content: {
        kind: "html",
        html: `<p onclick="x" class='k'>hi &amp; <b title='"><x'>ok</b><script>alert(1)</script><a href="javascript:alert(1)">l</a><img src=x onerror=y><style>body{}</style><!-- c --><svg><script>z</script></svg> 1 < 2`,
      },
    },
    { id: "b", label: "</div></main><script>alert(2)</script>", content: { kind: "image", src: "java\tscript:alert(1)", alt: "x" } },
    // Only background and color reach the CSS: other style keys are never written.
    { id: "c", content: { kind: "text", text: "</title><script>alert(3)</script>" }, style: { "}body{x": "red" } as never },
    ...demoTimeline.tiles.slice(3),
  ],
  steps: demoTimeline.steps.map((step) => ({
    ...step,
    layout: step.layout.map((item) =>
      item.i === "a" ? { ...item, i: 'a"><script>alert(1)</script>' } : item,
    ),
  })),
};

describe("exportTimelineHtml", () => {
  it("writes the fixture as keyframes in % + px units with poster base styles", () => {
    expect(styleOf(exportTimelineHtml(demoTimeline))).toMatchSnapshot();
  });

  it("keeps jumps as two selectors and gives linear() a cubic-bezier fallback", () => {
    const css = styleOf(
      exportTimelineHtml({
        ...demoTimeline,
        tiles: [{ id: "a" }],
        steps: [
          { id: "s0", layout: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }], hold: 100 },
          { id: "s1", layout: [{ i: "a", x: 4, y: 0, w: 1, h: 1 }], easing: "spring" },
          { id: "s2", layout: [{ i: "a", x: 8, y: 0, w: 1, h: 1 }], duration: 0 },
        ],
      }),
    );
    const frames = keyframesOf(css, 0).split("\n").slice(1);
    const selectors = frames.map((frame) => frame.slice(0, frame.indexOf("{")));
    expect(new Set(selectors).size).toBe(selectors.length);
    expect(selectors.slice(-2)).toEqual(["99.9999%", "100%"]);
    expect(frames[1]).toMatch(/animation-timing-function:cubic-bezier\(0\.22, 1, 0\.36, 1\);animation-timing-function:linear\(/);
  });

  it("switches breakpoints with container queries: the narrowest by default, wider ones override", () => {
    const css = styleOf(exportTimelineHtml(breakpointTimeline));
    expect(css).toContain(".tl-stage{position:relative;container-type:inline-size}");
    const md = css.indexOf("@container (min-width:600px){");
    const lg = css.indexOf("@container (min-width:900px){");
    expect(0).toBeLessThan(md);
    expect(md).toBeLessThan(lg);
    // Default rules: sm (4 columns) with colors, its height and its own keyframes.
    const base = css.slice(0, md);
    expect(base).toContain('.tl-stage::before{content:"";display:block;height:248px}');
    expect(base).toMatch(/\.tl-t0\{background:#3b6fd8;[^}]*animation-name:tl-k0-0\}/);
    // md: 8 columns, c spans all of them below a and b.
    expect(css.slice(md, css.indexOf("\n}", md))).toMatch(/height:152px\}\n[^]*\.tl-t2\{[^}]*top:104px;width:calc\(100% - 16px\)[^}]*animation-name:tl-k2-1\}/);
    expect(css.slice(lg)).toMatch(/height:104px\}\n\.tl-t0\{[^}]*animation-name:tl-k0-2\}/);
    expect(css.match(/@keyframes tl-k\d-\d\{/g)).toHaveLength(9);
  });

  it("escapes and sanitizes every piece of user content", () => {
    const html = exportTimelineHtml(hostile, { title: "</title><script>alert(0)</script>" });
    expect(html.match(/<script/g)).toHaveLength(1); // the controls script
    // No live tag of the hostile kind and no handler inside any tag; escaped text may still mention them.
    expect(html).not.toMatch(/<(img|svg|a |iframe)|<[^>]*\son\w+=|javascript:|<style>body/i);
    expect(html).not.toContain("}body{x");
    expect(html).toContain("<title>&lt;/title&gt;&lt;script&gt;alert(0)&lt;/script&gt;</title>");
    expect(html).toContain('data-tile="a&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;"');
    expect(html).toContain('<div><p class="k">hi &amp; <b title="&quot;&gt;&lt;x">ok</b>l 1 &lt; 2</p></div>');
    expect(html).toContain('data-tile="b"><strong>&lt;/div&gt;&lt;/main&gt;&lt;script&gt;alert(2)&lt;/script&gt;</strong></div>');

    const unsafeColor = { ...demoTimeline, tiles: [{ ...demoTimeline.tiles[0], style: { background: "red;}body{x:y" } }, ...demoTimeline.tiles.slice(1)] };
    expect(() => exportTimelineHtml(unsafeColor)).toThrow(TimelineError);
  });
});

describe("exportTimelineModule", () => {
  it("embeds the document and sanitized markup with no way out of a script tag", () => {
    const code = exportTimelineModule(hostile);
    expect(code).not.toContain("<");
    expect(code).toContain("export function mount(stage, options = {})");
    const tiles = JSON.parse(code.slice(code.indexOf("const TILES = ") + 14, code.indexOf(";\n\nexport function mount")));
    expect(tiles[2].html).toBe("<strong>c</strong><span>&lt;/title&gt;&lt;script&gt;alert(3)&lt;/script&gt;</span>");
    expect(tiles[0].frames[0]).toMatchObject({ offset: 0, left: "12px", width: "calc(33.333% - 16px)", transform: "scale(1)" });
  });
});

describe("exportTimelineModule with breakpoints", () => {
  it("embeds each breakpoint's frames and the engine resolver, which runs on its own", () => {
    const code = exportTimelineModule(breakpointTimeline);
    const data = code.slice(code.indexOf("const BREAKPOINTS"), code.indexOf("const TILES"));
    const breakpoints: { name: string; minWidth: number; height: number }[] = JSON.parse(data.slice(data.indexOf("= ") + 2, data.indexOf(";\n")));
    expect(breakpoints.map(({ name, minWidth, height }) => [name, minWidth, height])).toEqual([
      ["lg", 900, 104],
      ["md", 600, 152],
      ["sm", 0, 248],
    ]);
    const pick = new Function(`${data}; return (width) => resolveBreakpoint(width, WIDTHS, NAMES);`)();
    expect([1400, 900, 899, 600, 0].map(pick)).toEqual(["lg", "lg", "md", "md", "sm"]);
  });
});

describe("sanitizeHtml", () => {
  it.each([
    ["<b>unclosed <i>tags", "<b>unclosed <i>tags</i></b>"],
    ["</p>stray close<br/>&copy; &bogus <x", "stray close<br>&copy; &amp;bogus &lt;x"],
    ['<scr<script>ipt>alert(1)</script>', "ipt&gt;alert(1)"],
    ["<iframe src=x></iframe><template><b>t</b></template>after", "after"],
    ['<span class="a" style="color:red" data-x=1>s</span>', '<span class="a">s</span>'],
  ])("%s", (input, output) => {
    expect(sanitizeHtml(input)).toBe(output);
  });
});
