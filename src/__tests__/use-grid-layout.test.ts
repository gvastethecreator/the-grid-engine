/**
 * Tests for useGridLayout hook
 */
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useGridLayout } from "../hooks/use-grid-layout";
import type { Layout } from "../types";
import type { LayoutResolution } from "../utils/collision";

describe("useGridLayout", () => {
  const initialLayout: Layout = [
    { i: "a", x: 0, y: 0, w: 2, h: 2 },
    { i: "b", x: 2, y: 0, w: 2, h: 2 },
    { i: "c", x: 4, y: 0, w: 2, h: 2 },
  ];

  describe("initialization", () => {
    it("initializes with provided layout", () => {
      const { result } = renderHook(() =>
        useGridLayout({
          layout: initialLayout,
          cols: 12,
        }),
      );

      expect(result.current.layout).toHaveLength(3);
      expect(result.current.layout[0].i).toBe("a");
    });

    it("compacts layout on initialization", () => {
      const uncompactedLayout: Layout = [
        { i: "a", x: 0, y: 5, w: 2, h: 2 },
        { i: "b", x: 2, y: 10, w: 2, h: 2 },
      ];

      const { result } = renderHook(() =>
        useGridLayout({
          layout: uncompactedLayout,
          cols: 12,
          compactType: "vertical",
        }),
      );

      // Items should be compacted to top
      expect(result.current.layout[0].y).toBe(0);
      expect(result.current.layout[1].y).toBe(0);
    });

    it("corrects bounds on initialization", () => {
      const outOfBoundsLayout: Layout = [
        { i: "a", x: 15, y: 0, w: 2, h: 2 }, // x > cols - w
      ];

      const { result } = renderHook(() =>
        useGridLayout({
          layout: outOfBoundsLayout,
          cols: 12,
        }),
      );

      // Item should be moved within bounds
      expect(result.current.layout[0].x).toBeLessThanOrEqual(10);
    });
  });

  describe("setLayout", () => {
    it("does not notify onLayoutChange after unmount", () => {
      vi.useFakeTimers();
      const onLayoutChange = vi.fn();
      const { result, unmount } = renderHook(() =>
        useGridLayout({
          layout: initialLayout,
          cols: 12,
          onLayoutChange,
        }),
      );

      act(() => {
        result.current.setLayout([
          { i: "a", x: 0, y: 0, w: 4, h: 4 },
          { i: "b", x: 4, y: 0, w: 4, h: 4 },
        ]);
        unmount();
        vi.runAllTimers();
      });

      expect(onLayoutChange).not.toHaveBeenCalled();
      vi.useRealTimers();
    });

    it("updates layout and triggers callback", () => {
      vi.useFakeTimers();
      const onLayoutChange = vi.fn();

      const { result } = renderHook(() =>
        useGridLayout({
          layout: initialLayout,
          cols: 12,
          onLayoutChange,
        }),
      );

      const newLayout: Layout = [
        { i: "a", x: 0, y: 0, w: 4, h: 4 },
        { i: "b", x: 4, y: 0, w: 4, h: 4 },
      ];

      let resolution: LayoutResolution | undefined;
      act(() => {
        resolution = result.current.setLayout(newLayout);
        vi.runAllTimers();
      });

      expect(resolution?.status).toBe("applied");
      expect(resolution?.layout).toHaveLength(2);
      expect(onLayoutChange).toHaveBeenCalled();
      vi.useRealTimers();
    });

    it("keeps the external snapshot visible when a programmatic proposal is declined", () => {
      vi.useFakeTimers();
      const external: Layout = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];
      const proposals: Layout[] = [];
      const { result, rerender } = renderHook(
        ({ layout }: { layout: Layout }) =>
          useGridLayout({
            layout,
            cols: 6,
            onLayoutChange: (next) => {
              proposals.push(next);
            },
          }),
        { initialProps: { layout: external } },
      );

      let resolution: LayoutResolution | undefined;
      act(() => {
        resolution = result.current.setLayout([{ i: "a", x: 2, y: 0, w: 1, h: 1 }]);
        vi.runAllTimers();
      });

      expect(resolution?.status).toBe("applied");
      expect(resolution?.layout[0]?.x).toBe(2);
      expect(proposals).toHaveLength(1);

      rerender({ layout: [...external] });
      expect(result.current.layout[0]?.x).toBe(0);
      expect(proposals).toHaveLength(1);
      vi.useRealTimers();
    });

    it("displays an accepted programmatic proposal from the controlled parent", () => {
      vi.useFakeTimers();
      const external: Layout = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];
      const { result, rerender } = renderHook(
        ({ layout }: { layout: Layout }) => useGridLayout({ layout, cols: 6 }),
        { initialProps: { layout: external } },
      );

      let resolution: LayoutResolution | undefined;
      act(() => {
        resolution = result.current.setLayout([{ i: "a", x: 2, y: 0, w: 1, h: 1 }]);
        vi.runAllTimers();
      });

      rerender({ layout: resolution?.layout ?? external });
      expect(result.current.layout[0]?.x).toBe(2);
      vi.useRealTimers();
    });

    it("keeps the current layout when a programmatic item fails allowedRegion", () => {
      const onLayoutChange = vi.fn();
      const { result } = renderHook(() =>
        useGridLayout({
          allowedRegion: { x: 0, y: 0, w: 2, h: 2 },
          cols: 6,
          layout: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
          onLayoutChange,
        }),
      );

      act(() => {
        result.current.setLayout([{ i: "a", x: 5, y: 5, w: 1, h: 1 }]);
      });

      expect(result.current.layout[0]).toMatchObject({ i: "a", x: 0, y: 0, w: 1, h: 1 });
      expect(onLayoutChange).not.toHaveBeenCalled();
    });

    it("rejects overlapping programmatic items and keeps the last valid layout", () => {
      const onLayoutChange = vi.fn();
      const { result } = renderHook(() =>
        useGridLayout({
          layout: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
          cols: 6,
          onLayoutChange,
        }),
      );

      let resolution: LayoutResolution | undefined;
      act(() => {
        resolution = result.current.setLayout([
          { i: "a", x: 0, y: 0, w: 1, h: 1 },
          { i: "b", x: 0, y: 0, w: 1, h: 1 },
        ]);
      });

      expect(resolution?.status).toBe("rejected");
      expect(result.current.layout).toEqual([{ i: "a", x: 0, y: 0, w: 1, h: 1 }]);
      expect(onLayoutChange).not.toHaveBeenCalled();
    });
  });

  describe("invalid snapshots", () => {
    it("does not enter state with duplicate IDs or NaN coordinates", () => {
      const { result, rerender } = renderHook(
        ({ layout }: { layout: Layout }) => useGridLayout({ layout, cols: 6 }),
        {
          initialProps: {
            layout: [
              { i: "dup", x: 0, y: 0, w: 1, h: 1 },
              { i: "dup", x: 2, y: 0, w: 1, h: 1 },
              { i: "nan", x: Number.NaN, y: 0, w: 1, h: 1 },
            ] as Layout,
          },
        },
      );

      const ids = result.current.layout.map((item) => item.i);
      expect(ids.filter((id) => id === "dup")).toHaveLength(0);
      expect(result.current.layout.some((item) => Number.isNaN(item.x))).toBe(false);
      expect(result.current.layoutDiagnostic).not.toBeNull();
      expect(result.current.layoutDiagnostic?.ids).toEqual(expect.arrayContaining(["dup", "nan"]));
      expect(result.current.layoutDiagnostic?.issues).toEqual(
        expect.arrayContaining([
          { id: "dup", field: "i" },
          { id: "nan", field: "x" },
        ]),
      );

      rerender({ layout: [{ i: "ok", x: 0, y: 0, w: 1, h: 1 }] });
      expect(result.current.layoutDiagnostic).toBeNull();
      expect(result.current.layout).toEqual([{ i: "ok", x: 0, y: 0, w: 1, h: 1 }]);
    });

    it("exposes a geometric snapshot diagnostic when minW cannot fit cols", () => {
      const { result, rerender } = renderHook(
        ({ layout, cols }: { layout: Layout; cols: number }) => useGridLayout({ layout, cols }),
        {
          initialProps: {
            cols: 2,
            layout: [{ i: "a", x: 0, y: 0, w: 3, h: 1, minW: 3 }],
          },
        },
      );

      expect(result.current.layoutDiagnostic).not.toBeNull();
      expect(result.current.layoutDiagnostic?.ids).toContain("a");
      expect(result.current.layout).toEqual([]);

      rerender({ cols: 6, layout: [{ i: "a", x: 0, y: 0, w: 3, h: 1, minW: 3 }] });
      expect(result.current.layoutDiagnostic).toBeNull();
      expect(result.current.layout[0]).toMatchObject({ i: "a", w: 3 });
    });

    it("does not emit a stale programmatic proposal after a newer external snapshot", async () => {
      const proposals: Layout[] = [];
      const { result, rerender } = renderHook(
        ({ layout }: { layout: Layout }) =>
          useGridLayout({
            cols: 6,
            layout,
            onLayoutChange: (next) => proposals.push(next),
          }),
        { initialProps: { layout: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }] } },
      );

      act(() => {
        result.current.setLayout([{ i: "a", x: 1, y: 0, w: 1, h: 1 }]);
      });
      rerender({ layout: [{ i: "a", x: 3, y: 0, w: 1, h: 1 }] });
      await act(async () => {
        await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
      });

      expect(result.current.layout[0]?.x).toBe(3);
      expect(proposals.some((layout) => layout[0]?.x === 1)).toBe(false);
    });

    it("does not publish a stale proposal after a cols-only geometry change", async () => {
      const proposals: Layout[] = [];
      const { result, rerender } = renderHook(
        ({ cols }: { cols: number }) =>
          useGridLayout({
            cols,
            layout: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
            onLayoutChange: (next) => proposals.push(next),
          }),
        { initialProps: { cols: 6 } },
      );

      act(() => {
        result.current.setLayout([{ i: "a", x: 5, y: 0, w: 1, h: 1 }]);
      });
      rerender({ cols: 3 });
      await act(async () => {
        await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
      });
      expect(proposals.some((layout) => layout[0]?.x === 5)).toBe(false);
      expect((result.current.layout[0]?.x ?? 0) + (result.current.layout[0]?.w ?? 1)).toBeLessThanOrEqual(3);
    });

    // With maxRows 1 the two tiles cannot fit in 6 cols: the fallback still has no
    // overlap and keeps both, with the one that does not fit below the row limit.
    it.each([undefined, 1])("keeps a fallback without overlaps when the new external layout is rejected (maxRows %s)", (maxRows) => {
      const { result, rerender } = renderHook(
        ({ layout, cols }: { layout: Layout; cols: number }) =>
          useGridLayout({ layout, cols, maxRows }),
        {
          initialProps: {
            cols: 12,
            layout: [
              { i: "a", x: 0, y: 0, w: 4, h: 1 },
              { i: "b", x: 8, y: 0, w: 4, h: 1 },
            ] as Layout,
          },
        },
      );

      // Duplicate ids: rejected. The previous layout clamped to 6 cols would overlap.
      rerender({
        cols: 6,
        layout: [
          { i: "a", x: 0, y: 0, w: 4, h: 1 },
          { i: "a", x: 2, y: 0, w: 4, h: 1 },
        ],
      });

      expect(result.current.layoutDiagnostic).not.toBeNull();
      expect(result.current.layout).toEqual([
        { i: "a", x: 0, y: 0, w: 4, h: 1 },
        { i: "b", x: 2, y: 1, w: 4, h: 1 },
      ]);
    });

    it("applies per-item constraints the same way through the layout prop and setLayout", () => {
      const itemConstraints = { a: { aspectRatio: 1 } };
      const incoming: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 1 },
        { i: "b", x: 0, y: 1, w: 2, h: 1 },
      ];
      const viaProp = renderHook(() =>
        useGridLayout({ layout: incoming, cols: 6, compactType: "vertical", itemConstraints }),
      );
      const viaSetLayout = renderHook(() =>
        useGridLayout({ layout: [], cols: 6, compactType: "vertical", itemConstraints }),
      );
      let proposal: LayoutResolution | undefined;
      act(() => {
        proposal = viaSetLayout.result.current.setLayout(incoming);
      });

      expect(proposal?.status).toBe("applied");
      expect(viaProp.result.current.layoutDiagnostic).toBeNull();
      expect(viaProp.result.current.layout).toEqual(proposal?.layout);
    });

    it("keeps a custom transformer result after compaction instead of publishing y=0", () => {
      const { result } = renderHook(() =>
        useGridLayout({
          cols: 6,
          compactType: "vertical",
          custom: (item) => ({ ...item, y: Math.max(5, item.y) }),
          layout: [],
        }),
      );
      let resolution: LayoutResolution | undefined;
      act(() => {
        resolution = result.current.setLayout([{ i: "a", x: 0, y: 5, w: 1, h: 1 }]);
      });
      const publishedY = resolution?.layout.find((item) => item.i === "a")?.y;
      if (resolution?.status === "applied") {
        expect(publishedY).toBeGreaterThanOrEqual(5);
      } else {
        expect(resolution?.status).toBe("rejected");
        expect(publishedY).not.toBe(0);
        expect(result.current.layout.find((item) => item.i === "a")).toBeUndefined();
      }
    });

    it("rejects custom constraints after compaction would move below y=5", () => {
      const { result } = renderHook(() =>
        useGridLayout({
          cols: 6,
          compactType: "vertical",
          custom: (item) => (item.y < 5 ? null : item),
          layout: [],
        }),
      );
      let resolution: LayoutResolution | undefined;
      act(() => {
        resolution = result.current.setLayout([{ i: "a", x: 0, y: 5, w: 1, h: 1 }]);
      });
      expect(resolution?.status).toBe("rejected");
      expect(resolution?.layout.find((item) => item.i === "a")?.y).not.toBe(0);
    });

    it("rejects drag stop when vertical compact would leave the allowed region", () => {
      const onLayoutChange = vi.fn();
      const { result } = renderHook(() =>
        useGridLayout({
          allowedRegion: { x: 0, y: 5, w: 6, h: 2 },
          cols: 6,
          collisionThrottleMs: 0,
          compactType: "vertical",
          layout: [{ i: "a", x: 0, y: 5, w: 1, h: 1 }],
          onLayoutChange,
        }),
      );

      expect(result.current.layout[0]).toMatchObject({ i: "a", y: 5 });
      act(() => {
        result.current.onDragStart("a");
      });
      act(() => {
        result.current.onDrag("a", 0, 5);
      });
      let stop: LayoutResolution | undefined;
      act(() => {
        stop = result.current.onDragStop("a");
      });
      expect(stop?.status).toBe("rejected");
      expect(stop?.layout[0]).toMatchObject({ y: 5 });
      expect(onLayoutChange).not.toHaveBeenCalled();
    });

    it("rejects resize stop when compact would move a neighbor out of its item region", () => {
      const onLayoutChange = vi.fn();
      const { result } = renderHook(() =>
        useGridLayout({
          cols: 6,
          compactType: "vertical",
          collisionThrottleMs: 0,
          itemConstraints: {
            b: { allowedRegion: { x: 0, y: 5, w: 6, h: 2 } },
          },
          layout: [
            { i: "a", x: 0, y: 0, w: 1, h: 1 },
            { i: "b", x: 0, y: 5, w: 1, h: 1 },
          ],
          onLayoutChange,
        }),
      );

      expect(result.current.layout.find((item) => item.i === "b")).toMatchObject({ y: 5 });
      act(() => {
        result.current.onResizeStart("a");
      });
      act(() => {
        result.current.onResize("a", 1, 2, 0, 0);
      });
      let stop: LayoutResolution | undefined;
      act(() => {
        stop = result.current.onResizeStop("a");
      });
      expect(["rejected", "unchanged"]).toContain(stop?.status);
      expect(stop?.layout.find((item) => item.i === "b")).toMatchObject({ y: 5 });
      expect(onLayoutChange).not.toHaveBeenCalled();
    });

    it("rejects programmatic compaction that leaves the allowed region", () => {
      const { result } = renderHook(() =>
        useGridLayout({
          allowedRegion: { x: 0, y: 5, w: 6, h: 2 },
          cols: 6,
          compactType: "vertical",
          layout: [],
        }),
      );

      let resolution: LayoutResolution | undefined;
      act(() => {
        resolution = result.current.setLayout([{ i: "a", x: 0, y: 5, w: 1, h: 1 }]);
      });
      expect(resolution?.status).toBe("rejected");
      expect(result.current.layout).toEqual([]);
    });

    it("keeps overlapping items when collisionMode is overlap", () => {
      const overlapping: Layout = [
        { i: "a", x: 0, y: 3, w: 1, h: 1 },
        { i: "b", x: 0, y: 3, w: 1, h: 1 },
      ];
      const { result } = renderHook(() =>
        useGridLayout({
          layout: overlapping,
          cols: 6,
          collisionMode: "overlap",
          compactType: "vertical",
        }),
      );

      expect(result.current.layout).toEqual(overlapping);
    });
  });

  describe("getItem", () => {
    it("returns item by ID", () => {
      const { result } = renderHook(() =>
        useGridLayout({
          layout: initialLayout,
          cols: 12,
        }),
      );

      const item = result.current.getItem("b");
      expect(item?.i).toBe("b");
      expect(item?.x).toBe(2);
    });

    it("returns undefined for non-existent ID", () => {
      const { result } = renderHook(() =>
        useGridLayout({
          layout: initialLayout,
          cols: 12,
        }),
      );

      const item = result.current.getItem("nonexistent");
      expect(item).toBeUndefined();
    });
  });

  describe("drag operations", () => {
    it("starts drag and updates drag state", () => {
      const { result } = renderHook(() =>
        useGridLayout({
          layout: initialLayout,
          cols: 12,
        }),
      );

      act(() => {
        result.current.onDragStart("a");
      });

      expect(result.current.dragState.dragging).not.toBeNull();
      expect(result.current.dragState.dragging?.i).toBe("a");
      expect(result.current.dragState.placeholder).not.toBeNull();
      expect(result.current.isInteracting).toBe(true);
    });

    it("returns null when dragging static item", () => {
      const layoutWithStatic: Layout = [{ i: "a", x: 0, y: 0, w: 2, h: 2, static: true }];

      const { result } = renderHook(() =>
        useGridLayout({
          layout: layoutWithStatic,
          cols: 12,
        }),
      );

      let returnValue: ReturnType<typeof result.current.onDragStart>;
      act(() => {
        returnValue = result.current.onDragStart("a");
      });

      expect(returnValue!).toBeNull();
      expect(result.current.dragState.dragging).toBeNull();
    });

    it("updates position during drag", () => {
      const { result } = renderHook(() =>
        useGridLayout({
          layout: initialLayout,
          cols: 12,
        }),
      );

      act(() => {
        result.current.onDragStart("a");
      });

      act(() => {
        result.current.onDrag("a", 4, 2);
      });

      // Placeholder should be updated
      expect(result.current.dragState.placeholder?.x).toBe(4);
      expect(result.current.dragState.placeholder?.y).toBe(2);
    });

    it("emits onLayoutChange once for an accepted change and not for a no-op", () => {
      const onLayoutChange = vi.fn();
      const { result } = renderHook(() =>
        useGridLayout({
          layout: initialLayout,
          cols: 12,
          collisionThrottleMs: 0,
          onLayoutChange,
        }),
      );

      act(() => {
        result.current.onDragStart("a");
      });
      act(() => {
        result.current.onDragStop("a");
      });
      expect(onLayoutChange).not.toHaveBeenCalled();

      act(() => {
        result.current.onDragStart("a");
      });
      act(() => {
        result.current.onDrag("a", 4, 0);
      });
      act(() => {
        result.current.onDragStop("a");
      });
      expect(onLayoutChange).toHaveBeenCalledTimes(1);
    });

    it("finalizes position on drag stop", () => {
      const onLayoutChange = vi.fn();

      const { result } = renderHook(() =>
        useGridLayout({
          layout: initialLayout,
          cols: 12,
          onLayoutChange,
        }),
      );

      act(() => {
        result.current.onDragStart("a");
      });

      act(() => {
        result.current.onDrag("a", 4, 0);
      });

      act(() => {
        result.current.onDragStop("a");
      });

      expect(result.current.dragState.dragging).toBeNull();
      expect(result.current.isInteracting).toBe(false);
      expect(onLayoutChange).toHaveBeenCalled();
    });
  });

  describe("resize operations", () => {
    it("starts resize and updates resize state", () => {
      const { result } = renderHook(() =>
        useGridLayout({
          layout: initialLayout,
          cols: 12,
        }),
      );

      act(() => {
        result.current.onResizeStart("a");
      });

      expect(result.current.resizeState.resizing).not.toBeNull();
      expect(result.current.resizeState.resizing?.i).toBe("a");
      expect(result.current.isInteracting).toBe(true);
    });

    it("updates dimensions during resize", () => {
      const { result } = renderHook(() =>
        useGridLayout({
          layout: initialLayout,
          cols: 12,
        }),
      );

      act(() => {
        result.current.onResizeStart("a");
      });

      act(() => {
        result.current.onResize("a", 4, 3, 0, 0);
      });

      // Find item in layout
      const item = result.current.layout.find((i) => i.i === "a");
      expect(item?.w).toBe(4);
      expect(item?.h).toBe(3);
    });

    it("respects minW and maxW constraints", () => {
      const layoutWithConstraints: Layout = [{ i: "a", x: 0, y: 0, w: 2, h: 2, minW: 2, maxW: 4 }];

      const { result } = renderHook(() =>
        useGridLayout({
          layout: layoutWithConstraints,
          cols: 12,
        }),
      );

      act(() => {
        result.current.onResizeStart("a");
      });

      // Try to resize below minW
      act(() => {
        result.current.onResize("a", 1, 2, 0, 0);
      });

      let item = result.current.layout.find((i) => i.i === "a");
      expect(item?.w).toBe(2); // Should be clamped to minW

      // Try to resize above maxW
      act(() => {
        result.current.onResize("a", 10, 2, 0, 0);
      });

      item = result.current.layout.find((i) => i.i === "a");
      expect(item?.w).toBe(4); // Should be clamped to maxW
    });

    it("keeps a single west pull delivered in the same batch as resize start", () => {
      const layout = [
        { i: "M", x: 0, y: 0, w: 5, h: 4 },
        { i: "I", x: 5, y: 0, w: 2, h: 4 },
        { i: "T", x: 7, y: 0, w: 5, h: 4 },
      ];
      const { result } = renderHook(() => useGridLayout({
        layout, cols: 12, maxRows: 4, compactType: null, collisionMode: "swap", resizeNeighbors: "shrink",
      }));
      act(() => {
        result.current.onResizeStart("T");
        result.current.onResize("T", 9, 4, 3, 0);
      });
      act(() => {
        expect(result.current.onResizeStop("T").layout).toMatchObject([
          layout[0], { i: "I", x: 5, w: 1 }, { i: "T", x: 6, w: 6 },
        ]);
      });
    });

    it("finalizes on resize stop", () => {
      const onLayoutChange = vi.fn();

      const { result } = renderHook(() =>
        useGridLayout({
          layout: initialLayout,
          cols: 12,
          onLayoutChange,
        }),
      );

      act(() => {
        result.current.onResizeStart("a");
      });

      act(() => {
        result.current.onResize("a", 4, 4, 0, 0);
      });

      act(() => {
        result.current.onResizeStop("a");
      });

      expect(result.current.resizeState.resizing).toBeNull();
      expect(result.current.isInteracting).toBe(false);
      expect(onLayoutChange).toHaveBeenCalled();
    });

    it("atomically restores the pre-resize layout on cancel", () => {
      const onLayoutChange = vi.fn();
      const { result } = renderHook(() =>
        useGridLayout({
          cols: 12,
          layout: initialLayout,
          onLayoutChange,
        }),
      );

      act(() => result.current.onResizeStart("a"));
      act(() => result.current.onResize("a", 5, 4, 0, 0));
      expect(result.current.layout.find((item) => item.i === "a")?.w).toBe(5);

      act(() => result.current.onResizeCancel("a"));

      expect(result.current.layout).toEqual(initialLayout);
      expect(result.current.resizeState.resizing).toBeNull();
      expect(result.current.isInteracting).toBe(false);
      expect(onLayoutChange).not.toHaveBeenCalled();
    });

    it("atomically restores the pre-drag layout on cancel", () => {
      const onLayoutChange = vi.fn();
      const { result } = renderHook(() =>
        useGridLayout({
          cols: 12,
          layout: initialLayout,
          onLayoutChange,
        }),
      );

      act(() => result.current.onDragStart("a"));
      act(() => result.current.onDrag("a", 1, 0));
      expect(result.current.layout.find((item) => item.i === "a")?.x).toBe(1);

      act(() => result.current.onDragCancel("a"));

      expect(result.current.layout).toEqual(initialLayout);
      expect(result.current.dragState.dragging).toBeNull();
      expect(result.current.isInteracting).toBe(false);
      expect(onLayoutChange).not.toHaveBeenCalled();
    });
  });

  describe("collision modes", () => {
    describe("push mode", () => {
      it("processes drag operations in push mode", () => {
        const pushLayout: Layout = [
          { i: "a", x: 0, y: 0, w: 2, h: 2 },
          { i: "b", x: 4, y: 0, w: 2, h: 2 }, // Separated position
        ];

        const onLayoutChange = vi.fn();

        const { result } = renderHook(() =>
          useGridLayout({
            layout: pushLayout,
            cols: 12,
            collisionMode: "push",
            onLayoutChange,
          }),
        );

        act(() => {
          result.current.onDragStart("a");
        });

        // Drag to a non-colliding position
        act(() => {
          result.current.onDrag("a", 2, 0);
        });

        let proposal: LayoutResolution["layout"] = [];
        act(() => {
          proposal = result.current.onDragStop("a").layout;
        });

        expect(result.current.layout.find((i) => i.i === "a")?.x).toBe(0);
        const itemA = proposal.find((i) => i.i === "a");
        const itemB = proposal.find((i) => i.i === "b");

        expect(itemA).toBeDefined();
        expect(itemB).toBeDefined();
        expect(onLayoutChange).toHaveBeenCalled();
        expect(itemA?.x).toBe(2);
      });
    });

    describe("none mode", () => {
      it("allows overlap", () => {
        const overlapLayout: Layout = [
          { i: "a", x: 0, y: 0, w: 2, h: 2 },
          { i: "b", x: 2, y: 0, w: 2, h: 2 },
        ];

        const { result } = renderHook(() =>
          useGridLayout({
            layout: overlapLayout,
            cols: 12,
            collisionMode: "none",
          }),
        );

        act(() => {
          result.current.onDragStart("a");
        });

        act(() => {
          result.current.onDrag("a", 2, 0);
        });

        let proposal: LayoutResolution["layout"] = [];
        act(() => {
          proposal = result.current.onDragStop("a").layout;
        });

        expect(result.current.layout.find((i) => i.i === "a")?.x).toBe(0);
        const itemA = proposal.find((i) => i.i === "a");
        const itemB = proposal.find((i) => i.i === "b");

        expect(itemA?.x).toBe(2);
        expect(itemB?.x).toBe(2);
      });

      it("can bring overlapped item to front automatically", () => {
        const overlapLayout: Layout = [
          { i: "a", x: 0, y: 0, w: 2, h: 2, z: 1 },
          { i: "b", x: 2, y: 0, w: 2, h: 2, z: 3 },
        ];

        const { result } = renderHook(() =>
          useGridLayout({
            layout: overlapLayout,
            cols: 12,
            collisionMode: "overlap",
            overlapLayering: "bring-to-front",
          }),
        );

        act(() => {
          result.current.onDragStart("a");
        });

        act(() => {
          result.current.onDrag("a", 2, 0);
        });

        let proposal: Layout = [];
        act(() => {
          proposal = result.current.onDragStop("a").layout;
        });

        const itemA = proposal.find((item) => item.i === "a");
        const itemB = proposal.find((item) => item.i === "b");

        expect(itemA?.z ?? 0).toBeGreaterThan(itemB?.z ?? 0);
        expect(result.current.layout.find((item) => item.i === "a")?.z ?? 1).toBe(1);
      });
    });
  });

  describe("preventCollision", () => {
    it("blocks a drag onto a neighbor and proposes no move", () => {
      const onLayoutChange = vi.fn();
      const { result } = renderHook(() =>
        useGridLayout({
          layout: initialLayout,
          cols: 12,
          collisionMode: "blocking",
          onLayoutChange,
        }),
      );

      act(() => {
        result.current.onDragStart("a");
      });
      act(() => {
        result.current.onDrag("a", 2, 0);
      });

      let stop: LayoutResolution | undefined;
      act(() => {
        stop = result.current.onDragStop("a");
      });

      expect(stop?.status).not.toBe("applied");
      expect(stop?.layout.find((i) => i.i === "a")).toMatchObject({ x: 0, y: 0 });
      expect(stop?.layout.find((i) => i.i === "b")).toMatchObject({ x: 2, y: 0 });
      expect(onLayoutChange).not.toHaveBeenCalled();
    });
  });

  describe("collision runtime tuning", () => {
    it("throttles drag collision processing when collisionThrottleMs is configured", () => {
      vi.useFakeTimers();

      const { result } = renderHook(() =>
        useGridLayout({
          layout: initialLayout,
          cols: 12,
          collisionThrottleMs: 1000,
        }),
      );

      act(() => {
        result.current.onDragStart("a");
      });

      act(() => {
        result.current.onDrag("a", 4, 0);
      });

      expect(result.current.dragState.placeholder?.x).toBe(4);

      act(() => {
        result.current.onDrag("a", 8, 0);
      });

      // Stays at 4 because the second drag falls inside the throttle window
      expect(result.current.dragState.placeholder?.x).toBe(4);

      act(() => {
        vi.advanceTimersByTime(1001);
        result.current.onDrag("a", 8, 0);
      });

      expect(result.current.dragState.placeholder?.x).toBe(8);

      vi.useRealTimers();
    });
  });

  describe("accepted collision results", () => {
    const chain: Layout = [
      { i: "moving", x: 1, y: 0, w: 1, h: 1 },
      ...Array.from({ length: 10 }, (_, n) => ({
        i: "t" + n,
        x: 0,
        y: n,
        w: 1,
        h: 1,
      })),
    ];

    it("does not preview an incomplete cascade and commits a valid stop result", () => {
      const { result } = renderHook(() =>
        useGridLayout({
          layout: chain,
          cols: 2,
          collisionMode: "push",
          compactType: null,
          collisionThrottleMs: 0,
          collisionMaxIterations: 50,
          collisionMaxPushItems: 5,
        }),
      );

      const start = result.current.layout.map((item) => ({ ...item }));

      act(() => {
        result.current.onDragStart("moving");
      });
      act(() => {
        result.current.onDrag("moving", 0, 0);
      });

      expect(overlaps(result.current.layout)).toBe(false);
      expect(result.current.layout.find((item) => item.i === "moving")?.x).toBe(1);

      let proposal: Layout = [];
      act(() => {
        proposal = result.current.onDragStop("moving").layout;
      });

      expect(result.current.layout.find((item) => item.i === "moving")).toMatchObject({
        x: 1,
        y: 0,
      });
      expect(overlaps(proposal)).toBe(false);
      expect(proposal.map((item) => item.i).sort()).toEqual(start.map((item) => item.i).sort());
      expect(proposal.find((item) => item.i === "moving")).toMatchObject({
        x: 0,
        y: 0,
      });
      for (const item of proposal) {
        expect(item.w).toBeGreaterThan(0);
        expect(item.h).toBeGreaterThan(0);
        expect(item.x + item.w).toBeLessThanOrEqual(2);
      }
    });

    it("flushes the latest throttled target on stop", () => {
      vi.useFakeTimers();
      const { result } = renderHook(() =>
        useGridLayout({
          layout: [
            { i: "a", x: 0, y: 0, w: 2, h: 2 },
            { i: "b", x: 2, y: 0, w: 2, h: 2 },
          ],
          cols: 12,
          collisionThrottleMs: 1000,
        }),
      );

      act(() => {
        result.current.onDragStart("a");
      });
      act(() => {
        result.current.onDrag("a", 4, 0);
      });
      act(() => {
        result.current.onDrag("a", 8, 0);
      });
      expect(result.current.dragState.placeholder?.x).toBe(4);

      let proposal: Layout = [];
      act(() => {
        proposal = result.current.onDragStop("a").layout;
      });

      expect(result.current.layout.find((item) => item.i === "a")?.x).toBe(0);
      expect(proposal.find((item) => item.i === "a")?.x).toBe(8);
      expect(overlaps(proposal)).toBe(false);
      vi.useRealTimers();
    });

    it("restores the start snapshot on cancel", () => {
      const { result } = renderHook(() =>
        useGridLayout({
          layout: chain,
          cols: 2,
          collisionThrottleMs: 0,
          collisionMaxPushItems: 50,
        }),
      );

      act(() => {
        result.current.onDragStart("moving");
      });
      act(() => {
        result.current.onDrag("moving", 0, 0);
      });
      act(() => {
        result.current.onDragCancel("moving");
      });

      expect(result.current.layout.find((item) => item.i === "moving")).toMatchObject({
        x: 1,
        y: 0,
      });
      expect(result.current.layout.find((item) => item.i === "t0")).toMatchObject({
        x: 0,
        y: 0,
      });
    });

    it("applies metadata-only external updates and ignores equal new arrays during drag", () => {
      const base: Layout = [{ i: "a", x: 0, y: 0, w: 3, h: 1, minW: 1, isDraggable: true, z: 1 }];
      const { result, rerender } = renderHook(
        ({ layout }: { layout: Layout }) =>
          useGridLayout({
            layout,
            cols: 12,
            collisionThrottleMs: 0,
          }),
        { initialProps: { layout: base } },
      );

      act(() => {
        result.current.onDragStart("a");
      });

      act(() => {
        rerender({ layout: [{ ...base[0]! }] });
      });
      expect(result.current.dragState.dragging).not.toBeNull();

      act(() => {
        rerender({
          layout: [{ i: "a", x: 0, y: 0, w: 3, h: 1, minW: 2, isDraggable: false, z: 7 }],
        });
      });

      expect(result.current.dragState.dragging).toBeNull();
      expect(result.current.layout[0]).toMatchObject({ minW: 2, isDraggable: false, z: 7, w: 3 });
    });

    it("blocks resize into a neighbor when preventCollision is set", () => {
      const { result } = renderHook(() =>
        useGridLayout({
          layout: [
            { i: "a", x: 0, y: 0, w: 1, h: 1 },
            { i: "b", x: 1, y: 0, w: 1, h: 1 },
          ],
          cols: 6,
          collisionMode: "blocking",
        }),
      );

      act(() => {
        result.current.onResizeStart("a");
      });
      act(() => {
        result.current.onResize("a", 2, 1, 0, 0);
      });
      let stop: LayoutResolution | undefined;
      act(() => {
        stop = result.current.onResizeStop("a");
      });

      expect(stop?.status).not.toBe("applied");
      expect(stop?.layout.find((item) => item.i === "a")).toMatchObject({
        x: 0,
        y: 0,
        w: 1,
        h: 1,
      });
      expect(stop?.layout.find((item) => item.i === "b")).toMatchObject({
        x: 1,
        y: 0,
        w: 1,
        h: 1,
      });
    });

    it("shrinks neighbors on resize, stops at their minimum and restores them going back", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 1 },
        { i: "b", x: 2, y: 0, w: 4, h: 1, minW: 2 },
        { i: "locked", x: 0, y: 1, w: 6, h: 1, static: true },
      ];
      const { result } = renderHook(() =>
        useGridLayout({ layout, cols: 6, maxRows: 2, resizeNeighbors: "shrink" }),
      );
      const box = (items: Layout, id: string) => {
        const { x, y, w, h } = items.find((item) => item.i === id)!;
        return [x, y, w, h];
      };

      act(() => {
        result.current.onResizeStart("a");
      });
      act(() => {
        result.current.onResize("a", 6, 2, 0, 0);
      });
      expect(box(result.current.layout, "a")).toEqual([0, 0, 4, 1]);
      expect(box(result.current.layout, "b")).toEqual([4, 0, 2, 1]);
      expect(box(result.current.layout, "locked")).toEqual([0, 1, 6, 1]);

      act(() => {
        result.current.onResize("a", 1, 1, 0, 0);
      });
      expect(box(result.current.layout, "b")).toEqual([2, 0, 4, 1]);
    });

    it("clamps drag and resize to a finite maxRows footprint", () => {
      const { result } = renderHook(() =>
        useGridLayout({
          layout: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
          cols: 4,
          maxRows: 2,
          collisionThrottleMs: 0,
        }),
      );

      act(() => {
        result.current.onDragStart("a");
      });
      act(() => {
        result.current.onDrag("a", 0, 8);
      });
      let dragProposal: Layout = [];
      act(() => {
        dragProposal = result.current.onDragStop("a").layout;
      });
      expect(result.current.layout[0]).toMatchObject({ y: 0, h: 1 });
      expect(dragProposal[0]).toMatchObject({ y: 1, h: 1 });

      act(() => {
        result.current.onResizeStart("a");
      });
      act(() => {
        result.current.onResize("a", 1, 8, 0, 1);
      });
      let resizeProposal: Layout = [];
      act(() => {
        resizeProposal = result.current.onResizeStop("a").layout;
      });
      expect(result.current.layout[0]).toMatchObject({ y: 0, h: 1 });
      expect(resizeProposal[0]!.y + resizeProposal[0]!.h).toBeLessThanOrEqual(2);
    });

    it.each([1, 50])("finishes resize without overlap with preview push budget %s", (pushBudget) => {
      const { result } = renderHook(() =>
        useGridLayout({
          layout: [
            { i: "R", x: 0, y: 0, w: 2, h: 1 },
            { i: "B", x: 0, y: 1, w: 2, h: 2 },
            { i: "C", x: 0, y: 3, w: 2, h: 2 },
          ],
          cols: 12,
          collisionMaxIterations: 50,
          collisionMaxPushItems: pushBudget,
        }),
      );

      act(() => {
        result.current.onResizeStart("R");
      });
      act(() => {
        result.current.onResize("R", 2, 4, 0, 0);
      });
      let proposal: Layout = [];
      act(() => {
        proposal = result.current.onResizeStop("R").layout;
      });

      expect(result.current.layout.find((item) => item.i === "R")).toMatchObject({
        w: 2,
        h: 1,
      });
      expect(proposal.find((item) => item.i === "R")).toMatchObject({
        w: 2,
        h: 4,
      });
      expect(overlaps(proposal)).toBe(false);
    });

    it("displays the supplied layout after a declined controlled proposal", () => {
      const external: Layout = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];
      const { result } = renderHook(() =>
        useGridLayout({
          layout: external,
          cols: 6,
          collisionThrottleMs: 0,
        }),
      );

      act(() => {
        result.current.onDragStart("a");
      });
      act(() => {
        result.current.onDrag("a", 2, 0);
      });
      let proposal: Layout = [];
      act(() => {
        proposal = result.current.onDragStop("a").layout;
      });

      expect(proposal[0]?.x).toBe(2);
      expect(result.current.layout[0]?.x).toBe(0);
    });

    it("cancels an active gesture when cols change and ignores equal-value replacements", () => {
      const item: Layout[number] = { i: "a", x: 0, y: 0, w: 1, h: 1 };
      const { result, rerender } = renderHook(
        ({ layout, cols }: { layout: Layout; cols: number }) =>
          useGridLayout({
            layout,
            cols,
            collisionThrottleMs: 0,
          }),
        { initialProps: { layout: [item], cols: 6 } },
      );

      act(() => {
        result.current.onDragStart("a");
      });
      act(() => {
        rerender({ layout: [{ ...item }], cols: 6 });
      });
      expect(result.current.isInteracting).toBe(true);

      act(() => {
        rerender({ layout: [item], cols: 4 });
      });
      expect(result.current.isInteracting).toBe(false);
    });

    it("does not store a resize preview that pushes a neighbor out of its region", () => {
      const proposals: Layout[] = [];
      const { result } = renderHook(() =>
        useGridLayout({
          compactType: null,
          cols: 6,
          itemConstraints: { b: { allowedRegion: { x: 2, y: 0, w: 1, h: 1 } } },
          layout: [
            { i: "a", x: 0, y: 0, w: 1, h: 1 },
            { i: "b", x: 2, y: 0, w: 1, h: 1 },
          ],
          onLayoutChange: (layout) => {
            proposals.push(layout);
          },
        }),
      );

      act(() => {
        result.current.onResizeStart("a");
      });
      let first: LayoutResolution | undefined;
      act(() => {
        first = result.current.onResize("a", 2, 1, 0, 0);
      });
      expect(first?.status).toBe("applied");
      expect(result.current.layout.find((item) => item.i === "b")?.y).toBe(0);
      let second: LayoutResolution | undefined;
      act(() => {
        second = result.current.onResize("a", 3, 1, 0, 0);
      });
      expect(second).toBeUndefined();
      expect(result.current.layout.find((item) => item.i === "b")).toMatchObject({ x: 2, y: 0 });
      expect(result.current.layout.find((item) => item.i === "a")?.w).toBe(2);
      let final: LayoutResolution | undefined;
      act(() => {
        final = result.current.onResizeStop("a");
      });
      expect(final?.layout.find((item) => item.i === "a")?.w).toBe(2);
      expect(final?.layout.find((item) => item.i === "b")).toMatchObject({ x: 2, y: 0 });
      expect(proposals).toHaveLength(1);
      expect(proposals[0]?.find((item) => item.i === "a")?.w).toBe(2);
    });

    it("commits the last valid resize preview when the final target is impossible", () => {
      const proposals: Layout[] = [];
      const { result } = renderHook(() =>
        useGridLayout({
          layout: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
          cols: 6,
          custom: (item) => (item.w > 2 ? null : item),
          onLayoutChange: (layout) => {
            proposals.push(layout);
          },
        }),
      );

      act(() => {
        result.current.onResizeStart("a");
      });
      act(() => {
        result.current.onResize("a", 2, 1, 0, 0);
      });
      expect(result.current.layout[0]?.w).toBe(2);
      act(() => {
        result.current.onResize("a", 3, 1, 0, 0);
      });
      let resolution: LayoutResolution | undefined;
      act(() => {
        resolution = result.current.onResizeStop("a");
      });

      expect(resolution?.status).toBe("applied");
      expect(resolution?.layout[0]?.w).toBe(2);
      expect(proposals).toHaveLength(1);
      expect(proposals[0]?.[0]?.w).toBe(2);
    });

    it("restores the start snapshot on resize cancel after a valid preview", () => {
      const proposals: Layout[] = [];
      const { result } = renderHook(() =>
        useGridLayout({
          layout: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
          cols: 6,
          onLayoutChange: (layout) => {
            proposals.push(layout);
          },
        }),
      );

      act(() => {
        result.current.onResizeStart("a");
      });
      act(() => {
        result.current.onResize("a", 2, 1, 0, 0);
      });
      act(() => {
        result.current.onResizeCancel("a");
      });

      expect(result.current.layout[0]?.w).toBe(1);
      expect(proposals).toHaveLength(0);
    });

    it("applies a per-tile custom constraint on programmatic and drag paths", () => {
      const { result } = renderHook(() =>
        useGridLayout({
          layout: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
          cols: 6,
          collisionThrottleMs: 0,
          custom: (item) => ({ ...item, x: 2 }),
        }),
      );

      let programmed: LayoutResolution | null = null;
      act(() => {
        programmed = result.current.setLayout([{ i: "a", x: 0, y: 0, w: 1, h: 1 }]);
      });
      expect(programmed?.layout[0]?.x).toBe(2);

      act(() => {
        result.current.onDragStart("a");
      });
      act(() => {
        result.current.onDrag("a", 5, 0);
      });
      let proposal: Layout = [];
      act(() => {
        proposal = result.current.onDragStop("a").layout;
      });
      expect(proposal[0]?.x).toBe(2);
    });
  });
});

function overlaps(layout: Layout): boolean {
  for (let i = 0; i < layout.length; i++) {
    for (let j = i + 1; j < layout.length; j++) {
      const a = layout[i]!;
      const b = layout[j]!;
      if (a.i === b.i) continue;
      if (a.x + a.w <= b.x) continue;
      if (a.x >= b.x + b.w) continue;
      if (a.y + a.h <= b.y) continue;
      if (a.y >= b.y + b.h) continue;
      return true;
    }
  }
  return false;
}
