import { describe, expect, it } from "vitest";
import type { Layout } from "../types";
import { autoLayout, findOptimalStrategy, type AutoLayoutStrategy } from "../utils/auto-layout";
import { cloneLayout, collides, getLayoutItem } from "../utils/collision";

const STRATEGIES: AutoLayoutStrategy[] = [
  "compact",
  "balanced",
  "rows",
  "columns",
  "masonry",
  "grid",
];

function overlapCount(layout: Layout): number {
  let count = 0;
  for (let i = 0; i < layout.length; i++) {
    for (let j = i + 1; j < layout.length; j++) {
      if (collides(layout[i]!, layout[j]!)) count += 1;
    }
  }
  return count;
}

describe("autoLayout", () => {
  it("keeps a static 2x2 footprint and places the movable item beside it", () => {
    const input: Layout = [
      { i: "fixed", x: 0, y: 0, w: 2, h: 2, static: true },
      { i: "moving", x: 3, y: 0, w: 2, h: 2 },
    ];
    const snapshot = cloneLayout(input);

    for (const strategy of STRATEGIES) {
      const result = autoLayout(input, { strategy, cols: 6 });
      expect(result.status, strategy).not.toBe("rejected");
      expect(getLayoutItem(result.layout, "fixed")).toMatchObject({
        x: 0,
        y: 0,
        w: 2,
        h: 2,
        static: true,
      });
      const moving = getLayoutItem(result.layout, "moving")!;
      const fixed = getLayoutItem(result.layout, "fixed")!;
      expect(collides(moving, fixed), strategy).toBe(false);
      expect(overlapCount(result.layout), strategy).toBe(0);
    }

    expect(input).toEqual(snapshot);
  });

  it("places 102 one-cell items in one column past the old 100-row cap", () => {
    const input: Layout = Array.from({ length: 102 }, (_, n) => ({
      i: `t${n}`,
      x: 0,
      y: 0,
      w: 1,
      h: 1,
    }));

    const result = autoLayout(input, { strategy: "compact", cols: 1 });
    expect(result.status).toBe("applied");
    expect(result.layout).toHaveLength(102);
    expect(new Set(result.layout.map((item) => item.i)).size).toBe(102);
    expect(new Set(result.layout.map((item) => `${item.x},${item.y}`)).size).toBe(102);
    expect(overlapCount(result.layout)).toBe(0);
    expect(Math.max(...result.layout.map((item) => item.y + item.h))).toBe(102);
  });

  it("keeps finite positive sizes in one- and two-column grids", () => {
    const input: Layout = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];

    for (const cols of [1, 2]) {
      const result = autoLayout(input, { strategy: "grid", cols });
      expect(result.status, `cols=${cols}`).not.toBe("rejected");
      const item = result.layout[0]!;
      expect(Number.isFinite(item.w)).toBe(true);
      expect(Number.isFinite(item.h)).toBe(true);
      expect(item.w).toBeGreaterThan(0);
      expect(item.h).toBeGreaterThan(0);
      expect(item.x + item.w).toBeLessThanOrEqual(cols);
    }
  });

  it("rejects packing that cannot fit a finite row limit", () => {
    const input: Layout = [
      { i: "a", x: 0, y: 0, w: 1, h: 1 },
      { i: "b", x: 0, y: 0, w: 1, h: 1 },
    ];
    const snapshot = cloneLayout(input);
    const result = autoLayout(input, {
      strategy: "compact",
      cols: 1,
      maxRows: 1,
      preserveSizes: true,
    });

    expect(result.status).toBe("rejected");
    expect(result.reason).toBe("constraint");
    expect(input).toEqual(snapshot);
  });

  it("returns a valid deterministic result for every strategy", () => {
    const input: Layout = [
      { i: "a", x: 3, y: 1, w: 2, h: 1 },
      { i: "b", x: 0, y: 4, w: 1, h: 2 },
      { i: "c", x: 2, y: 0, w: 1, h: 1 },
    ];

    for (const strategy of STRATEGIES) {
      const first = autoLayout(input, { strategy, cols: 4 });
      const second = autoLayout(input, { strategy, cols: 4 });
      expect(first.status, strategy).not.toBe("rejected");
      expect(overlapCount(first.layout), strategy).toBe(0);
      expect(first.layout.map((item) => item.i)).toEqual(["a", "b", "c"]);
      expect(second.layout).toEqual(first.layout);
    }
  });

  it("preserves incoming sizes when preserveSizes is enabled", () => {
    const input: Layout = [{ i: "a", x: 5, y: 5, w: 3, h: 2 }];
    const result = autoLayout(input, { strategy: "grid", cols: 6, preserveSizes: true });
    expect(result.status).not.toBe("rejected");
    expect(getLayoutItem(result.layout, "a")).toMatchObject({ w: 3, h: 2 });
  });

  it("does not select an invalid layout as the optimal strategy", () => {
    const input: Layout = [
      { i: "fixed", x: 0, y: 0, w: 2, h: 2, static: true },
      { i: "moving", x: 3, y: 0, w: 2, h: 2 },
    ];
    const chosen = findOptimalStrategy(input, 6);
    expect(chosen.status).not.toBe("rejected");
    const applied = autoLayout(input, { strategy: chosen.strategy, cols: 6 });
    expect(applied.status).not.toBe("rejected");
    expect(overlapCount(applied.layout)).toBe(0);
  });
});
