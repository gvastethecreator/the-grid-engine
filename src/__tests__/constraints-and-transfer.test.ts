import { describe, expect, it } from "vitest";
import { applyLayoutConstraints } from "../utils/constraints";
import { resolveEdgeAutoScroll } from "../utils/edge-auto-scroll";
import { applyEdgeAutoScroll, findScrollableAncestor } from "../utils/edge-auto-scroll-dom";
import { createEdgeAutoScrollSession } from "../utils/edge-auto-scroll-session";
import { proposeGridTransfer, proposePaletteInsert } from "../utils/layout-transfer";
import { cloneLayout } from "../utils/collision";

describe("layout constraints", () => {
  it("clamps to columns, maxRows, min size, and rejects region violations", () => {
    const bounded = applyLayoutConstraints({
      item: { i: "a", x: 20, y: 8, w: 4, h: 4, minW: 2, minH: 2 },
      constraints: { cols: 6, maxRows: 3, stepX: 1, stepY: 1 },
      operation: "drag",
    });
    expect(bounded.status).toBe("applied");
    expect(bounded.layout[0]).toMatchObject({ x: 2, w: 4 });
    expect((bounded.layout[0]!.y ?? 0) + (bounded.layout[0]!.h ?? 0)).toBeLessThanOrEqual(3);

    const region = applyLayoutConstraints({
      item: { i: "a", x: 0, y: 0, w: 2, h: 2 },
      constraints: { cols: 6, allowedRegion: { x: 3, y: 3, w: 1, h: 1 } },
      operation: "programmatic",
    });
    expect(region.status).toBe("rejected");
  });

  it("rejects impossible aspect ratio, row, and snap combinations", () => {
    const ratio = applyLayoutConstraints({
      item: { i: "a", x: 0, y: 0, w: 3, h: 1, maxH: 1 },
      constraints: { cols: 6, aspectRatio: 2 },
      operation: "resize",
    });
    expect(ratio.status).toBe("rejected");

    const rows = applyLayoutConstraints({
      item: { i: "a", x: 0, y: 0, w: 1, h: 1, minH: 3 },
      constraints: { cols: 6, maxRows: 2 },
      operation: "resize",
    });
    expect(rows.status).toBe("rejected");

    const stepped = applyLayoutConstraints({
      item: { i: "a", x: 4, y: 0, w: 2, h: 1 },
      constraints: { cols: 5, stepX: 2 },
      operation: "drag",
    });
    if (stepped.status === "applied") {
      expect(stepped.layout[0]!.x % 2).toBe(0);
      expect(stepped.layout[0]!.x + stepped.layout[0]!.w).toBeLessThanOrEqual(5);
    } else {
      expect(stepped.status).toBe("rejected");
    }
  });

  it("snaps fractional intersecting steps to a common multiple", () => {
    const result = applyLayoutConstraints({
      item: { i: "a", x: 0.8, y: 0, w: 1, h: 1 },
      constraints: { cols: 10, stepX: 0.5 },
      itemConstraints: { stepX: 1.5 },
      operation: "drag",
    });
    expect(result.status).toBe("applied");
    expect(result.layout[0]?.x).not.toBe(0.75);
    expect(result.layout[0]?.x).toBe(1.5);
  });

  it("composes scientific-notation steps without accepting an off-step x", () => {
    const result = applyLayoutConstraints({
      item: { i: "a", x: 0.8, y: 0, w: 1, h: 1 },
      constraints: { cols: 6, stepX: 1e-7 },
      itemConstraints: { stepX: 1.5 },
      operation: "drag",
    });
    if (result.status === "applied") {
      expect(result.layout[0]?.x).not.toBe(0.8);
      expect(result.layout[0]?.x).toBe(1.5);
    } else {
      expect(result.status).toBe("rejected");
    }
  });

  it("does not let a broader item numeric rule relax a global bound", () => {
    const result = applyLayoutConstraints({
      item: { i: "a", x: 4, y: 4, w: 1, h: 1 },
      constraints: {
        cols: 10,
        maxRows: 2,
        stepX: 2,
        allowedRegion: { x: 0, y: 0, w: 2, h: 2 },
      },
      itemConstraints: {
        maxRows: 10,
        stepX: 1,
        allowedRegion: { x: 0, y: 0, w: 10, h: 10 },
      },
      operation: "drag",
    });
    expect(result.status).not.toBe("unchanged");
    if (result.status === "applied") {
      const tile = result.layout[0]!;
      expect(tile.x).toBeGreaterThanOrEqual(0);
      expect(tile.x + tile.w).toBeLessThanOrEqual(2);
      expect(tile.y + tile.h).toBeLessThanOrEqual(2);
      expect(tile.x % 2).toBe(0);
    } else {
      expect(result.status).toBe("rejected");
    }
  });

  it("rejects a custom result that leaves the allowed region or step", () => {
    const escaped = applyLayoutConstraints({
      item: { i: "a", x: 0, y: 0, w: 1, h: 1 },
      constraints: {
        cols: 10,
        stepX: 2,
        allowedRegion: { x: 0, y: 0, w: 2, h: 2 },
        custom: (item) => ({ ...item, x: 7 }),
      },
      operation: "drag",
    });
    expect(escaped.status).toBe("rejected");
  });

  it("runs the global custom constraint before the item custom constraint", () => {
    const calls: string[] = [];
    const result = applyLayoutConstraints({
      item: { i: "a", x: 0, y: 0, w: 1, h: 1 },
      constraints: {
        cols: 10,
        custom: () => {
          calls.push("global");
          return null;
        },
      },
      itemConstraints: {
        custom: (item) => {
          calls.push("item");
          return item;
        },
      },
      operation: "drag",
    });
    expect(calls[0]).toBe("global");
    expect(result.status).toBe("rejected");
  });

  it("applies aspect ratio on drop the same way as resize", () => {
    const dropped = proposePaletteInsert({
      layout: [],
      item: { i: "p", x: 0, y: 0, w: 3, h: 1 },
      x: 0,
      y: 0,
      cols: 6,
      aspectRatio: 2,
    });
    if (dropped.status === "applied") {
      const tile = dropped.layout[0]!;
      expect(tile.w / tile.h).toBe(2);
    } else {
      expect(dropped.status).toBe("rejected");
    }
  });

  it("applies a per-tile custom constraint through the public core API", () => {
    const result = applyLayoutConstraints({
      item: { i: "a", x: 0, y: 0, w: 2, h: 2 },
      constraints: { cols: 6 },
      itemConstraints: {
        custom: (item) => ({ ...item, x: 3 }),
      },
      operation: "programmatic",
    });
    expect(result.status).toBe("applied");
    expect(result.layout[0]).toMatchObject({ i: "a", x: 3 });
  });

  it("applies distinct per-tile rules on drop and transfer", () => {
    const ratioDrop = proposePaletteInsert({
      layout: [],
      item: { i: "wide", x: 0, y: 0, w: 4, h: 1 },
      x: 0,
      y: 0,
      cols: 8,
      itemConstraints: { aspectRatio: 2 },
    });
    expect(ratioDrop.status).toBe("applied");
    expect(ratioDrop.layout.find((item) => item.i === "wide")).toMatchObject({ w: 4, h: 2 });

    const stepDrop = proposePaletteInsert({
      layout: ratioDrop.layout,
      item: { i: "stepped", x: 0, y: 0, w: 1, h: 1 },
      x: 1,
      y: 0,
      cols: 8,
      itemConstraints: { stepX: 2 },
    });
    expect(stepDrop.status).toBe("applied");
    const stepped = stepDrop.layout.find((item) => item.i === "stepped")!;
    expect(stepped.x % 2).toBe(0);
    expect(stepDrop.layout.find((item) => item.i === "wide")).toMatchObject({ w: 4, h: 2 });

    const transfer = proposeGridTransfer({
      origin: [{ i: "wide", x: 0, y: 0, w: 4, h: 1 }],
      destination: [],
      itemId: "wide",
      x: 0,
      y: 0,
      destinationCols: 8,
      itemConstraints: { aspectRatio: 2 },
    });
    expect(transfer.status).toBe("applied");
    expect(transfer.destinationLayout.find((item) => item.i === "wide")).toMatchObject({
      w: 4,
      h: 2,
    });
  });

  it("rejects a transfer when snapshot identity no longer matches", () => {
    const origin = [{ i: "moving", x: 0, y: 0, w: 1, h: 1 }];
    const destination = [{ i: "host", x: 0, y: 0, w: 1, h: 1 }];
    const stale = proposeGridTransfer({
      origin,
      destination,
      itemId: "moving",
      x: 1,
      y: 0,
      destinationCols: 4,
      originSnapshotId: "o1",
      currentOriginSnapshotId: "o2",
    });
    expect(stale.status).toBe("rejected");
    expect(stale.originLayout).toHaveLength(1);
  });
});

describe("edge auto-scroll", () => {
  it("finds an overflow ancestor and writes scrollLeft", () => {
    const page = document.createElement("div");
    const scroller = document.createElement("div");
    const child = document.createElement("div");
    page.append(scroller);
    scroller.append(child);
    document.body.append(page);
    scroller.style.overflowY = "auto";
    Object.defineProperty(scroller, "clientHeight", { value: 100, configurable: true });
    Object.defineProperty(scroller, "scrollHeight", { value: 400, configurable: true });
    scroller.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }) as DOMRect;
    expect(findScrollableAncestor(child)).toBe(scroller);
    applyEdgeAutoScroll({ x: 2, y: 50 }, scroller, { edge: 10, maxSpeed: 20 });
    expect(scroller.scrollLeft).toBeLessThan(0);
    page.remove();
  });

  it("scrolls toward the pointer edge and is zero in the center", () => {
    const viewport = { left: 0, top: 0, right: 100, bottom: 100 };
    const edge = resolveEdgeAutoScroll({
      pointer: { x: 2, y: 50 },
      viewport,
      edge: 10,
      maxSpeed: 20,
    });
    expect(edge.dx).toBeLessThan(0);
    expect(edge.dy).toBe(0);

    const center = resolveEdgeAutoScroll({
      pointer: { x: 50, y: 50 },
      viewport,
      edge: 10,
      maxSpeed: 20,
    });
    expect(center).toEqual({ dx: 0, dy: 0 });

    const unbounded = resolveEdgeAutoScroll({
      pointer: { x: 0, y: 1000 },
      viewport: { left: 0, top: 0, right: 100, bottom: 100 },
      edge: 48,
      maxSpeed: 24,
    });
    expect(Math.abs(unbounded.dy)).toBeLessThanOrEqual(24);
  });

  it("scrolls the page scroller using the visible viewport", () => {
    const node = document.documentElement;
    const previous = node.getBoundingClientRect;
    node.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 1024, bottom: 3000, width: 1024, height: 3000 }) as DOMRect;
    const before = node.scrollTop;
    const delta = applyEdgeAutoScroll({ x: 500, y: window.innerHeight - 1 }, node);
    expect(delta.dy).not.toBe(0);
    expect(node.scrollTop - before).not.toBe(0);
    node.scrollTop = before;
    node.getBoundingClientRect = previous;
  });

  it("keeps scrolling on a stationary edge pointer until stop", async () => {
    const scroller = document.createElement("div");
    const child = document.createElement("div");
    scroller.append(child);
    document.body.append(scroller);
    scroller.style.overflowY = "auto";
    Object.defineProperty(scroller, "clientHeight", { value: 100, configurable: true });
    Object.defineProperty(scroller, "scrollHeight", { value: 400, configurable: true });
    scroller.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }) as DOMRect;
    scroller.scrollLeft = 0;
    const session = createEdgeAutoScrollSession({ getOrigin: () => child });
    session.tick({ x: 2, y: 50 });
    const afterFirst = scroller.scrollLeft;
    expect(afterFirst).toBeLessThan(0);
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    expect(scroller.scrollLeft).toBeLessThan(afterFirst);
    session.stop();
    const afterStop = scroller.scrollLeft;
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    expect(scroller.scrollLeft).toBe(afterStop);
    scroller.remove();
  });
});

describe("palette insert and transfer", () => {
  it("inserts a palette tile only when the id is free and constraints hold", () => {
    const layout = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];
    const snapshot = cloneLayout(layout);
    const ok = proposePaletteInsert({
      layout,
      item: { i: "b", x: 0, y: 0, w: 1, h: 1 },
      x: 1,
      y: 0,
      cols: 4,
    });
    expect(ok.status).toBe("applied");
    expect(ok.layout.map((item) => item.i).sort()).toEqual(["a", "b"]);
    expect(layout).toEqual(snapshot);

    const duplicate = proposePaletteInsert({
      layout,
      item: { i: "a", x: 2, y: 0, w: 1, h: 1 },
      x: 2,
      y: 0,
      cols: 4,
    });
    expect(duplicate.status).toBe("rejected");

    const custom = proposePaletteInsert({
      layout,
      item: { i: "c", x: 0, y: 0, w: 1, h: 1 },
      x: 3,
      y: 0,
      cols: 4,
      itemConstraints: { custom: (item) => ({ ...item, x: 2 }) },
    });
    expect(custom.status).toBe("applied");
    expect(custom.layout.find((item) => item.i === "c")).toMatchObject({ x: 2 });
  });

  it("pushes neighbors on a feasible palette insertion", () => {
    const push = proposePaletteInsert({
      layout: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
      item: { i: "p", x: 0, y: 0, w: 1, h: 1 },
      x: 0,
      y: 0,
      cols: 6,
      collisionMode: "push",
    });
    expect(push.status).toBe("applied");
    expect(overlaps(push.layout)).toBe(false);
    expect(push.layout.map((item) => item.i).sort()).toEqual(["a", "p"]);
    expect(push.changedIds.length).toBeGreaterThan(0);

    const blocked = proposePaletteInsert({
      layout: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
      item: { i: "p", x: 0, y: 0, w: 1, h: 1 },
      x: 0,
      y: 0,
      cols: 6,
      collisionMode: "blocking",
    });
    expect(blocked.status).toBe("rejected");
  });

  it("keeps an explicit compactType null insertion at the requested cell", () => {
    const inserted = proposePaletteInsert({
      layout: [],
      item: { i: "p", x: 0, y: 0, w: 1, h: 1 },
      x: 2,
      y: 5,
      cols: 6,
      compactType: null,
      collisionMode: "push",
    });
    expect(inserted.status).toBe("applied");
    expect(inserted.layout.find((item) => item.i === "p")).toMatchObject({ x: 2, y: 5 });
  });

  it("rejects insertion that would leave the allowed region after resolution", () => {
    const inserted = proposePaletteInsert({
      layout: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
      item: { i: "p", x: 0, y: 0, w: 1, h: 1 },
      x: 0,
      y: 0,
      cols: 6,
      collisionMode: "push",
      allowedRegion: { x: 0, y: 0, w: 1, h: 1 },
    });
    expect(inserted.status).toBe("rejected");
    expect(inserted.layout).toEqual([{ i: "a", x: 0, y: 0, w: 1, h: 1 }]);
  });

  it("uses transfer operation context and rejects transfer-only custom", () => {
    const calls: string[] = [];
    const custom = (tile: { i: string; x: number; y: number; w: number; h: number }, operation: string) => {
      calls.push(operation);
      return operation === "transfer" ? null : tile;
    };
    const transfer = proposeGridTransfer({
      origin: [{ i: "p", x: 0, y: 0, w: 1, h: 1 }],
      destination: [],
      itemId: "p",
      x: 2,
      y: 0,
      destinationCols: 6,
      custom,
    });
    expect(transfer.status).toBe("rejected");
    expect(transfer.originLayout.map((item) => item.i)).toEqual(["p"]);
    expect(transfer.destinationLayout).toEqual([]);
    expect(transfer.changedIds).toEqual([]);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((operation) => operation === "transfer")).toBe(true);

    calls.length = 0;
    const dropped = proposePaletteInsert({
      layout: [],
      item: { i: "p", x: 0, y: 0, w: 1, h: 1 },
      x: 2,
      y: 0,
      cols: 6,
      custom,
    });
    expect(dropped.status).toBe("applied");
    expect(dropped.layout.find((item) => item.i === "p")).toMatchObject({ x: 2 });
    expect(calls.every((operation) => operation === "drop")).toBe(true);

    calls.length = 0;
    const accepted = proposeGridTransfer({
      origin: [{ i: "p", x: 0, y: 0, w: 1, h: 1 }],
      destination: [{ i: "neighbor", x: 2, y: 0, w: 1, h: 1 }],
      itemId: "p",
      x: 2,
      y: 0,
      destinationCols: 6,
      custom: (tile, operation) => {
        calls.push(operation);
        return operation === "transfer" ? tile : null;
      },
    });
    expect(accepted.status).toBe("applied");
    expect(accepted.originLayout).toEqual([]);
    expect(accepted.destinationLayout.find((item) => item.i === "p")).toMatchObject({ x: 2, y: 0 });
    expect(calls.length).toBeGreaterThan(1);
    expect(calls.every((operation) => operation === "transfer")).toBe(true);
  });

  it("includes neighbors moved by final constraints in changedIds", () => {
    const custom = (item: { i: string; x: number; y: number; w: number; h: number }) =>
      item.i === "b" ? { ...item, x: 2 } : item;
    const inserted = proposePaletteInsert({
      layout: [{ i: "b", x: 0, y: 0, w: 1, h: 1 }],
      item: { i: "p", x: 0, y: 0, w: 1, h: 1 },
      x: 4,
      y: 0,
      cols: 6,
      collisionMode: "overlap",
      custom,
    });
    expect(inserted.status).toBe("applied");
    expect(inserted.layout.find((item) => item.i === "b")?.x).toBe(2);
    expect(inserted.layout.find((item) => item.i === "p")?.x).toBe(4);
    expect([...inserted.changedIds].sort()).toEqual(["b", "p"]);

    const transferred = proposeGridTransfer({
      origin: [{ i: "p", x: 0, y: 0, w: 1, h: 1 }],
      destination: [{ i: "b", x: 0, y: 0, w: 1, h: 1 }],
      itemId: "p",
      x: 4,
      y: 0,
      destinationCols: 6,
      collisionMode: "overlap",
      custom,
    });
    expect(transferred.status).toBe("applied");
    expect(transferred.destinationLayout.find((item) => item.i === "b")?.x).toBe(2);
    expect([...transferred.changedIds].sort()).toEqual(["b", "p"]);
  });

  it("proposes origin and destination together without mutating inputs", () => {
    const origin = [{ i: "moving", x: 0, y: 0, w: 1, h: 1 }];
    const destination = [{ i: "keep", x: 0, y: 0, w: 1, h: 1 }];
    const originSnap = cloneLayout(origin);
    const destSnap = cloneLayout(destination);

    const proposal = proposeGridTransfer({
      origin,
      destination,
      itemId: "moving",
      x: 1,
      y: 0,
      destinationCols: 4,
    });

    expect(proposal.status).toBe("applied");
    expect(proposal.originLayout.find((item) => item.i === "moving")).toBeUndefined();
    expect(proposal.destinationLayout.find((item) => item.i === "moving")).toMatchObject({
      x: 1,
      y: 0,
    });
    expect(origin).toEqual(originSnap);
    expect(destination).toEqual(destSnap);
  });

  it("rejects a transfer that would push a neighbor out of its region", () => {
    const proposal = proposeGridTransfer({
      origin: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
      destination: [{ i: "b", x: 0, y: 0, w: 1, h: 1 }],
      itemId: "a",
      x: 0,
      y: 0,
      destinationCols: 6,
      collisionMode: "push",
      compactType: "vertical",
      itemConstraints: {
        b: { allowedRegion: { x: 0, y: 0, w: 1, h: 1 } },
      },
    });
    const neighbor = proposal.destinationLayout.find((item) => item.i === "b");
    if (proposal.status === "applied") {
      expect(neighbor).toMatchObject({ x: 0, y: 0 });
      expect((neighbor?.y ?? 0) + (neighbor?.h ?? 1)).toBeLessThanOrEqual(1);
    } else {
      expect(proposal.status).toBe("rejected");
      expect(proposal.originLayout.find((item) => item.i === "a")).toMatchObject({ x: 0, y: 0 });
    }
  });

  it("reports every destination neighbor moved by a transfer", () => {
    const proposal = proposeGridTransfer({
      origin: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
      destination: [{ i: "b", x: 1, y: 5, w: 1, h: 1 }],
      itemId: "a",
      x: 0,
      y: 0,
      destinationCols: 6,
      collisionMode: "push",
      compactType: "vertical",
    });
    expect(proposal.status).toBe("applied");
    expect(proposal.changedIds.sort()).toEqual(["a", "b"]);
    expect(proposal.originLayout.find((item) => item.i === "a")).toBeUndefined();
  });
});

function overlaps(layout: { i: string; x: number; y: number; w: number; h: number }[]): boolean {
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
