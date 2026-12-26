/**
 * Tests for useLayoutManager hook
 *
 * Covers:
 * - addItem auto-positioning when x/y omitted (findAvailablePosition)
 * - addItem honoring explicit x/y
 * - removeItem filtering and compaction toggle (compactOnRemove)
 * - updateItem merging partial updates
 * - bringToFront / sendToBack z-index math
 * - compaction: vertical cascade after add/remove
 */
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useLayoutManager } from "../hooks/use-layout-manager";
import { insertLayoutItem } from "../utils/layout-transfer";
import type { Layout } from "../types";

describe("useLayoutManager", () => {
  const emptyLayout: Layout = [];

  describe("addItem", () => {
    it("places an item at the explicit x/y when provided", () => {
      const { result } = renderHook(() =>
        useLayoutManager(emptyLayout, { cols: 12, compactType: null }),
      );

      let next: Layout = emptyLayout;
      act(() => {
        next = result.current.addItem({ i: "a", w: 2, h: 2, x: 4, y: 3 });
      });

      expect(next).toHaveLength(1);
      expect(next[0]).toMatchObject({ i: "a", x: 4, y: 3, w: 2, h: 2 });
    });

    it("auto-positions an item at (0,0) when the layout is empty", () => {
      const { result } = renderHook(() =>
        useLayoutManager(emptyLayout, { cols: 12, compactType: null }),
      );

      let next: Layout = emptyLayout;
      act(() => {
        next = result.current.addItem({ i: "a", w: 2, h: 2 });
      });

      expect(next[0]).toMatchObject({ i: "a", x: 0, y: 0 });
    });

    it("auto-positions an item beside existing items in the first available slot", () => {
      const layout: Layout = [{ i: "a", x: 0, y: 0, w: 2, h: 2 }];
      const { result } = renderHook(() =>
        useLayoutManager(layout, { cols: 12, compactType: null }),
      );

      let next: Layout = layout;
      act(() => {
        next = result.current.addItem({ i: "b", w: 2, h: 2 });
      });

      expect(next.find((item) => item.i === "b")).toMatchObject({ x: 2, y: 0 });
    });

    it("starts the next row when two items fill the first", () => {
      // Fill the top row to force a row increment
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 6, h: 1 },
        { i: "b", x: 6, y: 0, w: 6, h: 1 },
      ];
      const { result } = renderHook(() =>
        useLayoutManager(layout, { cols: 12, compactType: null }),
      );

      let next: Layout = layout;
      act(() => {
        next = result.current.addItem({ i: "c", w: 3, h: 2 });
      });

      expect(next.find((item) => item.i === "c")).toMatchObject({ x: 0, y: 1 });
    });

    it("puts a slot-less core insert in the first free row", () => {
      const layout: Layout = [{ i: "a", x: 0, y: 0, w: 12, h: 1 }];
      const next = insertLayoutItem({ cols: 12, collisionMode: "push", compactType: null }, layout, {
        i: "b",
        w: 4,
        h: 2,
      });

      expect(next.status).toBe("applied");
      expect(next.layout.find((item) => item.i === "b")).toMatchObject({ x: 0, y: 1 });

      const policy = {
        cols: 12,
        collisionMode: "push" as const,
        compactType: null,
        constraints: { allowedRegion: { x: 3, y: 2, w: 3, h: 1 } },
      };
      const first = insertLayoutItem(policy, [], { i: "a", w: 2, h: 1 });
      expect(first.layout[0]).toMatchObject({ x: 3, y: 2 });
      const full = insertLayoutItem(policy, first.layout, { i: "b", w: 2, h: 1 });
      expect(full).toMatchObject({ status: "rejected", layout: first.layout });
    });

    it("inserts on an occupied cell without disturbing unrelated overlapping tiles", () => {
      const layers = [
        { i: "u", x: 0, y: 0, w: 2, h: 2 },
        { i: "o", x: 1, y: 1, w: 2, h: 2 },
      ];
      const next = insertLayoutItem(
        { cols: 8, maxRows: 4, collisionMode: "push", compactType: null },
        [...layers, { i: "c", x: 4, y: 0, w: 1, h: 1 }],
        { i: "new", x: 4, y: 0, w: 1, h: 1 },
      );
      expect(next.status).toBe("applied");
      expect(next.layout.slice(0, 2)).toEqual(layers);
      expect(next.layout.find((item) => item.i === "new")).toMatchObject({ x: 4, y: 0 });
      expect(next.changedIds.sort()).toEqual(["c", "new"]);
    });

    it.each(["push", "overlap"] as const)("finds a free slot beside overflow in %s mode", (collisionMode) => {
      const overflow = { i: "a", x: 7, y: 0, w: 3, h: 2 };
      const next = insertLayoutItem(
        { cols: 8, maxRows: 4, compactType: null, collisionMode },
        [overflow],
        { i: "new", w: 1, h: 1 },
      );
      expect(next).toMatchObject({
        status: "applied", changedIds: ["new"], layout: [overflow, { i: "new", x: 0, y: 0 }],
      });
    });

    it("compacts vertically after adding when compactType is set", () => {
      // b sits below a; adding a small item should still end up below the stack (vertical compaction)
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2 },
        { i: "b", x: 2, y: 0, w: 2, h: 2 },
      ];
      const { result } = renderHook(() =>
        useLayoutManager(layout, { cols: 12, compactType: "vertical" }),
      );

      let next: Layout = layout;
      act(() => {
        next = result.current.addItem({ i: "c", w: 12, h: 1 });
      });

      // The wide item should land on the first free row
      const c = next.find((item) => item.i === "c");
      expect(c?.y).toBe(2);
    });
  });

  describe("removeItem", () => {
    it("filters out the targeted item and compacts by default", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2 },
        { i: "b", x: 2, y: 2, w: 2, h: 2 },
      ];
      const { result } = renderHook(() =>
        useLayoutManager(layout, { cols: 12, compactType: "vertical" }),
      );

      let next: Layout = layout;
      act(() => {
        next = result.current.removeItem("a");
      });

      expect(next).toHaveLength(1);
      expect(next[0]?.i).toBe("b");
      // After removing a, b should compact up to y=0
      expect(next[0]?.y).toBe(0);
    });

    it("skips compaction when compactOnRemove=false", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2 },
        { i: "b", x: 2, y: 2, w: 2, h: 2 },
      ];
      const { result } = renderHook(() =>
        useLayoutManager(layout, { cols: 12, compactType: "vertical", compactOnRemove: false }),
      );

      let next: Layout = layout;
      act(() => {
        next = result.current.removeItem("a");
      });

      expect(next).toHaveLength(1);
      expect(next[0]?.i).toBe("b");
      // b should keep its original y when compactOnRemove is false
      expect(next[0]?.y).toBe(2);
    });
  });

  describe("updateItem", () => {
    it("merges partial updates onto the targeted item", () => {
      const layout: Layout = [{ i: "a", x: 0, y: 0, w: 2, h: 2, static: false }];
      const { result } = renderHook(() =>
        useLayoutManager(layout, { cols: 12, compactType: null }),
      );

      let next: Layout = layout;
      act(() => {
        next = result.current.updateItem("a", { w: 4, h: 3, static: true });
      });

      expect(next[0]).toMatchObject({ i: "a", x: 0, y: 0, w: 4, h: 3, static: true });
    });

    it("leaves other items untouched", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2 },
        { i: "b", x: 2, y: 0, w: 2, h: 2 },
      ];
      const { result } = renderHook(() =>
        useLayoutManager(layout, { cols: 12, compactType: null }),
      );

      let next: Layout = layout;
      act(() => {
        next = result.current.updateItem("a", { x: 5 });
      });

      const a = next.find((item) => item.i === "a");
      const b = next.find((item) => item.i === "b");
      expect(a?.x).toBe(5);
      expect(b).toMatchObject({ i: "b", x: 2, y: 0, w: 2, h: 2 });
    });
  });

  describe("z-index helpers", () => {
    it("bringToFront sets z to one above the current max", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2, z: 1 },
        { i: "b", x: 2, y: 0, w: 2, h: 2, z: 3 },
      ];
      const { result } = renderHook(() =>
        useLayoutManager(layout, { cols: 12, compactType: null }),
      );

      let next: Layout = layout;
      act(() => {
        next = result.current.bringToFront("a");
      });

      const a = next.find((item) => item.i === "a");
      expect(a?.z).toBe(4);
    });

    it("sendToBack sets z to one below the current min (treating undefined as 1)", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2, z: 5 },
        { i: "b", x: 2, y: 0, w: 2, h: 2 },
      ];
      const { result } = renderHook(() =>
        useLayoutManager(layout, { cols: 12, compactType: null }),
      );

      let next: Layout = layout;
      act(() => {
        next = result.current.sendToBack("a");
      });

      const a = next.find((item) => item.i === "a");
      // min(5, undefined->1) = 1; 1 - 1 = 0
      expect(a?.z).toBe(0);
    });
  });
});
