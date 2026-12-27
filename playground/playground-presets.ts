import type {
  CollisionMode,
  CompactType,
  FeedbackPreset,
  GridEngineProps,
  Layout,
  LayoutItem,
  ReducedMotionMode,
  ResizeHandleAxis,
  ResizeNeighbors,
  ResponsiveLayouts,
} from "the-grid-engine";
import { TIMELINE_FORMAT, TIMELINE_VERSION, type TimelineDocument } from "the-grid-engine/timeline";

/** Everything the "Rules" panel can change. Each field maps to one engine prop in the copied code. */
export type BoardSettings = {
  collisionMode: CollisionMode;
  resizeNeighbors: ResizeNeighbors;
  compactType: CompactType;
  cols: number;
  /** Row limit (`maxRows`), or null for a board that grows. */
  maxRows: number | null;
  gap: number;
  /** Where a tile can be grabbed to resize it. The engine default is its bottom right corner. */
  handles: "corner" | "edges" | "none";
  feedbackPreset: FeedbackPreset;
  animationEngine: NonNullable<GridEngineProps["animationEngine"]>;
  stiffness: number;
  damping: number;
  smoothingMs: number;
  slowMotion: boolean;
  alwaysShowGrid: boolean;
  reducedMotion: ReducedMotionMode;
};

export const EDGES: ResizeHandleAxis[] = ["n", "e", "s", "w", "ne", "nw", "se", "sw"];

export const ENGINE_DEFAULTS: BoardSettings = {
  collisionMode: "push",
  resizeNeighbors: "push",
  compactType: null,
  cols: 12,
  maxRows: null,
  gap: 10,
  handles: "corner",
  feedbackPreset: "marked",
  animationEngine: "waapi",
  stiffness: 600,
  damping: 40,
  smoothingMs: 0,
  slowMotion: false,
  alwaysShowGrid: false,
  reducedMotion: "system",
};

/** One layout with the grid it was drawn for. */
export type BoardSize = { cols: number; rows: number; layout: Layout };

export type SceneId =
  | "push"
  | "swap"
  | "fluid"
  | "blocking"
  | "overlap"
  | "shrink"
  | "screens"
  | "timeline"
  | "yours";

export type Scene = {
  id: SceneId;
  name: string;
  /** The prop this scene is about, shown under the name. */
  prop: string;
  /** What happens, in one line. */
  rule: string;
  /** What to do first. */
  todo: string;
  /** The accent tile: the one to grab. */
  hero: string;
  wide: BoardSize;
  /** Layout for narrow screens. */
  phone?: BoardSize;
  settings: Partial<BoardSettings>;
};

const tile = (i: string, x: number, y: number, w: number, h: number, more?: Partial<LayoutItem>): LayoutItem => ({
  i,
  x,
  y,
  w,
  h,
  ...more,
});

/** Small seeded random, so the same board comes back on every reset. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

// --- Swap: a picture cut in pieces -----------------------------------------

export const PICTURE = { cols: 4, rows: 3 };
const PICTURE_ORDER = [5, 2, 8, 0, 10, 7, 1, 11, 3, 6, 9, 4];

/** Piece `p0` belongs in the first cell, `p1` in the second, and so on. */
export const pieceHome = (id: string) => {
  const index = Number(id.slice(1));
  return { x: index % PICTURE.cols, y: Math.floor(index / PICTURE.cols) };
};

export const pictureSolved = (layout: Layout) =>
  layout.every((item) => {
    const home = pieceHome(item.i);
    return item.x === home.x && item.y === home.y;
  });

// --- Fluid: as many bricks as you want --------------------------------------

export const BRICK_COUNTS = [40, 120, 240, 400] as const;

/** Packs `count` bricks from the top, with one 4×2 accent brick low in the wall. */
export function brickWall(count: number, narrow = false): BoardSize {
  const cols = Math.max(narrow ? 10 : 18, Math.round(Math.sqrt(count * 2.6 * (narrow ? 0.9 : 2.1))));
  const random = seeded(count * 31 + cols);
  const taken = new Set<number>();
  const layout: Layout = [];
  const heroAt = Math.floor(count * 0.62);
  for (let cell = 0; layout.length < count; cell += 1) {
    if (taken.has(cell)) continue;
    const x = cell % cols;
    const y = Math.floor(cell / cols);
    let room = 1;
    while (room < 4 && x + room < cols && !taken.has(cell + room)) room += 1;
    const isHero = layout.length >= heroAt && room >= 4 && !layout.some((item) => item.i === "hero");
    const w = isHero ? 4 : Math.min(room, 1 + Math.floor(random() * 4));
    const h = isHero ? 2 : random() < 0.28 ? 2 : 1;
    for (let dy = 0; dy < h; dy += 1) for (let dx = 0; dx < w; dx += 1) taken.add(cell + dx + dy * cols);
    layout.push(tile(isHero ? "hero" : `b${layout.length}`, x, y, w, h));
  }
  return { cols, rows: Math.max(...layout.map((item) => item.y + item.h)), layout };
}

// --- Blocking: a car park with one exit -------------------------------------

/** Solvable; the shortest way out takes 8 moves (checked by search). */
export const PARKING_BEST = 8;
const PARKING: Layout = [
  tile("you", 0, 2, 2, 1),
  tile("van", 5, 0, 1, 3),
  tile("taxi", 3, 0, 2, 1),
  tile("bus", 2, 0, 1, 3),
  tile("truck", 2, 5, 3, 1),
  tile("mini", 1, 3, 1, 2),
  tile("coupe", 4, 4, 2, 1),
  tile("wagon", 1, 0, 1, 2),
  tile("hearse", 0, 3, 1, 3),
];

export const carIsOut = (layout: Layout) => layout.some((item) => item.i === "you" && item.x === 4);

/**
 * Cars roll along their own lane and stop at the first car in the way. `blocking` alone
 * refuses occupied cells; this rule also stops a car from jumping over another one.
 */
export function stayInLane(layout: Layout) {
  return (next: LayoutItem): LayoutItem | null => {
    const car = layout.find((item) => item.i === next.i);
    if (!car) return next;
    const axis = car.w > car.h ? "x" : "y";
    const others = layout.filter((item) => item.i !== car.i);
    const free = (at: LayoutItem) =>
      others.every((o) => at.x >= o.x + o.w || o.x >= at.x + at.w || at.y >= o.y + o.h || o.y >= at.y + at.h);
    const step = Math.sign(next[axis] - car[axis]);
    let at = { ...next, x: car.x, y: car.y };
    while (at[axis] !== next[axis]) {
      const ahead = { ...at, [axis]: at[axis] + step };
      if (!free(ahead)) break;
      at = ahead;
    }
    return at;
  };
}

// --- Scenes -----------------------------------------------------------------

export const SCENES: readonly Scene[] = [
  {
    id: "push",
    name: "Push",
    prop: 'collisionMode="push"',
    rule: "Whatever is in the way moves over.",
    todo: "Drop the orange oscillator on top of the tape deck.",
    hero: "osc",
    settings: { collisionMode: "push" },
    wide: {
      cols: 12,
      rows: 7,
      layout: [
        tile("osc", 0, 0, 4, 2),
        tile("knobs", 4, 0, 2, 2),
        tile("tape", 6, 0, 3, 2),
        tile("speaker", 9, 0, 3, 3),
        tile("faders", 0, 2, 3, 2),
        tile("steps", 3, 2, 6, 1),
        tile("jacks", 3, 3, 3, 1),
        tile("meter", 6, 3, 2, 1),
        tile("keys", 0, 4, 8, 2),
        tile("pads", 9, 4, 2, 2),
      ],
    },
    phone: {
      cols: 6,
      rows: 9,
      layout: [
        tile("osc", 0, 0, 4, 2),
        tile("knobs", 4, 0, 2, 2),
        tile("tape", 0, 2, 3, 2),
        tile("speaker", 3, 2, 3, 3),
        tile("faders", 0, 4, 3, 2),
        tile("meter", 3, 5, 2, 1),
        tile("steps", 0, 6, 6, 1),
        tile("keys", 0, 7, 6, 2),
      ],
    },
  },
  {
    id: "swap",
    name: "Swap",
    prop: 'collisionMode="swap"',
    rule: "Two tiles trade places. Nothing else moves.",
    todo: "Put the picture back together.",
    hero: "",
    settings: { collisionMode: "swap", maxRows: PICTURE.rows, gap: 6, handles: "none" },
    wide: {
      ...PICTURE,
      layout: PICTURE_ORDER.map((piece, at) => tile(`p${piece}`, at % PICTURE.cols, Math.floor(at / PICTURE.cols), 1, 1)),
    },
  },
  {
    id: "fluid",
    name: "Fluid",
    prop: 'collisionMode="fluid"',
    rule: "Everything flows around the tile and floats back up.",
    todo: "Stir the wall with the orange brick. Then add more bricks.",
    hero: "hero",
    settings: { collisionMode: "fluid", gap: 3, handles: "none" },
    wide: brickWall(120),
    phone: brickWall(40, true),
  },
  {
    id: "blocking",
    name: "Block",
    prop: 'collisionMode="blocking"',
    rule: "A taken cell is taken. The tile stays where it fits.",
    todo: "Get the orange car out through the gap on the right.",
    hero: "you",
    settings: { collisionMode: "blocking", maxRows: 6, gap: 6, handles: "none" },
    wide: { cols: 6, rows: 6, layout: PARKING },
  },
  {
    id: "overlap",
    name: "Overlap",
    prop: 'collisionMode="overlap"',
    rule: "Tiles pile up. The one you touch goes on top.",
    todo: "Find what is under the orange note.",
    hero: "note",
    settings: { collisionMode: "overlap", maxRows: 11, gap: 4 },
    wide: {
      cols: 18,
      rows: 11,
      layout: [
        tile("letter", 1, 1, 6, 8, { z: 1 }),
        tile("photo", 9, 0, 5, 5, { z: 2 }),
        tile("ticket", 5, 7, 6, 3, { z: 3 }),
        tile("cassette", 11, 6, 6, 4, { z: 4 }),
        tile("coin", 9, 5, 2, 2, { z: 5 }),
        tile("key", 6, 3, 3, 2, { z: 6 }),
        tile("note", 5, 2, 5, 5, { z: 7 }),
      ],
    },
    phone: {
      cols: 10,
      rows: 13,
      layout: [
        tile("letter", 0, 1, 6, 8, { z: 1 }),
        tile("photo", 5, 0, 5, 5, { z: 2 }),
        tile("ticket", 0, 9, 6, 3, { z: 3 }),
        tile("cassette", 4, 8, 6, 4, { z: 4 }),
        tile("coin", 7, 6, 2, 2, { z: 5 }),
        tile("key", 3, 4, 3, 2, { z: 6 }),
        tile("note", 2, 3, 5, 5, { z: 7 }),
      ],
    },
  },
  {
    id: "shrink",
    name: "Give way",
    prop: 'resizeNeighbors="shrink"',
    rule: "Grow a tile and its neighbours get smaller. No gaps, ever.",
    todo: "Pull an edge of the orange photo.",
    hero: "photo",
    settings: { resizeNeighbors: "shrink", maxRows: 8, gap: 8, handles: "edges" },
    wide: {
      cols: 12,
      rows: 8,
      layout: [
        tile("masthead", 0, 0, 12, 1, { static: true }),
        tile("photo", 0, 1, 6, 4, { minW: 2, minH: 2 }),
        tile("lead", 6, 1, 6, 4, { minW: 2, minH: 1 }),
        tile("weather", 0, 5, 3, 3, { minW: 2 }),
        tile("opinion", 3, 5, 5, 3, { minW: 2 }),
        tile("wanted", 8, 5, 4, 3, { minW: 2 }),
      ],
    },
    phone: {
      cols: 6,
      rows: 10,
      layout: [
        tile("masthead", 0, 0, 6, 1, { static: true }),
        tile("photo", 0, 1, 6, 3, { minW: 2, minH: 1 }),
        tile("lead", 0, 4, 6, 3, { minW: 2, minH: 1 }),
        tile("weather", 0, 7, 3, 3, { minW: 2 }),
        tile("wanted", 3, 7, 3, 3, { minW: 2 }),
      ],
    },
  },
  {
    id: "screens",
    name: "Screens",
    prop: "<ResponsiveGridEngine>",
    rule: "One layout per screen size. It picks the right one.",
    todo: "Drag the edge of the window. Each size keeps its own order.",
    hero: "cover",
    settings: { collisionMode: "push", compactType: "vertical", gap: 10 },
    wide: { cols: 12, rows: 6, layout: [] },
  },
  {
    id: "timeline",
    name: "Timeline",
    prop: "the-grid-engine/timeline",
    rule: "A grid animation is a list of layouts.",
    todo: "Press play, or drag the bar through it.",
    hero: "a",
    settings: {},
    wide: { cols: 11, rows: 7, layout: [] },
  },
  {
    id: "yours",
    name: "Yours",
    prop: "Any rule you like",
    rule: "No example here. Build what you came for.",
    todo: "Drag a piece from the tray, or press it.",
    hero: "",
    settings: { collisionMode: "push", alwaysShowGrid: true },
    wide: { cols: 12, rows: 7, layout: [tile("a", 0, 0, 4, 2), tile("b", 4, 0, 4, 4), tile("c", 0, 2, 4, 2)] },
    phone: { cols: 6, rows: 8, layout: [tile("a", 0, 0, 3, 2), tile("b", 3, 0, 3, 3), tile("c", 0, 2, 3, 2)] },
  },
];

export const TRAY: ReadonlyArray<{ w: number; h: number }> = [
  { w: 1, h: 1 },
  { w: 2, h: 1 },
  { w: 1, h: 2 },
  { w: 2, h: 2 },
  { w: 3, h: 2 },
  { w: 4, h: 1 },
];

// --- Screens ----------------------------------------------------------------

export const SCREEN_BREAKPOINTS = { desktop: 760, tablet: 480, phone: 0 };
export const SCREEN_COLS = { desktop: 12, tablet: 8, phone: 4 };
export const SCREEN_LAYOUTS: ResponsiveLayouts = {
  desktop: [
    tile("cover", 0, 0, 5, 5),
    tile("title", 5, 0, 4, 2),
    tile("queue", 9, 0, 3, 5),
    tile("lyrics", 5, 2, 4, 3),
    tile("controls", 0, 5, 9, 1),
    tile("volume", 9, 5, 3, 1),
  ],
  tablet: [
    tile("cover", 0, 0, 5, 5),
    tile("title", 5, 0, 3, 2),
    tile("queue", 5, 2, 3, 3),
    tile("controls", 0, 5, 8, 1),
    tile("lyrics", 0, 6, 5, 2),
    tile("volume", 5, 6, 3, 2),
  ],
  phone: [
    tile("title", 0, 0, 4, 1),
    tile("cover", 0, 1, 4, 3),
    tile("controls", 0, 4, 4, 1),
    tile("queue", 0, 5, 2, 2),
    tile("lyrics", 2, 5, 2, 2),
    tile("volume", 0, 7, 4, 1),
  ],
};

// --- Timeline ---------------------------------------------------------------

export const TIMELINE: TimelineDocument = {
  format: TIMELINE_FORMAT,
  version: TIMELINE_VERSION,
  geometry: { cols: 11, rowHeight: 56, margin: [8, 8] },
  loop: true,
  poster: "hi",
  tiles: [
    { id: "a", label: "a", style: { background: "#ff9d1c", color: "#111" } },
    { id: "b", label: "b", style: { background: "#5c5c5c", color: "#111" } },
    { id: "c", label: "c", style: { background: "#8a8a8a", color: "#111" } },
    { id: "d", label: "d", style: { background: "#c4c4c4", color: "#111" } },
    { id: "e", label: "e", style: { background: "#e8e8e8", color: "#111" } },
  ],
  steps: [
    {
      id: "wall",
      layout: [tile("a", 0, 0, 5, 3), tile("b", 5, 0, 3, 3), tile("c", 8, 0, 3, 3), tile("d", 0, 3, 7, 4), tile("e", 7, 3, 4, 4)],
      hold: 700,
    },
    {
      id: "hi",
      layout: [tile("a", 8, 1, 2, 5), tile("b", 1, 1, 2, 5), tile("c", 3, 3, 1, 1), tile("d", 4, 1, 2, 5), tile("e", 8, 0, 2, 1)],
      easing: { type: "spring", stiffness: 170, damping: 20 },
      stagger: 70,
      hold: 900,
    },
    {
      id: "face",
      layout: [tile("a", 3, 5, 5, 1), tile("b", 3, 1, 1, 2), tile("c", 2, 4, 1, 1), tile("d", 7, 1, 1, 2), tile("e", 8, 4, 1, 1)],
      easing: { type: "spring", stiffness: 170, damping: 16 },
      stagger: 60,
      hold: 900,
    },
    {
      id: "stairs",
      layout: [tile("a", 8, 0, 3, 7), tile("b", 0, 5, 2, 2), tile("c", 2, 4, 2, 3), tile("d", 4, 3, 2, 4), tile("e", 6, 1, 2, 6)],
      duration: 620,
      stagger: 90,
      hold: 700,
    },
    {
      id: "back",
      layout: [tile("a", 0, 0, 5, 3), tile("b", 5, 0, 3, 3), tile("c", 8, 0, 3, 3), tile("d", 0, 3, 7, 4), tile("e", 7, 3, 4, 4)],
      duration: 620,
      stagger: 40,
    },
  ],
};
