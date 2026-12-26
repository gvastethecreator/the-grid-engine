/**
 * Tests for position calculation utilities
 */
import { describe, expect, it } from "vitest";
import type { Layout } from "../types";
import {
  calcGridColWidth,
  calcGridItemPosition,
  calcWH,
  calcXY,
  getContainerHeight,
} from "../utils/position";

describe("position utilities", () => {
  describe("calcGridColWidth", () => {
    it("calculates column width correctly", () => {
      const containerWidth = 1200;
      const cols = 12;
      const margin: [number, number] = [10, 10];
      const containerPadding: [number, number] = [10, 10];

      const colWidth = calcGridColWidth(containerWidth, cols, margin, containerPadding);

      // effectiveWidth = 1200 - 20 - 110 = 1070
      // colWidth = 1070 / 12 ≈ 89.17
      expect(colWidth).toBeCloseTo(89.17, 1);
    });

    it("handles zero margin", () => {
      const containerWidth = 1200;
      const cols = 12;
      const margin: [number, number] = [0, 0];
      const containerPadding: [number, number] = [0, 0];

      const colWidth = calcGridColWidth(containerWidth, cols, margin, containerPadding);

      expect(colWidth).toBe(100);
    });

    it("handles different column counts", () => {
      const containerWidth = 1200;
      const margin: [number, number] = [0, 0];
      const containerPadding: [number, number] = [0, 0];

      expect(calcGridColWidth(containerWidth, 6, margin, containerPadding)).toBe(200);
      expect(calcGridColWidth(containerWidth, 4, margin, containerPadding)).toBe(300);
      expect(calcGridColWidth(containerWidth, 3, margin, containerPadding)).toBe(400);
    });
  });

  describe("calcGridItemPosition", () => {
    const baseParams = {
      cols: 12,
      containerWidth: 1200,
      rowHeight: 100,
      margin: [10, 10] as [number, number],
      containerPadding: [10, 10] as [number, number],
    };

    it("calculates position for item at origin", () => {
      const position = calcGridItemPosition({
        ...baseParams,
        x: 0,
        y: 0,
        w: 1,
        h: 1,
      });

      expect(position.left).toBe(10); // containerPadding[0]
      expect(position.top).toBe(10); // containerPadding[1]
    });

    it("calculates position for item offset from origin", () => {
      const position = calcGridItemPosition({
        ...baseParams,
        x: 2,
        y: 3,
        w: 1,
        h: 1,
      });

      // left = 10 + 2 * (colWidth + 10)
      // top = 10 + 3 * (100 + 10) = 10 + 330 = 340
      expect(position.top).toBe(340);
      expect(position.left).toBeGreaterThan(10);
    });

    it("calculates dimensions for multi-cell item", () => {
      const position = calcGridItemPosition({
        ...baseParams,
        margin: [0, 0] as [number, number],
        containerPadding: [0, 0] as [number, number],
        x: 0,
        y: 0,
        w: 3,
        h: 2,
      });

      // w = 3 cols at 100px each = 300
      // h = 2 rows at 100px each = 200
      expect(position.width).toBe(300);
      expect(position.height).toBe(200);
    });

    it("includes margins in multi-cell dimensions", () => {
      const position = calcGridItemPosition({
        cols: 12,
        containerWidth: 1200,
        rowHeight: 100,
        margin: [10, 10] as [number, number],
        containerPadding: [0, 0] as [number, number],
        x: 0,
        y: 0,
        w: 2,
        h: 2,
      });

      // Width spans 2 cols + 1 margin gap
      // Height spans 2 rows + 1 margin gap
      expect(position.height).toBe(210); // 2 * 100 + 1 * 10
    });
  });

  describe("calcXY", () => {
    const params = {
      cols: 12,
      containerWidth: 1200,
      rowHeight: 100,
      margin: [10, 10] as [number, number],
      containerPadding: [10, 10] as [number, number],
    };

    it("calculates grid position from pixel coordinates", () => {
      // Position at origin
      const { x, y } = calcXY(
        10, // top
        10, // left
        params.cols,
        params.containerWidth,
        params.rowHeight,
        params.margin,
        params.containerPadding,
        1, // w
        1, // h
      );

      expect(x).toBe(0);
      expect(y).toBe(0);
    });

    it("clamps x to valid range", () => {
      const { x } = calcXY(
        0,
        10000, // way off screen
        params.cols,
        params.containerWidth,
        params.rowHeight,
        params.margin,
        params.containerPadding,
        2, // w = 2
        1,
      );

      // Should be clamped to cols - w = 12 - 2 = 10
      expect(x).toBe(10);
    });

    it("clamps y to minimum 0", () => {
      const { y } = calcXY(
        -100, // negative top
        0,
        params.cols,
        params.containerWidth,
        params.rowHeight,
        params.margin,
        params.containerPadding,
        1,
        1,
      );

      expect(y).toBe(0);
    });

    it("is inverse of calcGridItemPosition", () => {
      const originalX = 3;
      const originalY = 2;

      // First get pixel position
      const position = calcGridItemPosition({
        x: originalX,
        y: originalY,
        w: 1,
        h: 1,
        ...params,
      });

      // Then convert back to grid coords
      const { x, y } = calcXY(
        position.top,
        position.left,
        params.cols,
        params.containerWidth,
        params.rowHeight,
        params.margin,
        params.containerPadding,
        1,
        1,
      );

      expect(x).toBe(originalX);
      expect(y).toBe(originalY);
    });
  });

  describe("calcWH", () => {
    const params = {
      cols: 12,
      containerWidth: 1200,
      rowHeight: 100,
      margin: [0, 0] as [number, number],
      containerPadding: [0, 0] as [number, number],
    };

    it("calculates grid dimensions from pixel size", () => {
      const { w, h } = calcWH(
        200, // width in px = 2 cols at 100px
        300, // height in px = 3 rows at 100px
        params.cols,
        params.containerWidth,
        params.rowHeight,
        params.margin,
        params.containerPadding,
        0, // x
      );

      expect(w).toBe(2);
      expect(h).toBe(3);
    });

    it("clamps w to column bounds", () => {
      const { w } = calcWH(
        5000, // way too wide
        100,
        params.cols,
        params.containerWidth,
        params.rowHeight,
        params.margin,
        params.containerPadding,
        5, // x = 5, so max w = 12 - 5 = 7
      );

      expect(w).toBe(7);
    });

    it("enforces minimum dimension of 1", () => {
      const { w, h } = calcWH(
        1, // tiny width
        1, // tiny height
        params.cols,
        params.containerWidth,
        params.rowHeight,
        params.margin,
        params.containerPadding,
        0,
      );

      expect(w).toBe(1);
      expect(h).toBe(1);
    });
  });

  describe("getContainerHeight", () => {
    it("calculates height based on layout", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2 },
        { i: "b", x: 0, y: 2, w: 2, h: 3 },
      ];

      const height = getContainerHeight(
        layout,
        100, // rowHeight
        [10, 10] as [number, number], // margin
        [10, 10] as [number, number], // containerPadding
      );

      // Items span from y=0 to y=5 (item b ends at y=2+3=5)
      // height = maxY * rowHeight + (maxY - 1) * margin[1] + padding * 2
      // = 5 * 100 + 4 * 10 + 10 * 2 = 500 + 40 + 20 = 560
      expect(height).toBe(560);
    });

    it("returns minimal height for empty layout", () => {
      const height = getContainerHeight(
        [],
        100,
        [10, 10] as [number, number],
        [10, 10] as [number, number],
      );

      // For empty layouts, the container should still preserve the full vertical padding.
      expect(height).toBe(20);
    });

    it("handles single row layout", () => {
      const layout: Layout = [{ i: "a", x: 0, y: 0, w: 12, h: 1 }];

      const height = getContainerHeight(
        layout,
        100,
        [0, 0] as [number, number],
        [0, 0] as [number, number],
      );

      expect(height).toBe(100); // Just one row
    });
  });
});
