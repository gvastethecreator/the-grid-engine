import { createGridGeometry } from "../utils/grid-geometry";
import { describeTimeline, summarizeTimeline } from "./describe";
import { controlsHtml, declarations, tilesHtml, timelineCss } from "./export";
import { toCompiled, type TimelineInput } from "./keyframes";
import { sameItem, sourceOf, timelineViews } from "./model";
import { escapeHtml } from "./sanitize";
import type { CompiledTimeline, TimelineLayoutItem } from "./types";

/** Options of {@link renderTimelineReview}. */
export interface TimelineReviewOptions {
  /** Page title and heading (default `"Timeline review: <n> steps"`). */
  title?: string;
  /** Extra `<meta name content>` tags for the host that shows the page. Escaped. */
  meta?: Record<string, string>;
}

/** Stage width the still frames are drawn at, before they scale to their box. */
const FRAME_WIDTH = 1200;

const percent = (value: number, of: number) => `${Math.round((value / of) * 1e5) / 1e3}%`;

/**
 * One still frame per step, CSS only: tiles as % boxes, changed tiles outlined, tiles
 * that left dashed. With breakpoints, one frame per breakpoint (widest first), each
 * captioned with the breakpoint, its columns and the layout it shows.
 */
function frames(compiled: CompiledTimeline): string[] {
  const { document: doc } = compiled;
  const views = timelineViews(doc);
  if (!compiled.breakpoints.length) return doc.steps.map((_, index) => frame(compiled, views[0].layouts, index));
  return doc.steps.map((_, index) =>
    compiled.breakpoints
      .map((bp, view) => {
        const caption = `${bp.name} · ${bp.geometry.cols} columns · ${sourceOf(views[view + 1].keys[index])}`;
        // Drawn at the top of the breakpoint's width range, so its columns keep their shape.
        const width = view ? compiled.breakpoints[view - 1].minWidth - 1 : Math.max(FRAME_WIDTH, bp.minWidth);
        const still = frame({ ...compiled, ...bp }, views[view + 1].layouts, index, width);
        return `<figure class="tl-bp" data-breakpoint="${escapeHtml(bp.name)}">${still}<figcaption>${escapeHtml(caption)}</figcaption></figure>`;
      })
      .join(""),
  );
}

/** The still frame of step `index` for one geometry, its layouts by step, and a stage width. */
function frame(
  compiled: CompiledTimeline,
  layouts: Map<string, TimelineLayoutItem>[],
  index: number,
  width = FRAME_WIDTH,
): string {
  const { document: doc, height } = compiled;
  const grid = createGridGeometry({ ...compiled.geometry, width });
  const step = doc.steps[index];
  const boxes = doc.tiles.flatMap((tile, tileIndex) => {
    const prev = index > 0 ? layouts[index - 1].get(tile.id) : undefined;
    const item = layouts[index].get(tile.id) ?? prev;
    if (!item) return [];
    const gone = !layouts[index].has(tile.id);
    const changed = index > 0 && !gone && !sameItem(prev, item);
    const rect = grid.itemRect(item);
    const style = declarations(
      {
        left: percent(rect.left, width),
        top: percent(rect.top, height),
        width: percent(rect.width, width),
        height: percent(rect.height, height),
        zIndex: item.z ?? 0,
        background: gone ? undefined : tile.style?.background,
        color: gone ? undefined : tile.style?.color,
      },
      `tiles[${tileIndex}].style`,
    );
    const kind = gone ? " tl-gone" : changed ? " tl-changed" : "";
    return [`<span class="tl-box${kind}" style="${escapeHtml(style)}">${escapeHtml(tile.id)}</span>`];
  });
  return `<a class="tl-frame" href="#t=${compiled.steps[index].reached}" style="aspect-ratio:${width}/${height}" aria-label="Show ${escapeHtml(step.id)} in the preview">${boxes.join("")}</a>`;
}

const STYLE = `/* Colors come from the text color, so the page reads on a light or dark host and in either system theme. */
:root{color-scheme:light dark;--muted:color-mix(in srgb,currentColor 68%,transparent);--line:color-mix(in srgb,currentColor 22%,transparent);--stage:color-mix(in srgb,currentColor 8%,transparent);--accent:#3d74e0}
body{margin:0;font:15px/1.5 system-ui,sans-serif}
main{max-width:720px;margin:0 auto;padding:24px 16px 48px}
h1{font-size:1.6rem;line-height:1.25;margin:4px 0 8px}
h2{font-size:1.15rem;margin:32px 0 12px}
p,li{overflow-wrap:anywhere}
.tl-eyebrow{margin:0;font-size:.8rem;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.tl-lede,.tl-muted{color:var(--muted)}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.tl-stage{background:var(--stage);border-radius:8px}
.tl-tile{padding:8px;border-radius:6px;color:#fff;background:#556070;display:flex;flex-direction:column;gap:2px;overflow:hidden;font-size:13px;line-height:1.3}
.tl-tile::before{content:attr(data-tile);font:600 11px/1.2 ui-monospace,monospace;opacity:.8}
.tl-tile>*{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tl-tile span{opacity:.85;font-size:12px}
.tl-tile img{max-width:100%;min-height:0;object-fit:cover}
.tl-controls{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin-top:12px}
.tl-controls button{min-height:32px;min-width:72px;font:inherit}
.tl-controls input{flex:1 1 160px;min-width:0}
.tl-controls output{white-space:nowrap;font-variant-numeric:tabular-nums}
.tl-steps{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 0;padding:0;list-style:none}
.tl-steps a{display:inline-block;padding:3px 10px;min-height:24px;border:1px solid var(--line);border-radius:999px;color:inherit;text-decoration:none;white-space:nowrap}
.tl-steps a[aria-current]{border-color:var(--accent);color:var(--accent)}
.tl-cast{display:flex;flex-wrap:wrap;gap:8px 16px;padding:0;list-style:none}
.tl-cast li{display:flex;gap:6px;align-items:center;min-width:0}
.tl-swatch{flex:none;width:12px;height:12px;border-radius:3px;background:#556070}
code{font:600 .9em ui-monospace,monospace}
.tl-frames{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:20px;margin:0;padding:0;list-style:none}
.tl-frames li{min-width:0}
.tl-frame{display:block;position:relative;background:var(--stage);border-radius:6px;overflow:hidden}
.tl-box{position:absolute;box-sizing:border-box;padding:1px 4px;border-radius:3px;background:#556070;color:#fff;font:600 10px/1.2 ui-monospace,monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tl-changed{outline:2px solid var(--accent);outline-offset:-2px}
.tl-gone{background:transparent;border:1px dashed var(--muted);color:var(--muted)}
.tl-bp{margin:0 0 8px}
.tl-bp figcaption{font-size:.8rem;color:var(--muted)}
.tl-frames h3{font-size:1rem;margin:8px 0 0}
.tl-frames p{margin:2px 0;font-size:.9rem}
.tl-frames ul{margin:4px 0 0;padding-left:18px;font-size:.9rem}
pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:.85rem;background:var(--stage);padding:12px;border-radius:6px}`;

/**
 * One self-contained HTML page to review a timeline with a person: the preview from
 * `exportTimelineHtml` with play, pause, scrub and one link per step (`#t=<ms>` pauses
 * there), a CSS-only still frame of each step with what changes in it, the cast, and
 * the `describeTimeline` text. Steps and tiles carry their ids as stable tags, so the
 * reviewer can answer "at s2, b enters earlier". Same escaping and sanitizing as the
 * HTML export. Under reduced motion the preview shows the poster step until Play.
 */
export function renderTimelineReview(input: TimelineInput, options: TimelineReviewOptions = {}): string {
  const compiled = toCompiled(input);
  const { document: doc, steps } = compiled;
  const summary = summarizeTimeline(compiled);
  const title = options.title ?? `Timeline review: ${doc.steps.length} steps`;
  const meta = Object.entries(options.meta ?? {})
    .map(([name, content]) => `\n<meta name="${escapeHtml(name)}" content="${escapeHtml(content)}">`)
    .join("");
  const stills = frames(compiled);
  // A tile line, without the breakpoints line or a `[lg, md]` group prefix.
  const tileLine = (lines: string[]) => lines.find((line) => !line.startsWith("breakpoints:"))?.replace(/^\[[^\]]*\] /, "") ?? "";
  const example = summary.steps.find((step, index) => index > 0 && !tileLine(step.lines).startsWith("no "));
  const exampleTile = example ? tileLine(example.lines).split(" ")[0] : doc.tiles[0].id;

  const stepLinks = steps
    .map((step) => `<li><a href="#t=${step.reached}" data-step="${escapeHtml(step.id)}">${escapeHtml(step.id)} · ${escapeHtml(step.label)}</a></li>`)
    .join("\n");
  const cast = doc.tiles
    .map(
      (tile, index) =>
        `<li><span class="tl-swatch" style="${escapeHtml(declarations({ background: tile.style?.background }, `tiles[${index}].style`))}"></span><code>${escapeHtml(tile.id)}</code> ${escapeHtml(tile.label ?? tile.id)}</li>`,
    )
    .join("\n");
  const stepCards = summary.steps
    .map(
      (step, index) => `<li id="step-${escapeHtml(step.id)}">
${stills[index]}
<h3><code>${escapeHtml(step.id)}</code> ${escapeHtml(step.label)}</h3>
<p class="tl-muted">${escapeHtml(step.times)}</p>
<ul>${step.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>
</li>`,
    )
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">${meta}
<title>${escapeHtml(title)}</title>
<style>
${STYLE}
${timelineCss(compiled)}
</style>
</head>
<body>
<main>
<header>
<p class="tl-eyebrow">Timeline review</p>
<h1>${escapeHtml(title)}</h1>
<p class="tl-lede">${escapeHtml(summary.overview)}</p>
</header>
<h2>Preview</h2>
<div class="tl-stage">
${tilesHtml(compiled)}
</div>
${controlsHtml(compiled)}
<ul class="tl-steps" aria-label="Go to step">
${stepLinks}
</ul>
<p class="tl-muted">Each tile shows its id. To ask for a change, name the step and the tile, for example “at ${escapeHtml(example?.id ?? steps[0].id)}, ${escapeHtml(exampleTile)} starts later”.</p>
<h2>Tiles</h2>
<ul class="tl-cast">
${cast}
</ul>
<h2>Steps</h2>
<p class="tl-muted">Each frame is the layout when the step ends${compiled.breakpoints.length ? ", one per breakpoint, labeled with the layout it shows" : ""}. Outlined tiles change in that step; dashed ones leave. Select a frame to see it in the preview.</p>
<ol class="tl-frames">
${stepCards}
</ol>
<h2>Text summary</h2>
<pre>${escapeHtml(describeTimeline(compiled))}</pre>
</main>
</body>
</html>
`;
}
