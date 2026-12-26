import { describe, expect, it } from "vitest";

import { DEFAULT_BREAKPOINTS } from "../constants";
import type { Layout, ResponsiveLayouts } from "../types";
import { resolveResponsiveProjection } from "../utils/responsive-grid-model";

describe("responsive grid model", () => {
  it("uses a direct empty layout instead of falling back", () => {
    const larger: Layout = [{ i: "larger", x: 0, y: 0, w: 1, h: 1 }];
    const projection = resolveResponsiveProjection({
      breakpoint: "sm",
      breakpoints: DEFAULT_BREAKPOINTS,
      layouts: { md: larger, sm: [] },
    });

    expect(projection.layout).toEqual([]);
  });

  it("falls back by configured width order and lends the source layout", () => {
    const source: Layout = [{ i: "source", x: 0, y: 0, w: 1, h: 1 }];
    const layouts: ResponsiveLayouts = { md: source, lg: [] };
    const projection = resolveResponsiveProjection({
      breakpoint: "sm",
      breakpoints: { lg: 0, md: 1200, sm: 800, xs: 400, xxs: 1000 },
      layouts,
    });

    expect(projection.layout).toEqual(source);
  });

  it("falls back to any available layout and then to an empty layout", () => {
    const smaller: Layout = [{ i: "smaller", x: 0, y: 0, w: 1, h: 1 }];

    expect(
      resolveResponsiveProjection({
        breakpoint: "lg",
        breakpoints: DEFAULT_BREAKPOINTS,
        layouts: { xs: smaller },
      }).layout,
    ).toEqual(smaller);
    expect(
      resolveResponsiveProjection({
        breakpoint: "lg",
        breakpoints: DEFAULT_BREAKPOINTS,
        layouts: {},
      }).layout,
    ).toEqual([]);
  });

  it("keeps declared padding separate from effective padding", () => {
    const projection = resolveResponsiveProjection({
      breakpoint: "md",
      breakpoints: DEFAULT_BREAKPOINTS,
      layouts: {},
      margin: { md: [12, 18] },
      containerPadding: { lg: [2, 2] },
    });

    expect(projection.margin).toEqual([12, 18]);
    expect(projection.containerPadding).toBeNull();
    expect(projection.effectivePadding).toEqual([12, 18]);
  });

  it("projects a missing narrow breakpoint onto valid destination columns", () => {
    const input = {
      breakpoint: "small",
      breakpoints: { large: 1000, small: 0 },
      layouts: { large: [{ i: "wide", x: 8, y: 0, w: 4, h: 1 }] },
      cols: { large: 12, small: 4 },
    };
    const projection = resolveResponsiveProjection(input);
    expect(projection.layout[0]).toMatchObject({ i: "wide", x: 0, w: 4, y: 0, h: 1 });
    expect(projection.layout[0]!.x + projection.layout[0]!.w).toBeLessThanOrEqual(4);
  });

  it("keeps overlapping layers when collisionMode is overlap", () => {
    const layouts = {
      lg: [
        { i: "a", x: 0, y: 3, w: 1, h: 1 },
        { i: "b", x: 0, y: 3, w: 1, h: 1 },
      ],
    };
    const projection = resolveResponsiveProjection({
      breakpoint: "lg",
      breakpoints: DEFAULT_BREAKPOINTS,
      layouts,
      cols: 6,
      compactType: "vertical",
      collisionMode: "overlap",
    });
    expect(projection.layout).toEqual(layouts.lg);
  });
});
