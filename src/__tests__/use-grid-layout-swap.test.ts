import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useGridLayout } from "../hooks/use-grid-layout";
import type { Layout } from "../types";

describe("useGridLayout Swap Logic", () => {
  const initialLayout: Layout = [
    { i: "A", x: 0, y: 0, w: 2, h: 1 },
    { i: "B", x: 0, y: 1, w: 2, h: 1 },
  ];

  it("successfully swaps items when dragging over another item", () => {
    const { result } = renderHook(() =>
      useGridLayout({
        layout: initialLayout,
        cols: 12,
        collisionMode: "swap",
        allowOverlap: false,
        compactType: null,
      }),
    );

    // Start dragging Item A
    act(() => {
      result.current.onDragStart("A");
    });

    // 2. Drag Item A to (0,1) - on top of Item B
    act(() => {
      result.current.onDrag("A", 0, 1);
    });

    // 3. Verify Layout State
    // Item A should be at (0,1) (dragged position)
    // Item B should be swapped to (0,0) (A's original position)
    const itemA = result.current.layout.find((i) => i.i === "A");
    const itemB = result.current.layout.find((i) => i.i === "B");

    expect(itemA).toMatchObject({ x: 0, y: 1 });
    expect(itemB).toMatchObject({ x: 0, y: 0 });
  });

  it("large item dragged onto smaller item: no overlap (adaptiveSwap=true, default)", () => {
    // Large 3x2 item dragged over a small 1x1 item. They should swap sizes — no overlap.
    const layout: Layout = [
      { i: "big", x: 0, y: 0, w: 3, h: 2 },
      { i: "small", x: 0, y: 3, w: 1, h: 1 },
    ];
    const { result } = renderHook(() =>
      useGridLayout({
        layout,
        cols: 12,
        collisionMode: "swap",
        compactType: null,
        allowOverlap: false,
        // adaptiveSwap defaults to true
      }),
    );

    act(() => {
      result.current.onDragStart("big");
    });
    // Drag big onto small's position so they overlap enough to trigger swap
    act(() => {
      result.current.onDrag("big", 0, 3);
    });

    const big = result.current.layout.find((i) => i.i === "big")!;
    const small = result.current.layout.find((i) => i.i === "small")!;

    // No overlap allowed
    const overlapX = Math.min(big.x + big.w, small.x + small.w) - Math.max(big.x, small.x);
    const overlapY = Math.min(big.y + big.h, small.y + small.h) - Math.max(big.y, small.y);
    const hasOverlap = overlapX > 0 && overlapY > 0;
    expect(hasOverlap).toBe(false);
  });

  it("large item dragged onto smaller item: no overlap (adaptiveSwap=false, falls back to push)", () => {
    // Without adaptive swap, the engine must fall back to push — still no overlap.
    const layout: Layout = [
      { i: "big", x: 0, y: 0, w: 4, h: 2 },
      { i: "small", x: 0, y: 4, w: 1, h: 1 },
      { i: "other", x: 1, y: 4, w: 3, h: 1 },
    ];
    const { result } = renderHook(() =>
      useGridLayout({
        layout,
        cols: 12,
        collisionMode: "swap",
        adaptiveSwap: false,
        compactType: null,
        allowOverlap: false,
      }),
    );

    act(() => {
      result.current.onDragStart("big");
    });
    act(() => {
      result.current.onDrag("big", 0, 4);
    });

    const items = result.current.layout;
    // Every pair of items must be collision-free
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        expect(ox > 0 && oy > 0).toBe(false);
      }
    }
  });

  it("does not swap into a new item until enter threshold is reached", () => {
    const layout: Layout = [
      { i: "A", x: 0, y: 0, w: 2, h: 2 },
      { i: "B", x: 3, y: 0, w: 2, h: 2 },
    ];
    const { result } = renderHook(() =>
      useGridLayout({
        layout,
        cols: 12,
        collisionMode: "swap",
        compactType: null,
        allowOverlap: false,
        swapEnterThreshold: 0.75,
        swapExitThreshold: 0.25,
      }),
    );

    act(() => {
      result.current.onDragStart("A");
    });
    act(() => {
      result.current.onDrag("A", 2, 0);
    });

    expect(result.current.layout.find((i) => i.i === "B")).not.toMatchObject({ x: 0, y: 0 });
  });

  it("delays swap reaction while candidate overlap is only transient", () => {
    vi.useFakeTimers();

    const { result } = renderHook(() =>
      useGridLayout({
        layout: initialLayout,
        cols: 12,
        collisionMode: "swap",
        allowOverlap: false,
        collisionThrottleMs: 0,
        compactType: null,
        swapActivationDelayMs: 120,
      }),
    );

    act(() => {
      result.current.onDragStart("A");
    });
    act(() => {
      result.current.onDrag("A", 0, 1);
    });

    expect(result.current.layout.find((i) => i.i === "A")).toMatchObject({ x: 0, y: 1 });
    expect(result.current.layout.find((i) => i.i === "B")).toMatchObject({ x: 0, y: 1 });

    act(() => {
      vi.advanceTimersByTime(119);
    });

    expect(result.current.layout.find((i) => i.i === "B")).toMatchObject({ x: 0, y: 1 });

    act(() => {
      vi.advanceTimersByTime(1);
    });

    expect(result.current.layout.find((i) => i.i === "B")).toMatchObject({ x: 0, y: 0 });
  });

  it("cancels pending swap delay when leaving candidate before timeout", () => {
    vi.useFakeTimers();

    const { result } = renderHook(() =>
      useGridLayout({
        layout: initialLayout,
        cols: 12,
        collisionMode: "swap",
        allowOverlap: false,
        collisionThrottleMs: 0,
        compactType: null,
        swapActivationDelayMs: 120,
      }),
    );

    act(() => {
      result.current.onDragStart("A");
    });
    act(() => {
      result.current.onDrag("A", 0, 1);
    });
    act(() => {
      result.current.onDrag("A", 3, 1);
      vi.advanceTimersByTime(120);
    });

    expect(result.current.layout.find((i) => i.i === "B")).toMatchObject({ x: 0, y: 1 });
  });

  it("does not force a delayed swap while drag input is still active", () => {
    vi.useFakeTimers();

    const tallLayout: Layout = [
      { i: "A", x: 0, y: 0, w: 2, h: 1 },
      { i: "B", x: 0, y: 1, w: 2, h: 3 },
    ];

    const { result } = renderHook(() =>
      useGridLayout({
        layout: tallLayout,
        cols: 12,
        collisionMode: "swap",
        allowOverlap: false,
        collisionThrottleMs: 0,
        compactType: null,
        swapActivationDelayMs: 120,
      }),
    );

    act(() => {
      result.current.onDragStart("A");
    });
    act(() => {
      result.current.onDrag("A", 0, 1);
    });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    act(() => {
      result.current.onDrag("A", 0, 2);
    });
    act(() => {
      vi.advanceTimersByTime(20);
    });

    expect(result.current.layout.find((i) => i.i === "B")).toMatchObject({ x: 0, y: 1 });

    act(() => {
      vi.advanceTimersByTime(28);
    });

    expect(result.current.layout.find((i) => i.i === "B")).toMatchObject({ x: 0, y: 0 });
  });
});

afterEach(() => {
  vi.useRealTimers();
});
