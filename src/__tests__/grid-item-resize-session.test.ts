import { describe, expect, it } from "vitest";

import {
  resolveGridItemResizePlan,
  type GridItemResizeStartState,
} from "../components/grid-item-resize-session";

const start: GridItemResizeStartState = {
  handle: "se",
  itemH: 2,
  itemW: 2,
  itemX: 1,
  itemY: 1,
  pixelHeight: 210,
  pixelLeft: 110,
  pixelTop: 110,
  pixelWidth: 210,
  startX: 320,
  startY: 320,
};

const baseInput = {
  clientX: 430,
  clientY: 430,
  cols: 6,
  containerPadding: [0, 0] as [number, number],
  containerWidth: 650,
  item: { h: 2, i: "item", maxH: 4, maxW: 4, minH: 1, minW: 1, w: 2, x: 1, y: 1 },
  margin: [10, 10] as [number, number],
  minHeight: 20,
  minWidth: 20,
  rowHeight: 100,
  start,
  transformScale: 1,
};

describe("grid item resize session", () => {
  it("projects southeast resize into bounded grid size and preview", () => {
    const plan = resolveGridItemResizePlan(baseInput);
    expect(plan).toMatchObject({ deltaX: 110, deltaY: 110, h: 3, w: 3, x: 1, y: 1 });
    expect(plan.preview).toEqual({ height: 320, left: 110, top: 110, width: 320 });
  });

  it.each(["w", "nw", "sw"] as const)("grows from %s against the right edge", (handle) => {
    const plan = resolveGridItemResizePlan({
      ...baseInput,
      clientX: start.startX - 110,
      clientY: start.startY,
      start: { ...start, handle, itemX: 4, pixelLeft: 440 },
      item: { ...baseInput.item, x: 4 },
    });
    expect(plan).toMatchObject({ x: 3, w: 3, y: 1, h: 2 });
  });

  it("keeps west and north edges stable when pixel minimums clamp", () => {
    const plan = resolveGridItemResizePlan({
      ...baseInput,
      clientX: 700,
      clientY: 700,
      minHeight: 100,
      minWidth: 100,
      start: { ...start, handle: "nw" },
    });
    expect(plan.w).toBeGreaterThanOrEqual(1);
    expect(plan.h).toBeGreaterThanOrEqual(1);
    expect(plan.x).toBeGreaterThanOrEqual(0);
    expect(plan.y).toBeGreaterThanOrEqual(0);
  });
});
