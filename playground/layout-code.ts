import type { Layout, LayoutInput, LayoutItem, ResponsiveLayouts } from "the-grid-engine";
import type { TimelineDocument } from "the-grid-engine/timeline";
import { EDGES, ENGINE_DEFAULTS, type BoardSettings } from "./playground-presets";

/** The code panel prints what `boardCode` returns, and Copy copies the same string. */

const ITEM_KEYS = ["i", "x", "y", "w", "h", "minW", "minH", "maxW", "maxH", "static", "z"] as const;

function itemCode(item: LayoutItem): string {
  const fields = ITEM_KEYS.filter((key) => {
    const value = item[key];
    return value !== undefined && value !== false && !(key === "z" && value === 0);
  }).map((key) => `${key}: ${JSON.stringify(item[key])}`);
  return `{ ${fields.join(", ")} }`;
}

const layoutLines = (layout: LayoutInput, indent: string) => layout.map((item) => `${indent}${itemCode(item)},`);

/** One line per prop that differs from the engine default. */
function settingProps(settings: BoardSettings, touch = false): string[] {
  const props: string[] = [];
  if (touch) props.push("dragHandleConfig={{ enabled: true, size: 28 }}");
  const isDefault = (key: keyof BoardSettings) => settings[key] === ENGINE_DEFAULTS[key];
  if (settings.maxRows !== null) props.push(`maxRows={${settings.maxRows}}`);
  if (!isDefault("gap")) props.push(`margin={[${settings.gap}, ${settings.gap}]}`);
  props.push(`collisionMode="${settings.collisionMode}"`);
  if (settings.collisionMode === "overlap") props.push('overlapLayering="bring-to-front"');
  if (!isDefault("resizeNeighbors")) props.push(`resizeNeighbors="${settings.resizeNeighbors}"`);
  if (!isDefault("compactType")) props.push(`compactType="${settings.compactType}"`);
  if (settings.handles === "none") props.push("isResizable={false}");
  if (!isDefault("feedbackPreset")) props.push(`feedbackPreset="${settings.feedbackPreset}"`);
  if (settings.animationEngine === "gsap") props.push("animationRuntime={runtime}");
  if (!isDefault("animationEngine")) props.push(`animationEngine="${settings.animationEngine}"`);
  if (!isDefault("stiffness")) props.push(`animationStiffness={${settings.stiffness}}`);
  if (!isDefault("damping")) props.push(`animationDamping={${settings.damping}}`);
  if (settings.smoothingMs > 0) props.push(`dragPhysics={{ smoothingMs: ${settings.smoothingMs} }}`);
  if (settings.slowMotion) props.push("durationScale={4}");
  if (settings.alwaysShowGrid) props.push("alwaysShowGrid");
  if (!isDefault("reducedMotion")) props.push(`reducedMotion="${settings.reducedMotion}"`);
  return props;
}

const GSAP_IMPORTS = ['import { GSAPAdapter } from "the-grid-engine/gsap"; // needs: pnpm add gsap'];
const GSAP_SETUP = ["const runtime = createAnimationRuntime();", "runtime.register(GSAPAdapter);", ""];

const TILES = [
  "        {layout.map((item) => (",
  '          <div key={item.i} style={{ height: "100%", borderRadius: 8, background: "#333", color: "#eee" }}>',
  "            {item.i}",
  "          </div>",
  "        ))}",
];

const LANE_RULE = [
  "// A car rolls along its own lane and stops at the first car in the way.",
  "const stayInLane = (layout: Layout) => (next: LayoutItem) => {",
  "  const car = layout.find((item) => item.i === next.i);",
  "  if (!car) return next;",
  '  const axis = car.w > car.h ? "x" : "y";',
  "  const others = layout.filter((item) => item.i !== car.i);",
  "  const free = (at: LayoutItem) =>",
  "    others.every((o) => at.x >= o.x + o.w || o.x >= at.x + at.w || at.y >= o.y + o.h || o.y >= at.y + at.h);",
  "  const step = Math.sign(next[axis] - car[axis]);",
  "  let at = { ...next, x: car.x, y: car.y };",
  "  while (at[axis] !== next[axis]) {",
  "    const ahead = { ...at, [axis]: at[axis] + step };",
  "    if (!free(ahead)) break;",
  "    at = ahead;",
  "  }",
  "  return at;",
  "};",
  "",
];

export type BoardCodeOptions = {
  /** Car park: keep each car in its lane. */
  lanes?: boolean;
  /** Tiles can be locked and deleted from their own buttons. */
  controls?: boolean;
  touch?: boolean;
};

/** A complete component for one board: paste it in a React app and it runs. */
export function boardCode(layout: Layout, settings: BoardSettings, options: BoardCodeOptions = {}): string {
  const gsap = settings.animationEngine === "gsap";
  const values = ["GridEngine", ...(gsap ? ["createAnimationRuntime"] : [])];
  const edges = settings.handles === "edges";
  const types = ["type Layout", ...(options.lanes ? ["type LayoutItem"] : []), ...(edges ? ["type ResizeHandleAxis"] : [])];
  const props = settingProps(settings, options.touch);
  if (options.lanes) props.push("layoutConstraints={{ custom: stayInLane(layout) }}");
  if (options.controls) {
    props.push(
      "controlsConfig={{ lock: { enabled: true }, delete: { enabled: true } }}",
      "onItemDelete={(id) => setLayout((now) => now.filter((item) => item.i !== id))}",
      "onItemLockToggle={(id, locked) =>",
      "  setLayout((now) => now.map((item) => (item.i === id ? { ...item, static: locked } : item)))",
      "}",
    );
  }
  return [
    'import { useState } from "react";',
    `import { ${[...values, ...types].join(", ")} } from "the-grid-engine";`,
    ...(gsap ? GSAP_IMPORTS : []),
    'import { useContainerWidth } from "the-grid-engine/hooks";',
    'import "the-grid-engine/styles.css";',
    "",
    ...(edges ? [`const edges: ResizeHandleAxis[] = [${EDGES.map((edge) => `"${edge}"`).join(", ")}];`, ""] : []),
    "const initialLayout: Layout = [",
    ...layoutLines(layout, "  "),
    edges ? "].map((item) => ({ ...item, resizeHandles: edges }));" : "];",
    "",
    ...(gsap ? GSAP_SETUP : []),
    ...(options.lanes ? LANE_RULE : []),
    "export function Board() {",
    "  const [layout, setLayout] = useState(initialLayout);",
    "  const { containerRef, width } = useContainerWidth();",
    "",
    "  return (",
    "    <div ref={containerRef}>",
    "      <GridEngine",
    "        width={width}",
    `        cols={${settings.cols}}`,
    "        squareCells",
    ...props.map((prop) => `        ${prop}`),
    "        layout={layout}",
    "        onLayoutChange={setLayout}",
    "      >",
    ...TILES,
    "      </GridEngine>",
    "    </div>",
    "  );",
    "}",
    "",
  ].join("\n");
}

const record = (value: Record<string, number>) =>
  `{ ${Object.entries(value)
    .map(([key, entry]) => `${key}: ${entry}`)
    .join(", ")} }`;

/** The same, for a board with one layout per screen size. */
export function screensCode(
  layouts: ResponsiveLayouts,
  breakpoints: Record<string, number>,
  cols: Record<string, number>,
  rowHeight: number,
  settings: BoardSettings,
  touch = false,
): string {
  const gsap = settings.animationEngine === "gsap";
  return [
    'import { useState } from "react";',
    `import { ResponsiveGridEngine, ${gsap ? "createAnimationRuntime, " : ""}type ResponsiveLayouts } from "the-grid-engine";`,
    ...(gsap ? GSAP_IMPORTS : []),
    'import "the-grid-engine/styles.css";',
    "",
    "const initialLayouts: ResponsiveLayouts = {",
    ...Object.entries(layouts).flatMap(([name, layout]) => [`  ${name}: [`, ...layoutLines(layout ?? [], "    "), "  ],"]),
    "};",
    "",
    ...(gsap ? GSAP_SETUP : []),
    "export function Board() {",
    "  const [layouts, setLayouts] = useState(initialLayouts);",
    "",
    "  return (",
    "    <ResponsiveGridEngine",
    `      breakpoints={${record(breakpoints)}}`,
    `      cols={${record(cols)}}`,
    `      rowHeight={${rowHeight}}`,
    ...settingProps(settings, touch).map((prop) => `      ${prop}`),
    "      layouts={layouts}",
    "      onLayoutChange={(_, next) => setLayouts(next)}",
    "    >",
    `      {${JSON.stringify((Object.values(layouts)[0] ?? []).map((item) => item.i))}.map((id) => (`,
    '        <div key={id} style={{ height: "100%", borderRadius: 8, background: "#333", color: "#eee" }}>',
    "          {id}",
    "        </div>",
    "      ))}",
    "    </ResponsiveGridEngine>",
    "  );",
    "}",
    "",
  ].join("\n");
}

/** A timeline document with the player that runs it. No React. */
export function timelineCode(doc: TimelineDocument): string {
  const easing = (step: TimelineDocument["steps"][number]) =>
    step.easing ? [`      easing: ${JSON.stringify(step.easing).replaceAll('"type"', "type").replaceAll('"stiffness"', "stiffness").replaceAll('"damping"', "damping").replaceAll(/([:,])(?=\S)/g, "$1 ")},`] : [];
  const field = (name: string, value: unknown) => (value === undefined ? [] : [`      ${name}: ${JSON.stringify(value)},`]);
  return [
    'import { createTimelinePlayer, type TimelineDocument } from "the-grid-engine/timeline";',
    "",
    "const timeline: TimelineDocument = {",
    `  format: "${doc.format}",`,
    `  version: ${doc.version},`,
    `  geometry: { cols: ${doc.geometry.cols}, rowHeight: ${doc.geometry.rowHeight}, margin: [${doc.geometry.margin?.join(", ")}] },`,
    `  loop: ${doc.loop ?? false},`,
    ...(doc.poster ? [`  poster: "${doc.poster}",`] : []),
    "  tiles: [",
    ...doc.tiles.map(
      ({ id, style }) => `    { id: "${id}", style: { background: "${style?.background}", color: "${style?.color}" } },`,
    ),
    "  ],",
    "  steps: [",
    ...doc.steps.flatMap((step) => [
      "    {",
      `      id: "${step.id}",`,
      "      layout: [",
      ...layoutLines(step.layout as LayoutInput, "        "),
      "      ],",
      ...easing(step),
      ...field("duration", step.duration),
      ...field("stagger", step.stagger),
      ...field("hold", step.hold),
      "    },",
    ]),
    "  ],",
    "};",
    "",
    'const stage = document.querySelector<HTMLElement>("#stage")!;',
    "export const player = createTimelinePlayer(timeline, stage, { autoplay: true });",
    "",
  ].join("\n");
}
