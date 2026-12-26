/**
 * Tests for static CSS grid generation utilities
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_BREAKPOINTS, DEFAULT_COLS } from "../constants";
import type { LayoutItem, ResponsiveLayouts } from "../types";
import { generateGridCss, resolveStaticGridItemMetrics } from "../utils/css-generator";
import { calcGridItemPosition } from "../utils/position";

describe("css-generator utilities", () => {
  describe("resolveStaticGridItemMetrics", () => {
    it("matches calcGridItemPosition for a representative container width", () => {
      const item: LayoutItem = {
        h: 3,
        i: "hero",
        w: 4,
        x: 3,
        y: 2,
      };
      const cols = 12;
      const rowHeight = 36;
      const margin: [number, number] = [16, 20];
      const containerPadding: [number, number] = [24, 32];
      const containerWidth = 1200;
      const metrics = resolveStaticGridItemMetrics({
        cols,
        containerPadding,
        item,
        margin,
        rowHeight,
      });
      const expected = calcGridItemPosition({
        cols,
        containerPadding,
        containerWidth,
        h: item.h,
        margin,
        rowHeight,
        w: item.w,
        x: item.x,
        y: item.y,
      });

      expect(Math.round((metrics.left.percent / 100) * containerWidth + metrics.left.px)).toBe(
        expected.left,
      );
      expect(metrics.topPx).toBe(expected.top);
      expect(Math.round((metrics.width.percent / 100) * containerWidth + metrics.width.px)).toBe(
        expected.width,
      );
      expect(metrics.heightPx).toBe(expected.height);
    });
  });

  describe("generateGridCss", () => {
    it("generates responsive CSS blocks with exact fluid formulas", () => {
      const layouts: ResponsiveLayouts = {
        lg: [{ h: 2, i: "hero", w: 4, x: 2, y: 1 }],
        md: [{ h: 2, i: "hero", w: 5, x: 1, y: 1 }],
        sm: [{ h: 2, i: "hero", w: 6, x: 0, y: 2 }],
        xs: [{ h: 2, i: "hero", w: 4, x: 0, y: 2 }],
        xxs: [{ h: 2, i: "hero", w: 2, x: 0, y: 3 }],
      };

      const css = generateGridCss({
        breakpoints: DEFAULT_BREAKPOINTS,
        cols: DEFAULT_COLS,
        containerPadding: [24, 32],
        containerSelector: ".public-grid",
        layouts,
        margin: [16, 20],
        rowHeight: 36,
      });

      expect(css).toContain(".public-grid{position:relative;width:100%;}");
      expect(css).toContain(".public-grid{min-height:324px;}");
      expect(css).toContain(
        '.public-grid > [data-grid-id="hero"]{position:absolute;left:24px;top:200px;width:calc(100% - 48px);height:92px;}',
      );
      expect(css).toContain("@media (min-width: 1200px) {");
      expect(css).toContain(
        '.public-grid > [data-grid-id="hero"]{position:absolute;left:calc(16.666667% + 18.666667px);top:88px;width:calc(33.333333% - 26.666667px);height:92px;}',
      );
    });

    it("uses margin as effective padding when containerPadding is null", () => {
      const layouts: ResponsiveLayouts = {
        lg: [],
        md: [],
        sm: [],
        xs: [],
        xxs: [],
      };

      const css = generateGridCss({
        breakpoints: DEFAULT_BREAKPOINTS,
        cols: DEFAULT_COLS,
        containerPadding: null,
        containerSelector: ".public-grid",
        layouts,
        margin: [12, 18],
        rowHeight: 40,
      });

      expect(css).toContain(".public-grid{min-height:36px;}");
    });

    it("can emit CSS round() declarations after exact grid fallbacks", () => {
      const layouts: ResponsiveLayouts = {
        lg: [{ h: 2, i: "hero", w: 4, x: 2, y: 1 }],
      };

      const css = generateGridCss({
        breakpoints: DEFAULT_BREAKPOINTS,
        cols: DEFAULT_COLS,
        containerPadding: [24, 32],
        containerSelector: ".public-grid",
        cssRound: {
          enabled: true,
          intervalPx: 2,
          mode: "down",
          properties: ["left", "width"],
        },
        layouts,
        margin: [16, 20],
        rowHeight: 36,
      });

      expect(css).toContain(
        "left:24px;left:round(down, 24px, 2px);top:88px;width:calc(100% - 48px);width:round(down, calc(100% - 48px), 2px);height:92px;",
      );
      expect(css).toContain(
        "left:calc(16.666667% + 18.666667px);left:round(down, calc(16.666667% + 18.666667px), 2px);",
      );
      expect(css).not.toContain("top:round(");
      expect(css).not.toContain("height:round(");
    });

    it("falls back to a larger breakpoint layout when a smaller one is missing", () => {
      const layouts = {
        lg: [{ h: 2, i: "hero", w: 6, x: 0, y: 1 }],
      } as ResponsiveLayouts;

      const css = generateGridCss({
        breakpoints: DEFAULT_BREAKPOINTS,
        cols: DEFAULT_COLS,
        containerPadding: [24, 24],
        containerSelector: ".public-grid",
        layouts,
        margin: [16, 16],
        rowHeight: 36,
      });

      expect(css.match(/data-grid-id="hero"/gu)).toHaveLength(5);
      expect(css).toContain(".public-grid{min-height:188px;}");
      expect(css).toContain("@media (min-width: 996px) {");
    });

    it("can emit only the active breakpoint for container-measured renderers", () => {
      const layouts: ResponsiveLayouts = {
        lg: [{ h: 2, i: "hero", w: 4, x: 2, y: 1 }],
        md: [{ h: 2, i: "hero", w: 5, x: 1, y: 1 }],
        sm: [{ h: 2, i: "hero", w: 6, x: 0, y: 2 }],
        xs: [{ h: 2, i: "hero", w: 4, x: 0, y: 2 }],
        xxs: [{ h: 2, i: "hero", w: 2, x: 0, y: 3 }],
      };

      const css = generateGridCss({
        activeBreakpoint: "sm",
        breakpoints: DEFAULT_BREAKPOINTS,
        cols: DEFAULT_COLS,
        containerPadding: [24, 32],
        containerSelector: ".public-grid",
        layouts,
        margin: [16, 20],
        rowHeight: 36,
      });

      expect(css).not.toContain("@media");
      expect(css.match(/data-grid-id="hero"/gu)).toHaveLength(1);
      expect(css).toContain(".public-grid{min-height:268px;}");
      expect(css).toContain(
        '.public-grid > [data-grid-id="hero"]{position:absolute;left:24px;top:144px;width:calc(100% - 48px);height:92px;}',
      );
    });

    it("projects a missing narrow breakpoint onto destination columns", () => {
      const css = generateGridCss({
        activeBreakpoint: "small",
        breakpoints: { large: 1000, small: 0 },
        cols: { large: 12, small: 4 },
        compactType: null,
        containerPadding: [0, 0],
        containerSelector: ".public-grid",
        layouts: { large: [{ h: 1, i: "wide", w: 4, x: 8, y: 0 }] },
        margin: [0, 0],
        rowHeight: 30,
      });

      expect(css).toContain(
        '.public-grid > [data-grid-id="wide"]{position:absolute;left:0px;top:0px;width:100%;height:30px;}',
      );
      expect(css).not.toContain("left:200%");
    });
  });
});
