/** @vitest-environment jsdom */

import { createElement, useState } from "react";
import { act, fireEvent, render, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GridEngine } from "../components/grid-engine";
import { useExternalDropSession } from "../hooks/use-external-drop-session";
import { useGridTransfer } from "../hooks/use-grid-transfer";
import type { Layout } from "../types";
import type { GridTransferProposal } from "../utils/layout-transfer";

function pointer(type: string, id: number, x: number, y: number) {
  const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, buttons: 1 });
  Object.defineProperty(event, "pointerId", { value: id });
  return event as unknown as PointerEvent;
}

describe("useGridTransfer", () => {
  const origin: Layout = [
    { i: "moving", x: 0, y: 0, w: 1, h: 1 },
    { i: "stay", x: 1, y: 0, w: 1, h: 1 },
  ];
  const destination: Layout = [{ i: "keep", x: 0, y: 0, w: 1, h: 1 }];

  it("applies one atomic pointer transfer and keeps origin until acceptance", () => {
    const proposals: { status: string; origin: string[]; dest: string[] }[] = [];
    const dest = document.createElement("div");
    dest.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 400, width: 400, height: 400, x: 0, y: 0, toJSON() {} }) as DOMRect;
    document.body.append(dest);

    const { result } = renderHook(() =>
      useGridTransfer({
        origin,
        destination,
        destinationCols: 4,
        destinationWidth: 400,
        destinationRowHeight: 40,
        destinationMargin: [0, 0],
        originSnapshotId: "o1",
        destinationSnapshotId: "d1",
        onProposal: (proposal) => {
          proposals.push({
            status: proposal.status,
            origin: proposal.originLayout.map((item) => item.i),
            dest: proposal.destinationLayout.map((item) => item.i),
          });
        },
      }),
    );

    act(() => {
      result.current.destinationRef(dest);
      result.current.begin("moving", 1);
    });
    expect(origin.map((item) => item.i)).toEqual(["moving", "stay"]);

    act(() => {
      window.dispatchEvent(pointer("pointermove", 1, 80, 20));
    });
    expect(result.current.droppingItem?.i).toBe("moving");
    expect(origin.map((item) => item.i)).toEqual(["moving", "stay"]);

    act(() => {
      window.dispatchEvent(pointer("pointerup", 1, 80, 20));
    });

    expect(proposals).toHaveLength(1);
    expect(proposals[0]?.status).toBe("applied");
    expect(proposals[0]?.origin).toEqual(["stay"]);
    expect(proposals[0]?.dest.sort()).toEqual(["keep", "moving"]);
    dest.remove();
  });

  it("rejects outside release and foreign pointerup", () => {
    const proposals: string[] = [];
    const dest = document.createElement("div");
    dest.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100, x: 0, y: 0, toJSON() {} }) as DOMRect;
    document.body.append(dest);

    const { result } = renderHook(() =>
      useGridTransfer({
        origin,
        destination,
        destinationCols: 4,
        destinationWidth: 100,
        destinationRowHeight: 40,
        onProposal: (proposal) => proposals.push(proposal.status),
      }),
    );

    act(() => {
      result.current.destinationRef(dest);
      result.current.begin("moving", 1);
      window.dispatchEvent(pointer("pointermove", 1, 1000, 1000));
      window.dispatchEvent(pointer("pointerup", 2, 50, 50));
      window.dispatchEvent(pointer("pointerup", 1, 1000, 1000));
    });

    expect(result.current.droppingItem).toBeNull();
    expect(proposals.at(-1)).toBe("rejected");
    dest.remove();
  });

  it("starts from a native origin pointerdown and accepts inside the destination", () => {
    const proposals: string[] = [];
    const originNode = document.createElement("div");
    const item = document.createElement("div");
    item.setAttribute("data-grid-id", "moving");
    originNode.append(item);
    const dest = document.createElement("div");
    dest.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 400, width: 400, height: 400, x: 0, y: 0, toJSON() {} }) as DOMRect;
    document.body.append(originNode, dest);

    const { result } = renderHook(() =>
      useGridTransfer({
        origin,
        destination,
        destinationCols: 4,
        destinationWidth: 400,
        destinationRowHeight: 40,
        destinationMargin: [0, 0],
        onProposal: (proposal) => proposals.push(proposal.status),
      }),
    );

    act(() => {
      result.current.originRef(originNode);
      result.current.destinationRef(dest);
      item.dispatchEvent(pointer("pointerdown", 7, 10, 10));
      window.dispatchEvent(pointer("pointermove", 7, 80, 20));
      window.dispatchEvent(pointer("pointerup", 7, 80, 20));
    });

    expect(proposals).toEqual(["applied"]);
    originNode.remove();
    dest.remove();
  });

  it("does not start a transfer from a resize handle", () => {
    const proposals: string[] = [];
    const originNode = document.createElement("div");
    const item = document.createElement("div");
    item.setAttribute("data-grid-id", "moving");
    const handle = document.createElement("div");
    handle.className = "grid-engine-resize-handle grid-engine-resize-handle-se";
    item.append(handle);
    originNode.append(item);
    const dest = document.createElement("div");
    dest.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 400, width: 400, height: 400, x: 0, y: 0, toJSON() {} }) as DOMRect;
    document.body.append(originNode, dest);

    const { result } = renderHook(() =>
      useGridTransfer({
        origin,
        destination,
        destinationCols: 4,
        destinationWidth: 400,
        destinationRowHeight: 40,
        onProposal: (proposal) => proposals.push(proposal.status),
      }),
    );

    act(() => {
      result.current.originRef(originNode);
      result.current.destinationRef(dest);
      handle.dispatchEvent(pointer("pointerdown", 3, 10, 10));
      window.dispatchEvent(pointer("pointermove", 3, 80, 20));
      window.dispatchEvent(pointer("pointerup", 3, 80, 20));
    });

    expect(result.current.activeItemId).toBeNull();
    expect(proposals).toEqual([]);
    originNode.remove();
    dest.remove();
  });

  it("cancels when the origin snapshot changes and ignores equal-value rerenders", () => {
    const proposals: string[] = [];
    const dest = document.createElement("div");
    dest.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 400, width: 400, height: 400, x: 0, y: 0, toJSON() {} }) as DOMRect;
    document.body.append(dest);

    const { result, rerender } = renderHook(
      (props: { origin: Layout; originSnapshotId: string }) =>
        useGridTransfer({
          origin: props.origin,
          destination: [],
          destinationCols: 6,
          destinationWidth: 600,
          destinationRowHeight: 100,
          originSnapshotId: props.originSnapshotId,
          destinationSnapshotId: "d1",
          onProposal: (proposal) => proposals.push(proposal.status),
        }),
      { initialProps: { origin: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }], originSnapshotId: "v1" } },
    );

    act(() => {
      result.current.destinationRef(dest);
      result.current.begin("a", 1);
    });
    rerender({ origin: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }], originSnapshotId: "v1" });
    expect(result.current.activeItemId).toBe("a");

    rerender({ origin: [{ i: "a", x: 0, y: 0, w: 2, h: 1 }], originSnapshotId: "v2" });
    expect(result.current.activeItemId).toBeNull();
    act(() => {
      window.dispatchEvent(pointer("pointerup", 1, 310, 110));
    });
    expect(proposals).toEqual([]);
    dest.remove();
  });

  it("does not accept a drop on a zero-size destination", () => {
    const proposals: { status: string; origin: string[] }[] = [];
    const dest = document.createElement("div");
    dest.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON() {} }) as DOMRect;
    document.body.append(dest);

    const { result } = renderHook(() =>
      useGridTransfer({
        origin: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
        destination: [],
        destinationCols: 6,
        destinationWidth: 600,
        destinationRowHeight: 100,
        onProposal: (proposal) =>
          proposals.push({
            status: proposal.status,
            origin: proposal.originLayout.map((item) => item.i),
          }),
      }),
    );

    act(() => {
      result.current.destinationRef(dest);
      result.current.begin("a", 1);
      window.dispatchEvent(pointer("pointerup", 1, 500, 800));
    });

    expect(proposals.at(-1)?.status).toBe("rejected");
    expect(proposals.at(-1)?.origin).toEqual(["a"]);
    dest.remove();
  });

  it("does not let a second pointer replace the live transfer owner", () => {
    const proposals: GridTransferProposal[] = [];
    const originNode = document.createElement("div");
    originNode.innerHTML = '<div data-grid-id="a">A</div><div data-grid-id="b">B</div>';
    const dest = document.createElement("div");
    dest.getBoundingClientRect = () =>
      ({ left: 100, top: 100, right: 700, bottom: 400, width: 600, height: 300, x: 100, y: 100, toJSON() {} }) as DOMRect;
    document.body.append(originNode, dest);

    const { result } = renderHook(() =>
      useGridTransfer({
        origin: [
          { i: "a", x: 0, y: 0, w: 1, h: 1 },
          { i: "b", x: 1, y: 0, w: 1, h: 1 },
        ],
        destination: [],
        destinationCols: 6,
        destinationWidth: 600,
        destinationRowHeight: 100,
        onProposal: (proposal) => proposals.push(proposal),
      }),
    );

    act(() => {
      result.current.originRef(originNode);
      result.current.destinationRef(dest);
      originNode.children[0]!.dispatchEvent(pointer("pointerdown", 1, 10, 10));
      originNode.children[1]!.dispatchEvent(pointer("pointerdown", 2, 20, 10));
    });
    expect(result.current.activeItemId).toBe("a");
    act(() => {
      window.dispatchEvent(pointer("pointerup", 2, 310, 110));
    });
    expect(proposals.some((proposal) => proposal.changedIds.includes("b"))).toBe(false);
    originNode.remove();
    dest.remove();
  });

  it("cancels when destination geometry changes", () => {
    const proposals: GridTransferProposal[] = [];
    const dest = document.createElement("div");
    dest.getBoundingClientRect = () =>
      ({ left: 100, top: 100, right: 700, bottom: 400, width: 600, height: 300, x: 100, y: 100, toJSON() {} }) as DOMRect;
    document.body.append(dest);

    const { result, rerender } = renderHook(
      (props: { destinationCols: number; destinationRowHeight: number }) =>
        useGridTransfer({
          origin: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
          destination: [],
          destinationCols: props.destinationCols,
          destinationWidth: 600,
          destinationRowHeight: props.destinationRowHeight,
          onProposal: (proposal) => proposals.push(proposal),
        }),
      { initialProps: { destinationCols: 6, destinationRowHeight: 100 } },
    );

    act(() => {
      result.current.destinationRef(dest);
      result.current.begin("a", 1);
    });
    rerender({ destinationCols: 3, destinationRowHeight: 50 });
    expect(result.current.activeItemId).toBeNull();
    act(() => {
      window.dispatchEvent(pointer("pointerup", 1, 310, 110));
    });
    expect(proposals.filter((proposal) => proposal.status === "applied")).toEqual([]);
    dest.remove();
  });

  it("places a transfer using the destination's own scroll offset", () => {
    const proposals: GridTransferProposal[] = [];
    const dest = document.createElement("div");
    dest.getBoundingClientRect = () =>
      ({ left: 100, top: 100, right: 700, bottom: 400, width: 600, height: 300, x: 100, y: 100, toJSON() {} }) as DOMRect;
    dest.scrollTop = 200;
    document.body.append(dest);

    const { result } = renderHook(() =>
      useGridTransfer({
        origin: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
        destination: [],
        destinationCols: 6,
        destinationWidth: 600,
        destinationRowHeight: 100,
        destinationMargin: [0, 0],
        destinationCollisionMode: "overlap",
        onProposal: (proposal) => proposals.push(proposal),
      }),
    );

    act(() => {
      result.current.destinationRef(dest);
      result.current.begin("a", 1);
      window.dispatchEvent(pointer("pointerup", 1, 110, 110));
    });
    expect(proposals[0]?.status).toBe("applied");
    expect(proposals[0]?.destinationLayout.find((item) => item.i === "a")?.y).toBe(2);
    dest.remove();
  });

  it("places a scaled destination using logical scroll, not scaled scroll", () => {
    const proposals: GridTransferProposal[] = [];
    const dest = document.createElement("div");
    dest.getBoundingClientRect = () =>
      ({ left: 100, top: 100, right: 700, bottom: 400, width: 600, height: 300, x: 100, y: 100, toJSON() {} }) as DOMRect;
    dest.scrollTop = 200;
    document.body.append(dest);

    const { result } = renderHook(() =>
      useGridTransfer({
        origin: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
        destination: [],
        destinationCols: 6,
        destinationWidth: 600,
        destinationRowHeight: 100,
        destinationMargin: [0, 0],
        destinationTransformScale: 0.5,
        destinationCollisionMode: "overlap",
        onProposal: (proposal) => proposals.push(proposal),
      }),
    );

    act(() => {
      result.current.destinationRef(dest);
      result.current.begin("a", 1);
      window.dispatchEvent(pointer("pointerup", 1, 110, 110));
    });
    expect(proposals[0]?.status).toBe("applied");
    expect(proposals[0]?.destinationLayout.find((item) => item.i === "a")?.y).toBe(2);
    dest.remove();
  });

  it("cancels when destination padding changes", () => {
    const proposals: GridTransferProposal[] = [];
    const dest = document.createElement("div");
    dest.getBoundingClientRect = () =>
      ({ left: 100, top: 100, right: 700, bottom: 400, width: 600, height: 300, x: 100, y: 100, toJSON() {} }) as DOMRect;
    document.body.append(dest);

    const { result, rerender } = renderHook(
      (props: { padding: [number, number] }) =>
        useGridTransfer({
          origin: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
          destination: [],
          destinationCols: 6,
          destinationWidth: 600,
          destinationRowHeight: 100,
          destinationPadding: props.padding,
          onProposal: (proposal) => proposals.push(proposal),
        }),
      { initialProps: { padding: [0, 0] as [number, number] } },
    );

    act(() => {
      result.current.destinationRef(dest);
      result.current.begin("a", 1);
    });
    rerender({ padding: [100, 0] });
    expect(result.current.activeItemId).toBeNull();
    act(() => {
      window.dispatchEvent(pointer("pointerup", 1, 310, 110));
    });
    expect(proposals.filter((proposal) => proposal.status === "applied")).toEqual([]);
    dest.remove();
  });

  it("does not transfer a two-pixel pointerup without crossing the drag threshold", () => {
    const proposals: GridTransferProposal[] = [];
    const originNode = document.createElement("div");
    originNode.innerHTML = '<div data-grid-id="a">A</div>';
    const dest = document.createElement("div");
    dest.getBoundingClientRect = () =>
      ({ left: 600, top: 0, right: 1000, bottom: 400, width: 400, height: 400, x: 600, y: 0, toJSON() {} }) as DOMRect;
    document.body.append(originNode, dest);

    const { result } = renderHook(() =>
      useGridTransfer({
        origin: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
        destination: [],
        destinationCols: 4,
        destinationWidth: 400,
        destinationRowHeight: 40,
        dragMinDistance: 10,
        onProposal: (proposal) => proposals.push(proposal),
      }),
    );

    act(() => {
      result.current.originRef(originNode);
      result.current.destinationRef(dest);
      originNode.children[0]!.dispatchEvent(pointer("pointerdown", 1, 599, 20));
      window.dispatchEvent(pointer("pointerup", 1, 601, 20));
    });
    expect(proposals.filter((proposal) => proposal.status === "applied")).toEqual([]);
    originNode.remove();
    dest.remove();
  });

  it("with a draggable controlled origin, 2px does not transfer and one over-threshold drag transfers once", () => {
    const proposals: GridTransferProposal[] = [];
    const originLayoutChanges: Layout[] = [];
    const startOrigin: Layout = [
      { i: "moving", x: 0, y: 0, w: 1, h: 1 },
      { i: "stay", x: 1, y: 0, w: 1, h: 1 },
    ];
    const startDestination: Layout = [{ i: "keep", x: 0, y: 0, w: 1, h: 1 }];

    function Host() {
      const [origin, setOrigin] = useState<Layout>(startOrigin);
      const [destination, setDestination] = useState<Layout>(startDestination);
      const transfer = useGridTransfer({
        origin,
        destination,
        destinationCols: 4,
        destinationWidth: 400,
        destinationRowHeight: 40,
        destinationMargin: [0, 0],
        dragMinDistance: 10,
        onProposal: (proposal) => {
          proposals.push(proposal);
          if (proposal.status === "applied") {
            setOrigin(proposal.originLayout);
            setDestination(proposal.destinationLayout);
          }
        },
      });
      return createElement(
        "div",
        null,
        createElement(
          "div",
          { "data-testid": "origin", ref: transfer.originRef },
          createElement(
            GridEngine,
            {
              animationEngine: "none",
              collisionThrottleMs: 0,
              cols: 4,
              isDraggable: true,
              layout: origin,
              margin: [0, 0],
              onLayoutChange: (next: Layout) => {
                originLayoutChanges.push(next);
                setOrigin(next);
              },
              rowHeight: 40,
              width: 400,
            },
            origin.map((item) => createElement("div", { key: item.i }, item.i)),
          ),
        ),
        createElement(
          "div",
          { "data-testid": "dest", ref: transfer.destinationRef },
          createElement(
            GridEngine,
            {
              animationEngine: "none",
              cols: 4,
              layout: destination,
              margin: [0, 0],
              rowHeight: 40,
              transferPreview: transfer.droppingItem,
              width: 400,
            },
            destination.map((item) => createElement("div", { key: item.i }, item.i)),
          ),
        ),
      );
    }

    const view = render(createElement(Host));
    const dest = view.getByTestId("dest");
    dest.getBoundingClientRect = () =>
      ({
        left: 400,
        top: 0,
        right: 800,
        bottom: 400,
        width: 400,
        height: 400,
        x: 400,
        y: 0,
        toJSON() {},
      }) as DOMRect;

    const body = view.container.querySelector("[data-grid-id='moving']") as HTMLElement;
    fireEvent.pointerDown(body, { pointerId: 1, clientX: 10, clientY: 10, button: 0 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 12, clientY: 10 });
    expect(proposals.filter((proposal) => proposal.status === "applied")).toEqual([]);
    expect(originLayoutChanges).toEqual([]);
    expect(view.container.querySelector("[data-testid='origin']")?.textContent).toContain("moving");
    expect(view.container.querySelector("[data-testid='dest']")?.textContent).not.toContain("moving");

    fireEvent.pointerDown(body, { pointerId: 2, clientX: 10, clientY: 10, button: 0 });
    fireEvent.pointerMove(window, { pointerId: 2, clientX: 480, clientY: 20 });
    fireEvent.pointerUp(window, { pointerId: 2, clientX: 480, clientY: 20 });
    expect(proposals.filter((proposal) => proposal.status === "applied")).toHaveLength(1);
    expect(proposals.at(-1)?.status).toBe("applied");
    expect(proposals.at(-1)?.originLayout.map((item) => item.i)).toEqual(["stay"]);
    expect(proposals.at(-1)?.destinationLayout.map((item) => item.i).sort()).toEqual(["keep", "moving"]);
    expect(originLayoutChanges).toEqual([]);
    expect(view.container.querySelector("[data-testid='origin']")?.textContent).not.toContain("moving");
    expect(view.container.querySelector("[data-testid='dest']")?.textContent).toContain("moving");
    view.unmount();
  });

  it("clears transfer yield when returning to the origin before pointerup", () => {
    const proposals: GridTransferProposal[] = [];
    const origin = document.createElement("div");
    const dest = document.createElement("div");
    dest.getBoundingClientRect = () =>
      ({ left: 600, top: 0, right: 1200, bottom: 300, width: 600, height: 300, x: 600, y: 0, toJSON() {} }) as DOMRect;
    document.body.append(origin, dest);
    const { result } = renderHook(() =>
      useGridTransfer({
        origin: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
        destination: [],
        destinationCols: 6,
        destinationWidth: 600,
        destinationRowHeight: 100,
        collisionMode: "overlap",
        onProposal: (proposal) => proposals.push(proposal),
      }),
    );
    act(() => {
      result.current.originRef(origin);
      result.current.destinationRef(dest);
      result.current.begin("a", 1);
    });
    act(() => {
      window.dispatchEvent(pointer("pointermove", 1, 710, 10));
    });
    expect(origin.getAttribute("data-tiled-engine-transfer")).toBe("a");
    act(() => {
      window.dispatchEvent(pointer("pointermove", 1, 110, 10));
    });
    expect(origin.getAttribute("data-tiled-engine-transfer")).toBeNull();
    act(() => {
      window.dispatchEvent(pointer("pointerup", 1, 110, 10));
    });
    expect(origin.getAttribute("data-tiled-engine-transfer")).toBeNull();
    expect(proposals.filter((proposal) => proposal.status === "applied")).toEqual([]);
    origin.remove();
    dest.remove();
  });

  it("cancels when destination item constraints change and keeps an equivalent map", () => {
    const proposals: GridTransferProposal[] = [];
    const options = {
      origin: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }],
      destination: [{ i: "b", x: 0, y: 0, w: 1, h: 1 }],
      destinationCols: 6,
      destinationWidth: 600,
      destinationRowHeight: 100,
      collisionMode: "overlap" as const,
      destinationItemConstraints: {} as Record<string, { stepX?: number }>,
      onProposal: (proposal: GridTransferProposal) => proposals.push(proposal),
    };
    const dest = document.createElement("div");
    dest.getBoundingClientRect = () =>
      ({ left: 100, top: 100, right: 700, bottom: 400, width: 600, height: 300, x: 100, y: 100, toJSON() {} }) as DOMRect;
    document.body.append(dest);
    const { result, rerender } = renderHook(
      (props: typeof options) => useGridTransfer(props),
      { initialProps: options },
    );
    act(() => {
      result.current.destinationRef(dest);
      result.current.begin("a", 1);
    });
    rerender({ ...options, destinationItemConstraints: {} });
    expect(result.current.activeItemId).toBe("a");
    rerender({ ...options, destinationItemConstraints: { a: { stepX: 2 } } });
    expect(result.current.activeItemId).toBeNull();
    act(() => {
      window.dispatchEvent(pointer("pointerup", 1, 310, 110));
    });
    expect(proposals.filter((proposal) => proposal.status === "applied")).toEqual([]);

    proposals.length = 0;
    rerender({ ...options, destinationItemConstraints: { b: { stepX: 2 } } });
    act(() => {
      result.current.destinationRef(dest);
      result.current.begin("a", 2);
    });
    rerender({ ...options, destinationItemConstraints: { b: { stepX: 2 } } });
    expect(result.current.activeItemId).toBe("a");
    rerender({ ...options, destinationItemConstraints: { b: { stepX: 3 } } });
    expect(result.current.activeItemId).toBeNull();
    dest.remove();
  });

  it("commits a local origin move after entering and leaving the destination", () => {
    const transferApplied: GridTransferProposal[] = [];
    function Host() {
      const [origin, setOrigin] = useState<Layout>([{ i: "moving", x: 0, y: 0, w: 1, h: 1 }]);
      const [destination, setDestination] = useState<Layout>([{ i: "keep", x: 0, y: 0, w: 1, h: 1 }]);
      const transfer = useGridTransfer({
        origin,
        destination,
        destinationCols: 4,
        destinationWidth: 400,
        destinationRowHeight: 40,
        destinationMargin: [0, 0],
        dragMinDistance: 10,
        onProposal: (proposal) => {
          transferApplied.push(proposal);
          if (proposal.status === "applied") {
            setOrigin(proposal.originLayout);
            setDestination(proposal.destinationLayout);
          }
        },
      });
      return createElement(
        "div",
        null,
        createElement(
          "div",
          { "data-testid": "origin", ref: transfer.originRef },
          createElement(
            GridEngine,
            {
              animationEngine: "none",
              collisionThrottleMs: 0,
              cols: 4,
              layout: origin,
              margin: [0, 0],
              onLayoutChange: setOrigin,
              rowHeight: 40,
              width: 400,
            },
            origin.map((item) => createElement("div", { key: item.i }, item.i)),
          ),
        ),
        createElement(
          "div",
          { "data-testid": "dest", ref: transfer.destinationRef },
          createElement(
            GridEngine,
            {
              animationEngine: "none",
              cols: 4,
              layout: destination,
              margin: [0, 0],
              onLayoutChange: setDestination,
              rowHeight: 40,
              width: 400,
            },
            destination.map((item) => createElement("div", { key: item.i }, item.i)),
          ),
        ),
        createElement("p", { "data-testid": "origin-ids" }, origin.map((item) => item.i).join(",")),
        createElement("p", { "data-testid": "dest-ids" }, destination.map((item) => item.i).join(",")),
      );
    }
    const view = render(createElement(Host));
    const dest = view.getByTestId("dest");
    dest.getBoundingClientRect = () =>
      ({
        left: 400,
        top: 0,
        right: 800,
        bottom: 400,
        width: 400,
        height: 400,
        x: 400,
        y: 0,
        toJSON() {},
      }) as DOMRect;
    const body = view.container.querySelector("[data-grid-id='moving']") as HTMLElement;
    fireEvent.pointerDown(body, { pointerId: 4, clientX: 10, clientY: 10, button: 0 });
    fireEvent.pointerMove(window, { pointerId: 4, clientX: 480, clientY: 20 });
    fireEvent.pointerMove(window, { pointerId: 4, clientX: 20, clientY: 20 });
    fireEvent.pointerUp(window, { pointerId: 4, clientX: 20, clientY: 20 });
    expect(transferApplied.filter((proposal) => proposal.status === "applied")).toEqual([]);
    expect(view.getByTestId("origin-ids").textContent).toContain("moving");
    expect(view.getByTestId("dest-ids").textContent).not.toContain("moving");
    view.unmount();
  });
});

describe("useExternalDropSession", () => {
  it("reads the rect once per move and previews at most once per frame and per cell", () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (task: FrameRequestCallback) =>
      setTimeout(() => task(Date.now()), 16),
    );
    vi.stubGlobal("cancelAnimationFrame", (id: ReturnType<typeof setTimeout>) => clearTimeout(id));
    const container = document.createElement("div");
    const rect = vi.fn(
      () => ({ left: 0, top: 0, right: 400, bottom: 100, width: 400, height: 100, x: 0, y: 0, toJSON() {} }) as DOMRect,
    );
    container.getBoundingClientRect = rect;
    document.body.append(container);
    const previews: Array<{ x: number; y: number } | null> = [];
    try {
      renderHook(() =>
        useExternalDropSession({
          enabled: true,
          getContainer: () => container,
          claim: () => true,
          toCell: (point) => ({ x: Math.floor(point.x / 100), y: 0 }),
          onPreview: (cell) => previews.push(cell),
          onDrop: () => undefined,
          onCancel: () => undefined,
        }),
      );

      // 12 moves over cells 0..3 inside one frame.
      for (let step = 0; step < 12; step++) {
        window.dispatchEvent(pointer("pointermove", 1, 10 + step * 30, 10));
      }
      expect(rect).toHaveBeenCalledTimes(12);
      expect(previews).toEqual([{ x: 0, y: 0 }]);

      act(() => {
        vi.advanceTimersByTime(16);
      });
      expect(previews).toEqual([{ x: 0, y: 0 }, { x: 3, y: 0 }]);

      // Moves inside the same cell do not preview again.
      act(() => {
        window.dispatchEvent(pointer("pointermove", 1, 350, 10));
        vi.advanceTimersByTime(16);
        window.dispatchEvent(pointer("pointermove", 1, 360, 10));
        vi.advanceTimersByTime(16);
      });
      expect(previews).toHaveLength(2);
    } finally {
      container.remove();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});
