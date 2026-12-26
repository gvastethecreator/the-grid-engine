import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useGridLayout } from "../hooks/use-grid-layout";
import type { Layout } from "../types";
import type { LayoutResolution } from "../utils/collision";

function expectNoOverlap(layout: Layout) {
  for (const item of layout) {
    for (const other of layout) {
      if (item.i === other.i) {
        continue;
      }

      const collides =
        item.x < other.x + other.w &&
        item.x + item.w > other.x &&
        item.y < other.y + other.h &&
        item.y + item.h > other.y;
      expect(collides, `${item.i} overlaps ${other.i}`).toBe(false);
    }
  }
}

function renderFluid(layout: Layout) {
  return renderHook(() =>
    useGridLayout({
      layout,
      cols: 4,
      collisionMode: "fluid",
      allowOverlap: false,
      compactType: "vertical",
    }),
  );
}

describe("useGridLayout Fluid Mode", () => {
  const initialLayout: Layout = [
    { i: "A", x: 0, y: 0, w: 1, h: 2 },
    { i: "B", x: 0, y: 2, w: 1, h: 2 },
    { i: "C", x: 2, y: 0, w: 2, h: 2 },
  ];

  it("should use fluid collision resolution when collisionMode is 'fluid'", () => {
    const { result } = renderFluid(initialLayout);

    // Drag C onto A's cell: A and B are displaced below C without resizing.
    act(() => {
      result.current.onDragStart("C");
    });
    act(() => {
      result.current.onDrag("C", 0, 0);
    });

    const preview = result.current.layout;
    expect(preview.find((i) => i.i === "C")).toMatchObject({ x: 0, y: 0, w: 2, h: 2 });
    expect(preview.find((i) => i.i === "A")).toMatchObject({ x: 0, y: 2, w: 1, h: 2 });
    expect(preview.find((i) => i.i === "B")).toMatchObject({ x: 0, y: 4, w: 1, h: 2 });
    expectNoOverlap(preview);
  });

  it("should handle fluid mode with static items", () => {
    const layoutWithStatic: Layout = [
      { i: "A", x: 0, y: 0, w: 2, h: 2, static: true },
      { i: "B", x: 2, y: 0, w: 1, h: 1 },
    ];

    const { result } = renderFluid(layoutWithStatic);

    act(() => {
      result.current.onDragStart("B");
    });
    act(() => {
      result.current.onDrag("B", 0, 0);
    });

    // B cannot take the static cell; it lands directly below A.
    expect(result.current.layout.find((i) => i.i === "B")).toMatchObject({ x: 0, y: 2, w: 1, h: 1 });
    expect(result.current.layout.find((i) => i.i === "A")).toMatchObject({
      x: 0,
      y: 0,
      w: 2,
      h: 2,
      static: true,
    });
  });

  it("should handle fluid mode with min/max constraints", () => {
    const layoutWithConstraints: Layout = [
      { i: "A", x: 0, y: 0, w: 2, h: 2, minW: 2, minH: 2 },
      { i: "B", x: 2, y: 0, w: 1, h: 1 },
    ];

    const { result } = renderFluid(layoutWithConstraints);

    act(() => {
      result.current.onDragStart("B");
    });
    act(() => {
      result.current.onDrag("B", 0, 0);
    });

    // A keeps its minimum size and moves below B instead of shrinking.
    expect(result.current.layout.find((i) => i.i === "B")).toMatchObject({ x: 0, y: 0, w: 1, h: 1 });
    expect(result.current.layout.find((i) => i.i === "A")).toMatchObject({ x: 0, y: 1, w: 2, h: 2 });
  });

  it("should finalize layout correctly on drag stop with fluid mode", () => {
    const { result } = renderFluid(initialLayout);

    act(() => {
      result.current.onDragStart("C");
    });
    act(() => {
      result.current.onDrag("C", 0, 0);
    });

    let stop: LayoutResolution | undefined;
    act(() => {
      stop = result.current.onDragStop("C");
    });

    expect(result.current.dragState.dragging).toBeNull();
    expect(result.current.dragState.placeholder).toBeNull();

    // The hook is controlled: it shows the input layout and returns the proposal.
    expect(result.current.layout).toEqual(initialLayout);
    expect(stop?.status).toBe("applied");
    expect([...(stop?.changedIds ?? [])].sort()).toEqual(["A", "B", "C"]);

    const proposal = stop!.layout;
    expect(proposal.find((i) => i.i === "C")).toMatchObject({ x: 0, y: 0, w: 2, h: 2 });
    expect(proposal.find((i) => i.i === "A")).toMatchObject({ x: 0, y: 2, w: 1, h: 2 });
    expect(proposal.find((i) => i.i === "B")).toMatchObject({ x: 0, y: 4, w: 1, h: 2 });
    expectNoOverlap(proposal);
    for (const item of proposal) {
      expect(item.x).toBeGreaterThanOrEqual(0);
      expect(item.y).toBeGreaterThanOrEqual(0);
      expect(item.x + item.w).toBeLessThanOrEqual(4);
    }
  });

  it("should handle multiple overlapping items in fluid mode", () => {
    const complexLayout: Layout = [
      { i: "A", x: 0, y: 0, w: 1, h: 1 },
      { i: "B", x: 1, y: 0, w: 1, h: 1 },
      { i: "C", x: 0, y: 1, w: 2, h: 1 },
      { i: "D", x: 2, y: 0, w: 2, h: 2 },
    ];

    const { result } = renderFluid(complexLayout);

    act(() => {
      result.current.onDragStart("D");
    });
    act(() => {
      result.current.onDrag("D", 0, 0);
    });

    // D takes the top-left block; A, C and B move down without crossing each other.
    const preview = result.current.layout;
    expect(preview.find((i) => i.i === "D")).toMatchObject({ x: 0, y: 0, w: 2, h: 2 });
    expect(preview.find((i) => i.i === "A")).toMatchObject({ x: 0, y: 2, w: 1, h: 1 });
    expect(preview.find((i) => i.i === "C")).toMatchObject({ x: 0, y: 3, w: 2, h: 1 });
    expect(preview.find((i) => i.i === "B")).toMatchObject({ x: 1, y: 4, w: 1, h: 1 });
    expectNoOverlap(preview);
  });
});
