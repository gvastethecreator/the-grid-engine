import type { TimelineDocument } from "../timeline";

/** The spike's demo: 5 tiles, 4 steps (move, spring resize, staggered reorder, one tile entering). */
export const demoTimeline: TimelineDocument = {
  format: "the-grid-engine/timeline",
  version: 1,
  geometry: { cols: 12, rowHeight: 60, margin: [12, 12], containerPadding: [12, 12] },
  loop: true,
  tiles: [
    { id: "a", label: "A · Revenue", content: { kind: "text", text: "move" }, style: { background: "#3b6fd8" } },
    { id: "b", label: "B · Users", content: { kind: "text", text: "resize" }, style: { background: "#2f9e6e" } },
    { id: "c", label: "C · Latency", content: { kind: "text", text: "reorder" }, style: { background: "#c2563a" } },
    { id: "d", label: "D · Errors", content: { kind: "text", text: "reorder" }, style: { background: "#8a4fc8" } },
    { id: "e", label: "E · New", content: { kind: "text", text: "enters at step 3" }, style: { background: "#b8862b" } },
  ],
  steps: [
    {
      id: "s0",
      label: "Start",
      hold: 400,
      layout: [
        { i: "a", x: 0, y: 0, w: 4, h: 2 },
        { i: "b", x: 4, y: 0, w: 4, h: 2 },
        { i: "c", x: 8, y: 0, w: 4, h: 2 },
        { i: "d", x: 0, y: 2, w: 6, h: 2 },
      ],
    },
    {
      id: "s1",
      label: "Move A down-right",
      duration: 700,
      easing: "ease-in-out",
      hold: 300,
      layout: [
        { i: "a", x: 6, y: 2, w: 4, h: 2 },
        { i: "b", x: 4, y: 0, w: 4, h: 2 },
        { i: "c", x: 8, y: 0, w: 4, h: 2 },
        { i: "d", x: 0, y: 2, w: 6, h: 2 },
      ],
    },
    {
      id: "s2",
      label: "Resize B (spring)",
      easing: { type: "spring", stiffness: 170, damping: 12 },
      overrides: { a: { easing: "ease-out", duration: 500 } },
      hold: 300,
      layout: [
        { i: "a", x: 8, y: 2, w: 4, h: 2 },
        { i: "b", x: 0, y: 0, w: 8, h: 2 },
        { i: "c", x: 8, y: 0, w: 4, h: 2 },
        { i: "d", x: 0, y: 2, w: 8, h: 3 },
      ],
    },
    {
      id: "s3",
      label: "Reorder C/D, E enters",
      duration: 800,
      easing: "cubic-bezier(0.65, 0, 0.35, 1)",
      stagger: 80,
      hold: 600,
      layout: [
        { i: "a", x: 0, y: 0, w: 4, h: 2 },
        { i: "b", x: 4, y: 0, w: 8, h: 2 },
        { i: "c", x: 0, y: 2, w: 6, h: 3 },
        { i: "d", x: 6, y: 2, w: 6, h: 2 },
        { i: "e", x: 6, y: 4, w: 6, h: 1 },
      ],
    },
  ],
};

const box = (i: string, x: number, y: number, w: number, h: number) => ({ i, x, y, w, h });

/**
 * Three breakpoints: lg (900+, the 12-column `layout`), md (600+, 8 columns, own
 * layouts from s1) and sm (narrowest, 4 columns, own layouts). c enters in s1; in s2
 * only sm changes (c shrinks).
 */
export const breakpointTimeline: TimelineDocument = {
  format: "the-grid-engine/timeline",
  version: 1,
  geometry: { cols: 12, rowHeight: 40, margin: [8, 8] },
  breakpoints: { lg: { minWidth: 900 }, md: { minWidth: 600, cols: 8 }, sm: { minWidth: 0, cols: 4 } },
  tiles: [
    { id: "a", style: { background: "#3b6fd8" } },
    { id: "b", style: { background: "#2f9e6e" } },
    { id: "c", style: { background: "#c2563a" } },
  ],
  steps: [
    {
      id: "s0",
      hold: 200,
      layout: [box("a", 0, 0, 4, 2), box("b", 4, 0, 4, 2)],
      layouts: { sm: [box("a", 0, 0, 4, 2), box("b", 0, 2, 4, 2)] },
    },
    {
      id: "s1",
      duration: 400,
      stagger: 100,
      hold: 200,
      layout: [box("a", 4, 0, 4, 2), box("b", 0, 0, 4, 2), box("c", 8, 0, 4, 2)],
      layouts: {
        md: [box("a", 4, 0, 4, 2), box("b", 0, 0, 4, 2), box("c", 0, 2, 8, 1)],
        sm: [box("a", 0, 2, 4, 2), box("b", 0, 0, 4, 2), box("c", 0, 4, 4, 1)],
      },
    },
    {
      id: "s2",
      duration: 300,
      layout: [box("a", 4, 0, 4, 2), box("b", 0, 0, 4, 2), box("c", 8, 0, 4, 2)],
      layouts: {
        md: [box("a", 4, 0, 4, 2), box("b", 0, 0, 4, 2), box("c", 0, 2, 8, 1)],
        sm: [box("a", 0, 2, 4, 2), box("b", 0, 0, 4, 2), box("c", 0, 4, 2, 1)],
      },
    },
  ],
};
