import { describe, expect, it } from "vitest";

import {
  resolveGridItemDragBounds,
  resolveGridItemDragPreview,
  resolveGridItemDragSnapPosition,
} from "../components/grid-item-drag-session";

const item = { h: 2, i: "moving", w: 2, x: 0, y: 0 };

describe("grid item drag session", () => {
  it("snaps to grid before applying column and row bounds", () => {
    const snapped = resolveGridItemDragSnapPosition({
      colWidth: 100,
      item,
      margin: [10, 10],
      position: { x: 2.6, y: 1.4 },
      rowHeight: 100,
      snap: {
        enabled: true,
        showGuides: false,
        snapToElements: false,
        snapToGrid: true,
        threshold: 8,
      },
    });
    expect(snapped).toEqual({ x: 3, y: 1 });
    expect(resolveGridItemDragBounds({ cols: 4, itemWidth: 2, position: snapped })).toEqual({
      x: 2,
      y: 1,
    });
  });

  it("snaps edges to a neighboring item within threshold", () => {
    expect(
      resolveGridItemDragSnapPosition({
        colWidth: 100,
        item,
        layout: [item, { h: 2, i: "target", w: 2, x: 4, y: 3 }],
        margin: [0, 0],
        position: { x: 3.96, y: 2.95 },
        rowHeight: 100,
        snap: {
          enabled: true,
          showGuides: false,
          snapToElements: true,
          snapToGrid: false,
          threshold: 6,
        },
      }),
    ).toEqual({ x: 4, y: 3 });
  });

  it("preserves pointer offset while shifting preview to the resolved grid position", () => {
    expect(
      resolveGridItemDragPreview({
        draggedItemOffset: { x: 5, y: -3 },
        gridLeft: 120,
        gridTop: 80,
        rawPixelPosition: { height: 100, left: 100, top: 50, width: 200 },
        resolvedPixelPosition: { height: 110, left: 130, top: 70, width: 210 },
      }),
    ).toEqual({ height: 110, left: 155, top: 97, width: 210 });
  });
});
