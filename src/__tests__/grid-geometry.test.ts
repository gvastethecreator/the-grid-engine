import { describe, expect, it } from "vitest";
import { createGridGeometry, type GridLinearLength } from "../core";

const atWidth = (length: GridLinearLength, width: number) =>
  Math.round((length.percent / 100) * width + length.px);

describe("createGridGeometry", () => {
  it("itemLinearRect evaluated at width W equals itemRect at width W", () => {
    const grids = [
      { cols: 12, width: 1200, rowHeight: 36, margin: [16, 20], containerPadding: [24, 32] },
      { cols: 7, width: 913, rowHeight: 41, margin: [9, 7] }, // padding falls back to margin
      { cols: 5, width: 377, rowHeight: 20, margin: [0, 0], containerPadding: [3, 0] },
    ] as const;
    const items = [
      { x: 0, y: 0, w: 1, h: 1 },
      { x: 3, y: 2, w: 4, h: 3 },
      { x: 4, y: 9, w: 1, h: 2 },
    ];

    for (const grid of grids) {
      const geometry = createGridGeometry({
        ...grid,
        margin: [...grid.margin],
        containerPadding: "containerPadding" in grid ? [...grid.containerPadding] : undefined,
      });
      for (const item of items) {
        const rect = geometry.itemRect(item);
        const linear = geometry.itemLinearRect(item);
        expect({
          left: atWidth(linear.left, grid.width),
          top: Math.round(linear.top),
          width: atWidth(linear.width, grid.width),
          height: Math.round(linear.height),
        }).toEqual(rect);
      }
    }
  });
});
