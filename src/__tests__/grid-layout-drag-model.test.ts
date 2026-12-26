import { describe, expect, it } from "vitest";

import {
  createDragSession,
  resolveGridDrag,
  type DragResolutionConfig,
} from "../hooks/grid-layout-drag-model";
import type { Layout } from "../types";
import { collides, getLayoutItem } from "../utils/collision";

const createConfig = (
  overrides: Partial<DragResolutionConfig> = {},
): DragResolutionConfig => ({
  cols: 4,
  collisionMode: "push",
  compactType: null,
  adaptiveSwap: true,
  preventCollision: false,
  allowOverlap: false,
  collisionMaxIterations: 50,
  collisionMaxPushItems: 5,
  ...overrides,
});

describe("grid layout drag model", () => {
  it("rejects stop compaction that would leave the allowed region", () => {
    const original: Layout = [{ i: "a", x: 0, y: 5, w: 1, h: 1 }];
    const result = resolveGridDrag({
      phase: "stop",
      originalLayout: original,
      currentLayout: original,
      itemId: "a",
      target: { x: 0, y: 5 },
      config: createConfig({
        cols: 6,
        compactType: "vertical",
        allowedRegion: { x: 0, y: 5, w: 6, h: 2 },
      }),
      activeCandidateId: null,
    });
    expect(result.status).toBe("rejected");
    expect(getLayoutItem(result.layout, "a")).toMatchObject({ x: 0, y: 5 });
  });

  it("does not compact overlapping items when overlap is enabled", () => {
    const overlapLayout: Layout = [
      { i: "a", x: 0, y: 0, w: 1, h: 1 },
      { i: "b", x: 0, y: 2, w: 1, h: 1 },
    ];
    const result = resolveGridDrag({
      phase: "stop",
      originalLayout: overlapLayout,
      currentLayout: overlapLayout,
      itemId: "b",
      target: { x: 0, y: 0 },
      config: createConfig({
        allowOverlap: true,
        compactType: "vertical",
        collisionMode: "push",
      }),
      activeCandidateId: null,
    });
    expect(result.status).toBe("applied");
    expect(getLayoutItem(result.layout, "b")).toMatchObject({ x: 0, y: 0 });
    expect(getLayoutItem(result.layout, "a")).toMatchObject({ x: 0, y: 0 });
  });

  it("applies shared layout constraints before collision for drag", () => {
    const original: Layout = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];
    const result = resolveGridDrag({
      phase: "frame",
      originalLayout: original,
      itemId: "a",
      target: { x: 3, y: 0 },
      config: createConfig({ cols: 6, stepX: 2 }),
      activeCandidateId: null,
      candidate: { kind: "compute" },
      deferSwapReaction: false,
    });
    expect(result.status).toBe("applied");
    expect(getLayoutItem(result.layout, "a")).toMatchObject({ x: 4, y: 0 });
  });

  it("uses the same swap policy for a frame and stop", () => {
    const original: Layout = [
      { i: "a", x: 0, y: 0, w: 2, h: 1 },
      { i: "b", x: 0, y: 1, w: 2, h: 1 },
    ];
    const snapshot = structuredClone(original);
    const config = createConfig({ collisionMode: "swap" });
    const frame = resolveGridDrag({
      phase: "frame",
      originalLayout: original,
      itemId: "a",
      target: { x: 0, y: 1 },
      config,
      activeCandidateId: null,
      candidate: { kind: "compute" },
      deferSwapReaction: false,
    });
    const stop = resolveGridDrag({
      phase: "stop",
      originalLayout: original,
      currentLayout: frame.layout,
      itemId: "a",
      target: { x: 0, y: 1 },
      config,
      activeCandidateId: frame.candidate.activeId,
    });

    expect(frame.candidate.outcome).toBe("swapped");
    expect(stop.layout).toEqual(frame.layout);
    expect(original).toEqual(snapshot);
  });

  it("rebuilds every frame from the original drag snapshot", () => {
    const original: Layout = [
      { i: "a", x: 0, y: 0, w: 2, h: 1 },
      { i: "b", x: 0, y: 1, w: 2, h: 1 },
    ];
    const config = createConfig();

    resolveGridDrag({
      phase: "frame",
      originalLayout: original,
      itemId: "a",
      target: { x: 0, y: 1 },
      config,
      activeCandidateId: null,
      candidate: { kind: "precomputed", candidateId: null },
      deferSwapReaction: false,
    });
    const nextFrame = resolveGridDrag({
      phase: "frame",
      originalLayout: original,
      itemId: "a",
      target: { x: 2, y: 2 },
      config,
      activeCandidateId: null,
      candidate: { kind: "precomputed", candidateId: null },
      deferSwapReaction: false,
    });

    expect(nextFrame.layout.find((item) => item.i === "b")).toMatchObject({ x: 0, y: 1 });
  });

  it("keeps none free and gives fluid its vertical stop compaction", () => {
    const current: Layout = [
      { i: "a", x: 0, y: 3, w: 1, h: 1 },
      { i: "b", x: 0, y: 3, w: 1, h: 1 },
    ];
    const none = resolveGridDrag({
      phase: "stop",
      originalLayout: null,
      currentLayout: current,
      itemId: "a",
      target: null,
      config: createConfig({ collisionMode: "none", allowOverlap: true }),
      activeCandidateId: null,
    });
    const fluid = resolveGridDrag({
      phase: "stop",
      originalLayout: null,
      currentLayout: [{ i: "a", x: 0, y: 3, w: 1, h: 1 }],
      itemId: "a",
      target: null,
      config: createConfig({ collisionMode: "fluid" }),
      activeCandidateId: null,
    });

    expect(none.layout).toEqual(current);
    expect(fluid.layout[0].y).toBe(0);
  });

  it("does not install an incomplete ten-neighbor push cascade, then completes it on stop", () => {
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
    const snapshot = structuredClone(chain);
    const session = createDragSession({
      itemId: "moving",
      originalLayout: chain,
      policy: { cols: 2, collisionMode: "push" },
    });
    expect(session.move({ x: 0, y: 0 }).resolution?.status).toBe("applied");
    const config = createConfig({
      cols: 2,
      collisionMode: "push",
      compactType: null,
      adaptiveSwap: true,
      preventCollision: false,
      allowOverlap: false,
      collisionMaxIterations: 50,
      collisionMaxPushItems: 5,
    });

    const frame = resolveGridDrag({
      phase: "frame",
      originalLayout: chain,
      itemId: "moving",
      target: { x: 0, y: 0 },
      config,
      activeCandidateId: null,
      candidate: { kind: "compute" },
      deferSwapReaction: false,
    });

    expect(frame.status).toBe("rejected");
    expect(frame.applied).toBe(false);
    expect(frame.reason).toBe("incomplete");
    expect(frame.changedIds).toEqual([]);
    expectOverlaps(frame.layout).toBe(false);
    expect(chain).toEqual(snapshot);

    const stop = resolveGridDrag({
      phase: "stop",
      originalLayout: chain,
      currentLayout: frame.layout,
      itemId: "moving",
      target: { x: 0, y: 0 },
      config,
      activeCandidateId: null,
    });

    expect(stop.status).toBe("applied");
    expect(stop.layout.map((item) => item.i).sort()).toEqual(
      chain.map((item) => item.i).sort(),
    );
    expectOverlaps(stop.layout).toBe(false);
    for (const item of stop.layout) {
      expect(item.w).toBeGreaterThan(0);
      expect(item.h).toBeGreaterThan(0);
      expect(Number.isFinite(item.x)).toBe(true);
      expect(Number.isFinite(item.y)).toBe(true);
      expect(item.x + item.w).toBeLessThanOrEqual(2);
    }
    expect(getLayoutItem(stop.layout, "moving")).toMatchObject({ x: 0, y: 0 });
    expect(chain).toEqual(snapshot);
  });

  it("keeps the last valid layout when the completed target is impossible", () => {
    const original: Layout = [
      { i: "moving", x: 0, y: 2, w: 1, h: 1 },
      { i: "wall", x: 0, y: 0, w: 2, h: 2, static: true },
    ];
    const lastValid: Layout = [
      { i: "moving", x: 1, y: 2, w: 1, h: 1 },
      { i: "wall", x: 0, y: 0, w: 2, h: 2, static: true },
    ];
    const stop = resolveGridDrag({
      phase: "stop",
      originalLayout: original,
      currentLayout: lastValid,
      itemId: "moving",
      target: { x: 0, y: 0 },
      config: createConfig({ cols: 2, collisionMaxPushItems: 5 }),
      activeCandidateId: null,
    });

    expect(getLayoutItem(stop.layout, "wall")).toMatchObject({ x: 0, y: 0, w: 2, h: 2 });
    expectOverlaps(stop.layout).toBe(false);
    expect(getLayoutItem(stop.layout, "moving")?.y).toBeGreaterThanOrEqual(2);
  });
});

function expectOverlaps(layout: Layout) {
  let overlapping = false;
  for (let i = 0; i < layout.length; i++) {
    for (let j = i + 1; j < layout.length; j++) {
      if (collides(layout[i]!, layout[j]!)) overlapping = true;
    }
  }
  return expect(overlapping);
}

describe("drag session", () => {
  const pair: Layout = [
    { i: "a", x: 0, y: 0, w: 1, h: 1 },
    { i: "b", x: 1, y: 0, w: 1, h: 1 },
  ];
  const itemA = (layout: Layout) => getLayoutItem(layout, "a");

  it("pushes sideways on the last row and leaves unrelated overlap and overflow untouched", () => {
    const originalLayout = [
      ...pair,
      { i: "layer", x: 5, y: 0, w: 2, h: 1 },
      { i: "overflow", x: 6, y: 0, w: 2, h: 1 },
    ];
    const session = createDragSession({
      policy: { cols: 7, maxRows: 1, collisionMode: "push" },
      originalLayout,
      itemId: "a",
    });
    const { preview } = session.move({ x: 1, y: 0 });
    expect(preview[0]?.x).toBe(1);
    expect([0, 2]).toContain(preview[1]?.x);
    expect(preview.slice(2)).toEqual(originalLayout.slice(2));
    expect(session.stop()).toMatchObject({ status: "applied", layout: preview, changedIds: ["a", "b"] });
  });

  it("keeps a wide tile at its target when two neighbours need the same row", () => {
    const session = createDragSession({
      originalLayout: [
        { i: "moving", x: 0, y: 0, w: 2, h: 2 },
        { i: "top", x: 2, y: 0, w: 2, h: 1 },
        { i: "bottom", x: 2, y: 1, w: 2, h: 1 },
      ],
      itemId: "moving",
      policy: { cols: 4, collisionMode: "push" },
    });
    const { preview } = session.move({ x: 2, y: 0 });
    expect(preview.map(({ x, y }) => [x, y])).toEqual([[2, 0], [2, 2], [2, 3]]);
    expect(session.stop().layout).toEqual(preview);
  });

  it("moves a selection with a gap, trades slots and refuses a wall as a unit", () => {
    const originalLayout = Array.from("abcdef", (i, x) => ({ i, x, y: 0, w: 1, h: 1, static: i === "f" }));
    const session = createDragSession({
      policy: { cols: 6, maxRows: 1, collisionMode: "swap" },
      originalLayout,
      itemId: "a",
      itemIds: ["a", "c"],
    });
    const { preview } = session.move({ x: 1, y: 0 });
    expect(preview.map((item) => item.x)).toEqual([1, 0, 3, 2, 4, 5]);
    expect(session.move({ x: 3, y: 0 }).invalid).toBe(true);
    expect(session.stop().layout).toEqual(preview);
    expect(originalLayout.map((item) => item.x)).toEqual([0, 1, 2, 3, 4, 5]);

    const raised = originalLayout.map((item) => ({ ...item, y: 2 }));
    const fluid = createDragSession({
      policy: { cols: 6, collisionMode: "fluid" },
      originalLayout: raised,
      itemId: "a",
      itemIds: ["c"],
    });
    expect(fluid.move({ x: 1, y: 2 }).invalid).toBe(true);
    expect(fluid.stop()).toMatchObject({ status: "rejected", reason: "constraint", layout: raised });
  });

  it("refuses an impossible partial swap during the preview", () => {
    const session = createDragSession({
      policy: { cols: 6, maxRows: 3, collisionMode: "swap" },
      originalLayout: [{ ...pair[0]!, w: 2, h: 2 }, { ...pair[1]!, x: 3, y: 1, w: 3, h: 2 }],
      itemId: "a",
    });
    expect(session.move({ x: 2, y: 0 }).invalid).toBe(true);
    expect(session.stop()).toMatchObject({ status: "rejected", reason: "collision" });
  });

  it("marks an occupied target invalid in blocking mode and clears it on a free cell", () => {
    const session = createDragSession({
      policy: { cols: 4, collisionMode: "blocking" },
      originalLayout: pair,
      itemId: "a",
    });

    const blocked = session.move({ x: 1, y: 0 });
    expect(blocked.invalid).toBe(true);
    expect(itemA(blocked.preview)).toMatchObject({ x: 0, y: 0 });

    const free = session.move({ x: 2, y: 0 });
    expect(free.invalid).toBe(false);
    expect(itemA(free.preview)).toMatchObject({ x: 2, y: 0 });
    expect(itemA(session.stop().layout)).toMatchObject({ x: 2, y: 0 });
  });

  it("marks a target outside the allowed region invalid and drops at the last valid preview", () => {
    const session = createDragSession({
      policy: {
        cols: 4,
        collisionMode: "push",
        constraints: { allowedRegion: { x: 0, y: 0, w: 3, h: 2 } },
      },
      originalLayout: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
      itemId: "a",
    });

    expect(session.move({ x: 1, y: 0 }).invalid).toBe(false);
    const refused = session.move({ x: 3, y: 0 });
    expect(refused.invalid).toBe(true);
    expect(itemA(refused.preview)).toMatchObject({ x: 1, y: 0 });

    const stop = session.stop();
    expect(stop.status).toBe("applied");
    expect(itemA(stop.layout)).toMatchObject({ x: 1, y: 0 });
  });

  it("resolves a throttled move at wakeAt, so the last cell arrives without another move", () => {
    let now = 0;
    const session = createDragSession({
      policy: { cols: 4, collisionMode: "push" },
      originalLayout: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
      itemId: "a",
      clock: () => now,
      throttleMs: 16,
    });

    expect(session.move({ x: 1, y: 0 }).resolution).not.toBeNull();
    now = 8;
    const throttled = session.move({ x: 2, y: 0 });
    expect(throttled.resolution).toBeNull();
    expect(throttled.wakeAt).toBe(16);

    now = 16;
    const woken = session.wake();
    expect(itemA(woken.preview)).toMatchObject({ x: 2, y: 0 });
    expect(woken.wakeAt).toBeNull();
  });
});
