import { describe, expect, it } from "vitest";

import type { GridItemProps } from "../components/grid-item";
import { gridItemPropsAreEqual, normalizeDraggedItemOffset } from "../components/grid-item-model";

const baseProps: GridItemProps = {
  children: "content",
  cols: 12,
  containerPadding: [0, 0],
  containerWidth: 1200,
  isDraggable: true,
  isDragging: false,
  isResizable: true,
  isResizing: false,
  item: {
    h: 2,
    i: "a",
    w: 2,
    x: 1,
    y: 1,
  },
  margin: [10, 10],
  rowHeight: 30,
  transformScale: 1,
  useCSSTransforms: true,
};

describe("grid item model", () => {
  it("normalizes preview offset without touching drag activation", () => {
    expect(normalizeDraggedItemOffset(20)).toEqual({ x: 20, y: 20 });
    expect(normalizeDraggedItemOffset({ x: 40 })).toEqual({ x: 40, y: 0 });
    expect(normalizeDraggedItemOffset({ y: 24 })).toEqual({ x: 0, y: 24 });
    expect(normalizeDraggedItemOffset()).toEqual({ x: 0, y: 0 });
  });

  it("keeps equality when draggedItemOffset is a new object with the same x/y", () => {
    expect(
      gridItemPropsAreEqual(
        { ...baseProps, draggedItemOffset: { x: 12, y: 8 } },
        { ...baseProps, draggedItemOffset: { x: 12, y: 8 } },
      ),
    ).toBe(true);
  });

  it("keeps equality when dragHandleConfig is a new object with the same fields", () => {
    const render = () => null;
    expect(
      gridItemPropsAreEqual(
        { ...baseProps, dragHandleConfig: { enabled: true, position: "nw", render } },
        { ...baseProps, dragHandleConfig: { enabled: true, position: "nw", render } },
      ),
    ).toBe(true);
  });

  it("detects position, snapConfig, and callback changes that affect render", () => {
    expect(
      gridItemPropsAreEqual(baseProps, {
        ...baseProps,
        item: { ...baseProps.item, x: 2 },
      }),
    ).toBe(false);

    expect(
      gridItemPropsAreEqual(
        { ...baseProps, snapConfig: { enabled: true } },
        { ...baseProps, snapConfig: { enabled: false } },
      ),
    ).toBe(false);

    expect(
      gridItemPropsAreEqual(baseProps, {
        ...baseProps,
        onDrag: () => undefined,
      }),
    ).toBe(false);
  });

  it("detects observable item metadata changes", () => {
    expect(
      gridItemPropsAreEqual(baseProps, {
        ...baseProps,
        item: { ...baseProps.item, minW: 2, z: 4, isDraggable: false, resizeHandles: ["se"] },
      }),
    ).toBe(false);
  });

  it("detects changes in positionStrategy and dragMinDistance", () => {
    const positionStrategy = {
      calcStyle: () => ({ transform: "translate(12px, 0px)" }),
    } as GridItemProps["positionStrategy"];

    expect(
      gridItemPropsAreEqual(baseProps, {
        ...baseProps,
        dragMinDistance: 24,
      }),
    ).toBe(false);

    expect(
      gridItemPropsAreEqual(baseProps, {
        ...baseProps,
        positionStrategy,
      }),
    ).toBe(false);
  });
});
