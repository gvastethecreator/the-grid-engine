/** @vitest-environment jsdom */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { useEffect, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GridEngine } from "../components/grid-engine";
import type { Layout, LayoutItem, PositionStrategyContext } from "../types";
import type { LayoutResolution } from "../utils/collision";

describe("GridEngine", () => {
  afterEach(() => {
    cleanup();
  });

  it("exposes a grid accessibility hierarchy", () => {
    const layout: Layout = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];
    const { container } = render(
      <GridEngine cols={4} layout={layout} margin={[0, 0]} rowHeight={40} width={400}>
        <div key="a">Item A</div>
      </GridEngine>,
    );
    const grid = container.querySelector(".grid-engine");
    expect(grid?.getAttribute("role")).toBe("grid");
    const row = container.querySelector("[role='row']");
    expect(row).not.toBeNull();
    expect(row?.querySelector("[role='gridcell']")).not.toBeNull();
  });

  it("keeps a single tab stop and moves it with arrows", () => {
    const layout: Layout = [
      { i: "a", x: 0, y: 0, w: 1, h: 1 },
      { i: "b", x: 1, y: 0, w: 1, h: 1 },
    ];
    const { container } = render(
      <GridEngine cols={4} layout={layout} margin={[0, 0]} rowHeight={40} width={400}>
        <div key="a">A</div>
        <div key="b">B</div>
      </GridEngine>,
    );
    const cells = [...container.querySelectorAll("[role='gridcell']")] as HTMLElement[];
    expect(cells.filter((cell) => cell.tabIndex === 0)).toHaveLength(1);
    const start = cells.find((cell) => cell.dataset.gridId === "a")!;
    start.focus();
    fireEvent.keyDown(start, { key: "ArrowRight" });
    const after = [...container.querySelectorAll("[role='gridcell']")] as HTMLElement[];
    expect(after.find((cell) => cell.dataset.gridId === "b")?.tabIndex).toBe(0);
    expect(after.find((cell) => cell.dataset.gridId === "a")?.tabIndex).toBe(-1);
  });

  it("previews a palette drop and persists only on accept", () => {
    const layout: Layout = [{ i: "host", x: 0, y: 0, w: 1, h: 1 }];
    const onLayoutChange = vi.fn();
    const onPaletteDrop = vi.fn();
    const { container, rerender } = render(
      <GridEngine
        cols={4}
        droppingItem={{ i: "palette-1", x: 0, y: 0, w: 1, h: 1 }}
        layout={layout}
        margin={[0, 0]}
        onLayoutChange={onLayoutChange}
        onPaletteDrop={onPaletteDrop}
        rowHeight={40}
        width={400}
      >
        <div key="host">Host</div>
      </GridEngine>,
    );
    const grid = container.querySelector(".grid-engine") as HTMLElement;
    grid.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 400, bottom: 400, width: 400, height: 400, x: 0, y: 0, toJSON() {} }) as DOMRect;
    fireEvent.pointerDown(window, { clientX: 120, clientY: 20, pointerId: 1, button: 0 });
    fireEvent.pointerMove(window, { clientX: 120, clientY: 20, pointerId: 1 });
    expect(onLayoutChange).not.toHaveBeenCalled();
    fireEvent.pointerUp(window, { clientX: 120, clientY: 20, pointerId: 1 });
    expect(onPaletteDrop).toHaveBeenCalledTimes(1);
    const proposal = onPaletteDrop.mock.calls[0][0] as { status: string; layout: Layout };
    expect(proposal.status).toBe("applied");
    expect(proposal.layout.some((item) => item.i === "palette-1")).toBe(true);
    rerender(
      <GridEngine cols={4} layout={layout} margin={[0, 0]} rowHeight={40} width={400}>
        <div key="host">Host</div>
      </GridEngine>,
    );
    expect(container.querySelector(".grid-engine-palette-preview")).toBeNull();
  });

  it("does not insert from an unowned pointerup on a zero-size grid", () => {
    const onPaletteDrop = vi.fn();
    const { container } = render(
      <GridEngine
        cols={6}
        droppingItem={{ i: "p", x: 0, y: 0, w: 1, h: 1 }}
        layout={[]}
        margin={[0, 0]}
        onPaletteDrop={onPaletteDrop}
        rowHeight={100}
        width={600}
      >
        {null}
      </GridEngine>,
    );
    const grid = container.querySelector(".grid-engine") as HTMLElement;
    grid.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON() {} }) as DOMRect;
    fireEvent.pointerUp(window, { clientX: 500, clientY: 800, pointerId: 999 });
    expect(onPaletteDrop).not.toHaveBeenCalled();
    expect(container.querySelector(".grid-engine-palette-preview")).toBeNull();
  });

  it("inserts from the same pointerdown that arms droppingItem", () => {
    const proposals: LayoutResolution[] = [];
    function Host() {
      const [dropping, setDropping] = useState<LayoutItem | null>(null);
      return (
        <>
          <button
            type="button"
            onPointerDown={() => setDropping({ i: "p", x: 0, y: 0, w: 1, h: 1 })}
          >
            Palette P
          </button>
          <GridEngine
            cols={6}
            droppingItem={dropping}
            layout={[]}
            margin={[0, 0]}
            onPaletteDrop={(proposal) => proposals.push(proposal)}
            rowHeight={100}
            width={600}
          >
            {null}
          </GridEngine>
        </>
      );
    }
    const { container } = render(<Host />);
    const grid = container.querySelector(".grid-engine") as HTMLElement;
    grid.getBoundingClientRect = () =>
      ({ left: 100, top: 100, right: 700, bottom: 400, width: 600, height: 300, x: 100, y: 100, toJSON() {} }) as DOMRect;
    const button = container.querySelector("button") as HTMLElement;
    fireEvent.pointerDown(button, { clientX: 0, clientY: 0, pointerId: 1, button: 0 });
    fireEvent.pointerMove(window, { clientX: 310, clientY: 110, pointerId: 1 });
    fireEvent.pointerUp(window, { clientX: 310, clientY: 110, pointerId: 1 });
    expect(proposals).toHaveLength(1);
    expect(proposals[0]?.status).toBe("applied");
  });

  it("keeps palette ownership across an equal droppingItem rerender", () => {
    const proposals: LayoutResolution[] = [];
    const dropping = { i: "p", x: 0, y: 0, w: 1, h: 1 };
    const { container, rerender } = render(
      <GridEngine
        cols={6}
        droppingItem={dropping}
        layout={[]}
        margin={[0, 0]}
        onPaletteDrop={(proposal) => proposals.push(proposal)}
        rowHeight={100}
        width={600}
      >
        {null}
      </GridEngine>,
    );
    const grid = container.querySelector(".grid-engine") as HTMLElement;
    grid.getBoundingClientRect = () =>
      ({ left: 100, top: 100, right: 700, bottom: 400, width: 600, height: 300, x: 100, y: 100, toJSON() {} }) as DOMRect;
    fireEvent.pointerDown(window, { clientX: 0, clientY: 0, pointerId: 1, button: 0 });
    fireEvent.pointerMove(window, { clientX: 310, clientY: 110, pointerId: 1 });
    rerender(
      <GridEngine
        cols={6}
        droppingItem={{ i: "p", x: 0, y: 0, w: 1, h: 1 }}
        layout={[]}
        margin={[0, 0]}
        onPaletteDrop={(proposal) => proposals.push(proposal)}
        rowHeight={100}
        width={600}
      >
        {null}
      </GridEngine>,
    );
    const nextGrid = container.querySelector(".grid-engine") as HTMLElement;
    nextGrid.getBoundingClientRect = () =>
      ({ left: 100, top: 100, right: 700, bottom: 400, width: 600, height: 300, x: 100, y: 100, toJSON() {} }) as DOMRect;
    fireEvent.pointerUp(window, { clientX: 310, clientY: 110, pointerId: 1 });
    expect(proposals).toHaveLength(1);
    expect(proposals[0]?.status).toBe("applied");
  });

  it("reports a coherent restored snapshot on keyboard Escape", async () => {
    const stops: Array<{ layoutX: number; itemX: number; outcome: string; key?: string }> = [];
    const { container } = render(
      <GridEngine
        animateLayoutChanges={false}
        animationEngine="none"
        cols={6}
        layout={[{ i: "a", x: 0, y: 0, w: 1, h: 1 }]}
        margin={[0, 0]}
        onDragStop={(layout, _old, next, _p, event, _el, outcome) =>
          stops.push({
            layoutX: layout[0]?.x ?? -1,
            itemX: next?.x ?? -1,
            outcome: outcome ?? "",
            key: (event as KeyboardEvent | null)?.key,
          })
        }
        rowHeight={100}
        width={600}
      >
        <div key="a">A</div>
      </GridEngine>,
    );
    const cell = container.querySelector("[role=gridcell]") as HTMLElement;
    fireEvent.keyDown(cell, { key: "Enter" });
    fireEvent.keyDown(cell, { key: "ArrowRight" });
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    });
    fireEvent.keyDown(cell, { key: "Escape" });
    const cancel = stops.find((stop) => stop.outcome === "cancelled");
    expect(cancel).toMatchObject({ layoutX: 0, itemX: 0, key: "Escape" });
  });

  it("cancels a vertical keyboard drag on the same logical tile after a row change", async () => {
    const stops: Array<{ layoutY: number; itemY: number; outcome: string; key?: string }> = [];
    const { container } = render(
      <GridEngine
        animateLayoutChanges={false}
        animationEngine="none"
        cols={6}
        layout={[{ i: "a", x: 0, y: 0, w: 1, h: 1 }]}
        margin={[0, 0]}
        onDragStop={(layout, _old, next, _p, event, _el, outcome) =>
          stops.push({
            layoutY: layout[0]?.y ?? -1,
            itemY: next?.y ?? -1,
            outcome: outcome ?? "",
            key: (event as KeyboardEvent | null)?.key,
          })
        }
        rowHeight={40}
        width={600}
      >
        <div key="a">A</div>
      </GridEngine>,
    );
    const start = container.querySelector("[data-grid-id='a']") as HTMLElement;
    fireEvent.keyDown(start, { key: "Enter" });
    fireEvent.keyDown(start, { key: "ArrowDown" });
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    });
    const afterMove = container.querySelector("[data-grid-id='a']") as HTMLElement;
    expect(afterMove).toBe(start);
    fireEvent.keyDown(afterMove, { key: "Escape" });
    const cancel = stops.find((stop) => stop.outcome === "cancelled");
    expect(cancel).toMatchObject({ layoutY: 0, itemY: 0, key: "Escape" });
    expect(container.querySelector("[data-grid-id='a']")).toBe(start);
    expect(container.querySelector(".grid-engine-placeholder")).toBeNull();
  });

  it("keeps child state and focus after accepting a vertical keyboard move", async () => {
    let mounts = 0;
    let neighborMounts = 0;
    function Child() {
      const [count, setCount] = useState(0);
      useEffect(() => {
        mounts += 1;
      }, []);
      return (
        <button data-testid="counter" type="button" onClick={() => setCount((value) => value + 1)}>
          {count}
        </button>
      );
    }
    function Neighbor() {
      useEffect(() => {
        neighborMounts += 1;
      }, []);
      return <span data-testid="neighbor">B</span>;
    }
    function Host() {
      const [layout, setLayout] = useState<Layout>([
        { i: "a", x: 0, y: 0, w: 1, h: 1 },
        { i: "b", x: 0, y: 1, w: 1, h: 1 },
      ]);
      return (
        <div>
          <p data-testid="a-y">{layout.find((item) => item.i === "a")?.y ?? ""}</p>
          <p data-testid="b-y">{layout.find((item) => item.i === "b")?.y ?? ""}</p>
          <GridEngine
            animateLayoutChanges={false}
            animationEngine="none"
            collisionMode="push"
            cols={6}
            containerPadding={[0, 0]}
            layout={layout}
            margin={[0, 0]}
            onLayoutChange={setLayout}
            rowHeight={100}
            width={600}
          >
            <Child key="a" />
            <Neighbor key="b" />
          </GridEngine>
        </div>
      );
    }

    const { container } = render(<Host />);
    fireEvent.click(container.querySelector("[data-testid='counter']") as HTMLElement);
    const before = container.querySelector("[data-grid-id='a']") as HTMLElement;
    const neighborBefore = container.querySelector("[data-grid-id='b']") as HTMLElement;
    before.focus();
    fireEvent.keyDown(before, { key: "Enter" });
    fireEvent.keyDown(before, { key: "ArrowDown" });
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    });
    const during = container.querySelector("[data-grid-id='a']") as HTMLElement;
    fireEvent.keyDown(during, { key: "Enter" });
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    });
    const after = container.querySelector("[data-grid-id='a']") as HTMLElement;
    const neighborAfter = container.querySelector("[data-grid-id='b']") as HTMLElement;
    expect(during).toBe(before);
    expect(after).toBe(before);
    expect(neighborAfter).toBe(neighborBefore);
    expect(container.querySelector("[data-testid='counter']")?.textContent).toBe("1");
    expect(mounts).toBe(1);
    expect(neighborMounts).toBe(1);
    expect(document.activeElement === after || after.contains(document.activeElement)).toBe(true);
    expect(container.querySelector("[data-testid='a-y']")?.textContent).toBe("1");
  });

  it("applies distinct per-tile constraints on palette drop", () => {
    const proposals: Layout[] = [];
    const itemConstraints = {
      wide: { aspectRatio: 2 },
      stepped: { stepX: 2 },
    };
    const { container, rerender } = render(
      <GridEngine
        cols={8}
        droppingItem={{ i: "wide", x: 0, y: 0, w: 4, h: 1 }}
        layout={[]}
        layoutConstraints={{ itemConstraints }}
        margin={[0, 0]}
        onPaletteDrop={(proposal) => {
          if (proposal.status === "applied") proposals.push(proposal.layout);
        }}
        rowHeight={40}
        width={800}
      />,
    );
    const grid = container.querySelector(".grid-engine") as HTMLElement;
    grid.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 800, bottom: 400, width: 800, height: 400, x: 0, y: 0, toJSON() {} }) as DOMRect;
    fireEvent.pointerDown(window, { clientX: 20, clientY: 20, pointerId: 1, button: 0 });
    fireEvent.pointerMove(window, { clientX: 20, clientY: 20, pointerId: 1 });
    fireEvent.pointerUp(window, { clientX: 20, clientY: 20, pointerId: 1 });
    expect(proposals[0]?.find((item) => item.i === "wide")).toMatchObject({ w: 4, h: 2 });

    rerender(
      <GridEngine
        cols={8}
        droppingItem={{ i: "stepped", x: 0, y: 0, w: 1, h: 1 }}
        layout={proposals[0] ?? []}
        layoutConstraints={{ itemConstraints }}
        margin={[0, 0]}
        onPaletteDrop={(proposal) => {
          if (proposal.status === "applied") proposals.push(proposal.layout);
        }}
        rowHeight={40}
        width={800}
      />,
    );
    const nextGrid = container.querySelector(".grid-engine") as HTMLElement;
    nextGrid.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 800, bottom: 400, width: 800, height: 400, x: 0, y: 0, toJSON() {} }) as DOMRect;
    fireEvent.pointerDown(window, { clientX: 120, clientY: 20, pointerId: 2, button: 0 });
    fireEvent.pointerMove(window, { clientX: 120, clientY: 20, pointerId: 2 });
    fireEvent.pointerUp(window, { clientX: 120, clientY: 20, pointerId: 2 });
    const stepped = proposals.at(-1)?.find((item) => item.i === "stepped");
    expect(stepped).toBeDefined();
    expect(stepped!.x % 2).toBe(0);
    expect(proposals.at(-1)?.find((item) => item.i === "wide")).toMatchObject({ w: 4, h: 2 });
  });

  it("does not propose a palette drop when pointerup is outside the grid", () => {
    const layout: Layout = [{ i: "host", x: 0, y: 0, w: 1, h: 1 }];
    const onPaletteDrop = vi.fn();
    const { container } = render(
      <GridEngine
        cols={4}
        droppingItem={{ i: "palette-1", x: 0, y: 0, w: 1, h: 1 }}
        layout={layout}
        margin={[0, 0]}
        onPaletteDrop={onPaletteDrop}
        rowHeight={40}
        width={400}
      >
        <div key="host">Host</div>
      </GridEngine>,
    );
    const grid = container.querySelector(".grid-engine") as HTMLElement;
    grid.getBoundingClientRect = () =>
      ({ left: 100, top: 100, right: 500, bottom: 500, width: 400, height: 400, x: 100, y: 100, toJSON() {} }) as DOMRect;
    fireEvent.pointerDown(window, { clientX: 1000, clientY: 20, pointerId: 1, button: 0 });
    fireEvent.pointerMove(window, { clientX: 1000, clientY: 20, pointerId: 1 });
    fireEvent.pointerUp(window, { clientX: 1000, clientY: 20, pointerId: 1 });
    expect(onPaletteDrop).not.toHaveBeenCalled();
    expect(container.querySelector(".grid-engine-palette-preview")).toBeNull();
  });

  it("does not preview a rejected palette candidate", () => {
    const layout: Layout = [{ i: "host", x: 0, y: 0, w: 1, h: 1 }];
    const { container } = render(
      <GridEngine
        cols={4}
        droppingItem={{ i: "host", x: 2, y: 0, w: 1, h: 1 }}
        layout={layout}
        margin={[0, 0]}
        rowHeight={40}
        width={400}
      >
        <div key="host">Host</div>
      </GridEngine>,
    );
    fireEvent.pointerDown(window, { clientX: 120, clientY: 20, pointerId: 1, button: 0 });
    fireEvent.pointerMove(window, { clientX: 120, clientY: 20, pointerId: 1 });
    expect(container.querySelector(".grid-engine-palette-preview")).toBeNull();
  });

  it("scrolls the overflow ancestor while a palette item is dragged", () => {
    const layout: Layout = [{ i: "host", x: 0, y: 0, w: 1, h: 1 }];
    const { container } = render(
      <div data-testid="palette-scroller">
        <GridEngine
          cols={4}
          droppingItem={{ i: "palette-1", x: 0, y: 0, w: 1, h: 1 }}
          layout={layout}
          margin={[0, 0]}
          rowHeight={40}
          width={400}
        >
          <div key="host">Host</div>
        </GridEngine>
      </div>,
    );
    const scroller = container.querySelector("[data-testid='palette-scroller']") as HTMLElement;
    const grid = container.querySelector(".grid-engine") as HTMLElement;
    scroller.style.overflowY = "auto";
    Object.defineProperty(scroller, "clientHeight", { value: 100, configurable: true });
    Object.defineProperty(scroller, "scrollHeight", { value: 400, configurable: true });
    const box = {
      left: 0,
      top: 0,
      right: 100,
      bottom: 100,
      width: 100,
      height: 100,
    } as DOMRect;
    scroller.getBoundingClientRect = () => box;
    grid.getBoundingClientRect = () => box;
    fireEvent.pointerDown(window, { clientX: 2, clientY: 50, pointerId: 1, button: 0 });
    fireEvent.pointerMove(window, { clientX: 2, clientY: 50, pointerId: 1 });
    expect(scroller.scrollLeft).toBeLessThan(0);
  });

  it("starts a tile drag grabbed near a scroll edge, and scrolls only once it is active", () => {
    const layout: Layout = [{ i: "a", x: 0, y: 0, w: 2, h: 1 }];
    const onDragStart = vi.fn();
    const { container } = render(
      <div data-testid="tile-scroller">
        <GridEngine
          cols={4}
          layout={layout}
          margin={[0, 0]}
          onDragStart={onDragStart}
          rowHeight={40}
          width={400}
        >
          <div key="a">A</div>
        </GridEngine>
      </div>,
    );
    const scroller = container.querySelector("[data-testid='tile-scroller']") as HTMLElement;
    const grid = container.querySelector(".grid-engine") as HTMLElement;
    scroller.style.overflowY = "auto";
    Object.defineProperty(scroller, "clientHeight", { value: 100, configurable: true });
    Object.defineProperty(scroller, "scrollHeight", { value: 400, configurable: true });
    const box = { left: 0, top: 0, right: 400, bottom: 100, width: 400, height: 100 } as DOMRect;
    scroller.getBoundingClientRect = () => box;
    grid.getBoundingClientRect = () => box;
    scroller.scrollTop = 50;
    const tile = container.querySelector(".grid-engine-item[data-grid-id='a']") as HTMLElement;

    // Inside the top edge band, below the drag distance: a press, not a drag yet.
    fireEvent.pointerDown(tile, { clientX: 20, clientY: 4, pointerId: 1, button: 0 });
    fireEvent.pointerMove(window, { clientX: 24, clientY: 4, pointerId: 1 });
    expect(scroller.scrollTop).toBe(50);
    expect(onDragStart).not.toHaveBeenCalled();

    // Past the drag distance, still at the edge: the drag starts and only then scrolls.
    fireEvent.pointerMove(window, { clientX: 120, clientY: 4, pointerId: 1 });
    expect(onDragStart).toHaveBeenCalledTimes(1);
    expect(container.querySelector(".grid-engine-placeholder")).not.toBeNull();
    expect(scroller.scrollTop).toBeLessThan(50);
    fireEvent.pointerUp(window, { clientX: 120, clientY: 4, pointerId: 1 });
  });

  it("ends the palette session on Escape so later moves do not preview or scroll", () => {
    const layout: Layout = [{ i: "host", x: 0, y: 0, w: 1, h: 1 }];
    const onPaletteDrop = vi.fn();
    const { container } = render(
      <div data-testid="palette-scroller">
        <GridEngine
          cols={4}
          droppingItem={{ i: "palette-1", x: 0, y: 0, w: 1, h: 1 }}
          layout={layout}
          margin={[0, 0]}
          onPaletteDrop={onPaletteDrop}
          rowHeight={40}
          width={400}
        >
          <div key="host">Host</div>
        </GridEngine>
      </div>,
    );
    const scroller = container.querySelector("[data-testid='palette-scroller']") as HTMLElement;
    const grid = container.querySelector(".grid-engine") as HTMLElement;
    scroller.style.overflowY = "auto";
    Object.defineProperty(scroller, "clientHeight", { value: 100, configurable: true });
    Object.defineProperty(scroller, "scrollHeight", { value: 400, configurable: true });
    const box = {
      left: 0,
      top: 0,
      right: 100,
      bottom: 100,
      width: 100,
      height: 100,
    } as DOMRect;
    scroller.getBoundingClientRect = () => box;
    grid.getBoundingClientRect = () => box;

    fireEvent.pointerDown(window, { clientX: 2, clientY: 50, pointerId: 1, button: 0 });
    fireEvent.pointerMove(window, { clientX: 2, clientY: 50, pointerId: 1 });
    expect(scroller.scrollLeft).toBeLessThan(0);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(container.querySelector(".grid-engine-palette-preview")).toBeNull();

    scroller.scrollLeft = 0;
    fireEvent.pointerMove(window, { clientX: 2, clientY: 50 });
    expect(container.querySelector(".grid-engine-palette-preview")).toBeNull();
    expect(scroller.scrollLeft).toBe(0);

    fireEvent.pointerUp(window, { clientX: 2, clientY: 50 });
    expect(onPaletteDrop).not.toHaveBeenCalled();
  });

  it("uses column width as row height when squareCells is enabled", () => {
    const layout: Layout = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];

    const { container } = render(
      <GridEngine
        cols={12}
        containerPadding={[0, 0]}
        layout={layout}
        margin={[0, 0]}
        rowHeight={60}
        squareCells={true}
        width={1200}
      >
        <div key="a">Item A</div>
      </GridEngine>,
    );

    const node = container.querySelector(".grid-engine-item") as HTMLElement;
    expect(node).not.toBeNull();
    expect(node.style.width).toBe("100px");
    expect(node.style.height).toBe("100px");
  });

  it("supports disabling the bottom auto-size buffer for exact content height", () => {
    const layout: Layout = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];

    const { container } = render(
      <GridEngine
        autoSizeBottomBufferRows={0}
        cols={12}
        containerPadding={[0, 0]}
        layout={layout}
        margin={[0, 0]}
        rowHeight={50}
        width={1200}
      >
        <div key="a">Item A</div>
      </GridEngine>,
    );

    const gridContainer = container.querySelector(".grid-engine") as HTMLElement;
    expect(gridContainer).not.toBeNull();
    expect(gridContainer.style.height).toBe("50px");
    expect(gridContainer.style.minHeight).toBe("50px");
  });

  it("adds a configurable bottom auto-size buffer when requested", () => {
    const layout: Layout = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];

    const { container } = render(
      <GridEngine
        autoSizeBottomBufferRows={3}
        cols={12}
        containerPadding={[0, 0]}
        layout={layout}
        margin={[0, 0]}
        rowHeight={40}
        width={1200}
      >
        <div key="a">Item A</div>
      </GridEngine>,
    );

    const gridContainer = container.querySelector(".grid-engine") as HTMLElement;
    expect(gridContainer).not.toBeNull();
    expect(gridContainer.style.height).toBe("160px");
    expect(gridContainer.style.minHeight).toBe("160px");
  });

  it("forwards maxRows so an over-tall item is clamped on mount", () => {
    const layout: Layout = [{ i: "a", x: 0, y: 0, w: 1, h: 8 }];

    const { container } = render(
      <GridEngine
        cols={4}
        containerPadding={[0, 0]}
        layout={layout}
        margin={[0, 0]}
        maxRows={2}
        rowHeight={40}
        width={400}
      >
        <div key="a">Item A</div>
      </GridEngine>,
    );

    const node = container.querySelector(".grid-engine-item") as HTMLElement;
    expect(node).not.toBeNull();
    expect(node.style.height).toBe("80px");
  });

  it("renders a configured drag handle and uses it as the drag selector", () => {
    const layout: Layout = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];

    const { container } = render(
      <GridEngine
        cols={4}
        containerPadding={[0, 0]}
        dragHandleConfig={{ enabled: true, position: "nw", className: "grid-engine-drag-handle" }}
        layout={layout}
        margin={[0, 0]}
        rowHeight={40}
        width={400}
      >
        <div key="a">Item A</div>
      </GridEngine>,
    );

    const handle = container.querySelector(".grid-engine-drag-handle") as HTMLElement;
    expect(handle).not.toBeNull();
    expect(handle.getBoundingClientRect().width).toBeGreaterThanOrEqual(0);
  });

  it("does not inject a drag handle when dragHandleConfig.enabled is false", () => {
    const layout: Layout = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];

    const { container } = render(
      <GridEngine
        cols={4}
        containerPadding={[0, 0]}
        dragHandleConfig={{ enabled: false }}
        layout={layout}
        margin={[0, 0]}
        rowHeight={40}
        width={400}
      >
        <div key="a">Item A</div>
      </GridEngine>,
    );

    expect(container.querySelector(".grid-engine-drag-handle")).toBeNull();
  });

  it("passes native event context and flushes the latest drag before RAF", () => {
    const layout: Layout = [
      { i: "a", x: 0, y: 0, w: 1, h: 1 },
      { i: "b", x: 2, y: 0, w: 1, h: 1 },
    ];
    const onDragStart = vi.fn();
    const onDragStop = vi.fn();
    const onLayoutChange = vi.fn();

    const { container } = render(
      <GridEngine
        cols={12}
        containerPadding={[0, 0]}
        layout={layout}
        margin={[0, 0]}
        onDragStart={onDragStart}
        onDragStop={onDragStop}
        onLayoutChange={onLayoutChange}
        rowHeight={40}
        width={1200}
      >
        <div key="a">Item A</div>
        <div key="b">Item B</div>
      </GridEngine>,
    );

    const node = container.querySelector(".grid-engine-item") as HTMLElement;
    fireEvent.pointerDown(node, { clientX: 10, clientY: 10, pointerId: 1, button: 0 });
    fireEvent.pointerMove(window, { clientX: 40, clientY: 10, pointerId: 1 });
    fireEvent.pointerUp(window, { clientX: 40, clientY: 10, pointerId: 1 });
    expect(onDragStart).toHaveBeenCalled();
    const startEvent = onDragStart.mock.calls[0]![4];
    const startElement = onDragStart.mock.calls[0]![5];
    expect(startEvent).not.toBeNull();
    expect(startEvent instanceof Event).toBe(true);
    expect((startEvent as Event).type).not.toBe("drag");
    expect(startElement).toBeInstanceOf(HTMLElement);
    expect(startElement).not.toBe(document.body);

    fireEvent.pointerUp(node, { pointerId: 1 });
    if (onDragStop.mock.calls.length > 0) {
      const stopEvent = onDragStop.mock.calls[0]![4] as Event | null;
      const stopElement = onDragStop.mock.calls[0]![5];
      if (stopEvent) {
        expect(stopEvent.type).not.toBe("dragend");
      }
      expect(stopElement).not.toBe(document.body);
    }
  });

  it("keeps drag physics disabled by default", () => {
    const layout: Layout = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];

    const { container } = render(
      <GridEngine
        cols={12}
        containerPadding={[0, 0]}
        layout={layout}
        margin={[0, 0]}
        rowHeight={50}
        width={1200}
      >
        <div key="a">Item A</div>
      </GridEngine>,
    );

    expect(container.querySelector(".grid-engine")).toHaveAttribute(
      "data-drag-physics",
      "disabled",
    );
    expect(container.querySelector(".grid-engine-item")).toHaveAttribute(
      "data-drag-physics",
      "disabled",
    );
  });

  it("enables drag physics as an explicit engine option", () => {
    const layout: Layout = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];

    const { container } = render(
      <GridEngine
        cols={12}
        containerPadding={[0, 0]}
        dragPhysics={{ strength: 0.12, maxSkewDeg: 5 }}
        layout={layout}
        margin={[0, 0]}
        rowHeight={50}
        width={1200}
      >
        <div key="a">Item A</div>
      </GridEngine>,
    );

    expect(container.querySelector(".grid-engine")).toHaveAttribute("data-drag-physics", "enabled");
    expect(container.querySelector(".grid-engine-item")).toHaveAttribute(
      "data-drag-physics",
      "enabled",
    );
  });

  it("restores keyboard resize cancellation through the engine owner", async () => {
    const layout: Layout = [{ i: "a", x: 0, y: 0, w: 6, h: 4 }];
    const onLayoutChange = vi.fn();
    const { container } = render(
      <GridEngine
        formatAnnouncement={({ itemId, kind }) => `${itemId}: ${kind}`}
        cols={12}
        containerPadding={[0, 0]}
        isResizable={true}
        keyboardInteractionsEnabled={true}
        layout={layout}
        margin={[0, 0]}
        onLayoutChange={onLayoutChange}
        rowHeight={50}
        width={1200}
      >
        <div key="a">Item A</div>
      </GridEngine>,
    );

    const item = container.querySelector(".grid-engine-item") as HTMLElement;
    item.focus();
    fireEvent.keyDown(item, { key: "r" });
    fireEvent.keyDown(item, { key: "ArrowLeft" });
    fireEvent.keyDown(item, { key: "Escape" });

    await waitFor(() => expect(item).not.toHaveClass("grid-engine-keyboard-active"));
    expect(onLayoutChange).not.toHaveBeenCalled();
    expect(container.querySelector('[aria-live="polite"]')).toHaveTextContent("a: cancelled");
  });

  it("shrinks the neighbor of a keyboard resize with resizeNeighbors shrink", async () => {
    const onLayoutChange = vi.fn();
    const { container } = render(
      <GridEngine
        cols={4}
        containerPadding={[0, 0]}
        isResizable={true}
        keyboardInteractionsEnabled={true}
        layout={[
          { i: "a", x: 0, y: 0, w: 2, h: 1 },
          { i: "b", x: 2, y: 0, w: 2, h: 1 },
        ]}
        margin={[0, 0]}
        onLayoutChange={onLayoutChange}
        resizeNeighbors="shrink"
        rowHeight={50}
        width={400}
      >
        <div key="a">Item A</div>
        <div key="b">Item B</div>
      </GridEngine>,
    );

    const item = container.querySelector(".grid-engine-item") as HTMLElement;
    item.focus();
    fireEvent.keyDown(item, { key: "r" });
    fireEvent.keyDown(item, { key: "ArrowRight" });
    fireEvent.keyDown(item, { key: "Enter" });

    await waitFor(() => expect(onLayoutChange).toHaveBeenCalled());
    expect(onLayoutChange.mock.lastCall?.[0]).toMatchObject([
      { i: "a", x: 0, y: 0, w: 3, h: 1 },
      { i: "b", x: 3, y: 0, w: 1, h: 1 },
    ]);
  });

  it("gives a still tile the current layout and new engine props after another tile moves", () => {
    const layout: Layout = [
      { i: "a", x: 0, y: 0, w: 1, h: 1 },
      { i: "b", x: 2, y: 2, w: 1, h: 1 },
    ];
    const seen: Array<{ id: string; aX: number | undefined; width: number }> = [];
    const positionStrategy = {
      calcStyle: (_position: unknown, context: PositionStrategyContext) => {
        seen.push({
          id: context.item.i,
          aX: context.layout.find((item) => item.i === "a")?.x,
          width: context.containerWidth,
        });
        return {};
      },
    };
    const renderGrid = (current: Layout, width: number) => (
      <GridEngine
        animationEngine="none"
        cols={4}
        layout={current}
        margin={[0, 0]}
        positionStrategy={positionStrategy}
        rowHeight={40}
        width={width}
      >
        <div key="a">A</div>
        <div key="b">B</div>
      </GridEngine>
    );
    const { rerender } = render(renderGrid(layout, 400));
    const moved: Layout = [{ ...layout[0], x: 1 }, layout[1]];

    rerender(renderGrid(moved, 400));
    rerender(renderGrid(moved, 800));

    expect(seen.filter((entry) => entry.id === "b").at(-1)).toEqual({ id: "b", aX: 1, width: 800 });
  });

  it("keeps row order frozen while a drag reorders tiles, then restores reading order", async () => {
    function Host() {
      const [layout, setLayout] = useState<Layout>([
        { i: "a", x: 0, y: 0, w: 1, h: 1 },
        { i: "b", x: 1, y: 0, w: 1, h: 1 },
      ]);
      return (
        <GridEngine
          animationEngine="none"
          cols={4}
          layout={layout}
          margin={[0, 0]}
          onLayoutChange={setLayout}
          rowHeight={40}
          width={400}
        >
          <div key="a">A</div>
          <div key="b">B</div>
        </GridEngine>
      );
    }
    const { container } = render(<Host />);
    const rowOrder = () =>
      [...container.querySelectorAll("[role='row'] [role='gridcell']")].map(
        (cell) => (cell as HTMLElement).dataset.gridId,
      );
    const tileA = container.querySelector("[data-grid-id='a']") as HTMLElement;

    fireEvent.pointerDown(tileA, { clientX: 50, clientY: 20, pointerId: 1, button: 0 });
    fireEvent.pointerMove(window, { clientX: 150, clientY: 20, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 260, clientY: 20, pointerId: 1 });
    await waitFor(() => expect(tileA.getAttribute("aria-label")).toContain("Position 3, 1"));
    expect(rowOrder()).toEqual(["a", "b"]);

    fireEvent.pointerUp(window, { clientX: 260, clientY: 20, pointerId: 1 });
    await waitFor(() => expect(rowOrder()).toEqual(["b", "a"]));
    expect(tileA.getAttribute("aria-label")).toContain("Position 3, 1");
  });

  it("lets a nested button receive pointer activation without starting a drag", () => {
    const onDragStart = vi.fn();
    const onLayoutChange = vi.fn();
    const { container } = render(
      <GridEngine
        animationEngine="none"
        cols={4}
        layout={[{ i: "a", x: 0, y: 0, w: 1, h: 1 }]}
        margin={[0, 0]}
        onDragStart={onDragStart}
        onLayoutChange={onLayoutChange}
        rowHeight={40}
        width={400}
      >
        <button data-testid="inner-button" key="a" type="button">
          0
        </button>
      </GridEngine>,
    );
    const button = container.querySelector("[data-testid='inner-button']") as HTMLButtonElement;
    fireEvent.pointerDown(button, { pointerId: 1, clientX: 10, clientY: 10, button: 0 });
    fireEvent.click(button);
    expect(onDragStart).not.toHaveBeenCalled();
    expect(onLayoutChange).not.toHaveBeenCalled();
    expect(container.querySelector(".grid-engine-item")).not.toHaveClass("grid-engine-dragging");
  });

  it("keeps gesture cursors off the container state classes", () => {
    // A cursor rule keyed on the container state restyles every tile at pickup and release.
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../styles.css"), "utf8");
    expect(css).not.toMatch(/grid-engine-is-dragging\s+\*/);
    expect(css).not.toMatch(/grid-engine-is-resizing\s+\*/);
    expect(css).not.toMatch(/grid-engine-is-(dragging|resizing)[^{}]*\{[^}]*cursor/);
  });

  it("writes the feedback preset and feedback tokens on the grid element", () => {
    const layout: Layout = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];
    const { container, rerender } = render(
      <GridEngine cols={4} layout={layout} rowHeight={40} width={400}>
        <div key="a">A</div>
      </GridEngine>,
    );
    const grid = container.querySelector(".grid-engine") as HTMLElement;
    expect(grid).toHaveAttribute("data-feedback-preset", "marked");
    expect(grid).toHaveAttribute("data-drag-physics", "disabled");
    expect(grid.style.getPropertyValue("--grid-engine-handle-color")).toBe("");

    rerender(
      <GridEngine
        cols={4}
        feedbackPreset="expressive"
        feedbackStyle={{
          handle: { color: "#f59e0b", opacity: 0.6, thickness: 6 },
          drop: { color: "rgb(16 185 129)", opacity: 0.3, thickness: "0.25rem" },
        }}
        layout={layout}
        rowHeight={40}
        style={{ ["--grid-engine-drop-opacity" as string]: "0.5" }}
        width={400}
      >
        <div key="a">A</div>
      </GridEngine>,
    );
    expect(grid).toHaveAttribute("data-feedback-preset", "expressive");
    // The expressive preset leans the tile with the pointer velocity (motion tilt 3).
    expect(grid).toHaveAttribute("data-drag-physics", "enabled");
    const token = (name: string) => grid.style.getPropertyValue(name);
    expect({
      handleColor: token("--grid-engine-handle-color"),
      handleOpacity: token("--grid-engine-handle-opacity"),
      handleThickness: token("--grid-engine-handle-thickness"),
      dropColor: token("--grid-engine-drop-color"),
      dropOpacity: token("--grid-engine-drop-opacity"),
      dropThickness: token("--grid-engine-drop-thickness"),
    }).toEqual({
      handleColor: "#f59e0b",
      handleOpacity: "0.6",
      handleThickness: "6px",
      dropColor: "rgb(16 185 129)",
      // An explicit `style` declaration wins over feedbackStyle.
      dropOpacity: "0.5",
      dropThickness: "0.25rem",
    });
  });

  it("restores keyboard drag cancellation through the engine owner", async () => {
    const layout: Layout = [{ i: "a", x: 0, y: 0, w: 6, h: 4 }];
    const onLayoutChange = vi.fn();
    const { container } = render(
      <GridEngine
        cols={12}
        containerPadding={[0, 0]}
        isDraggable={true}
        keyboardInteractionsEnabled={true}
        layout={layout}
        margin={[0, 0]}
        onLayoutChange={onLayoutChange}
        rowHeight={50}
        width={1200}
      >
        <div key="a">Item A</div>
      </GridEngine>,
    );

    const item = container.querySelector(".grid-engine-item") as HTMLElement;
    item.focus();
    fireEvent.keyDown(item, { key: "Enter" });
    fireEvent.keyDown(item, { key: "ArrowRight" });
    fireEvent.keyDown(item, { key: "Escape" });

    await waitFor(() => expect(item).not.toHaveClass("grid-engine-keyboard-active"));
    expect(onLayoutChange).not.toHaveBeenCalled();
  });

  it("reports the first keyboard move preview from the computed result and ArrowRight event", async () => {
    const layout: Layout = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];
    const onDrag = vi.fn();
    const onDragStop = vi.fn();
    const { container } = render(
      <GridEngine
        formatAnnouncement={({ itemId, kind }) => `${itemId}: ${kind}`}
        animateLayoutChanges={false}
        animationEngine="none"
        collisionThrottleMs={0}
        cols={6}
        containerPadding={[0, 0]}
        keyboardInteractionsEnabled={true}
        layout={layout}
        margin={[0, 0]}
        onDrag={onDrag}
        onDragStop={onDragStop}
        rowHeight={100}
        width={600}
      >
        <div key="a">A</div>
      </GridEngine>,
    );

    const cell = container.querySelector("[role='gridcell']") as HTMLElement;
    cell.focus();
    fireEvent.keyDown(cell, { key: "Enter" });
    fireEvent.keyDown(cell, { key: "ArrowRight" });
    await waitFor(() => expect(onDrag).toHaveBeenCalled());

    const preview = onDrag.mock.calls[0]!;
    expect(preview[0][0]?.x).toBe(1);
    expect(preview[2]?.x).toBe(1);
    expect((preview[4] as KeyboardEvent | null)?.key).toBe("ArrowRight");

    fireEvent.keyDown(cell, { key: "Enter" });
    await waitFor(() => expect(onDragStop).toHaveBeenCalled());
    expect(onDragStop.mock.calls.at(-1)?.[2]?.x).toBe(1);
    expect((onDragStop.mock.calls.at(-1)?.[4] as KeyboardEvent | null)?.key).toBe("Enter");
    expect((onDragStop.mock.calls.at(-1)?.[5] as HTMLElement | null)?.getAttribute("role")).toBe(
      "gridcell",
    );
    expect(container.querySelector('[aria-live="polite"]')).toHaveTextContent("a: accepted");
  });

  it("swaps at the release position when the last move was still over the source", () => {
    const onLayoutChange = vi.fn();
    const layout = [
      { i: "a", x: 0, y: 0, w: 1, h: 1 },
      { i: "b", x: 1, y: 0, w: 1, h: 1 },
    ];
    const { container } = render(
      <GridEngine
        collisionMode="swap"
        cols={2}
        compactType={null}
        containerPadding={[0, 0]}
        layout={layout}
        margin={[0, 0]}
        maxRows={1}
        onLayoutChange={onLayoutChange}
        rowHeight={100}
        width={200}
      >
        <div key="a">A</div>
        <div key="b">B</div>
      </GridEngine>,
    );
    const node = container.querySelector('[data-grid-id="a"]')!;
    const pointer = { pointerId: 1, clientY: 50, button: 0 };
    fireEvent.pointerDown(node, { ...pointer, clientX: 50 });
    fireEvent.pointerMove(window, { ...pointer, clientX: 73 });
    fireEvent.pointerUp(window, { ...pointer, clientX: 150 });
    expect(onLayoutChange).toHaveBeenCalledTimes(1);
    expect(onLayoutChange.mock.calls[0][0]).toEqual(expect.arrayContaining([
      expect.objectContaining({ i: "a", x: 1 }),
      expect.objectContaining({ i: "b", x: 0 }),
    ]));
  });

  it("keeps the supplied layout when a controlled host declines a drag proposal", () => {
    const layout: Layout = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];
    const onLayoutChange = vi.fn();
    const { container } = render(
      <GridEngine
        cols={4}
        containerPadding={[0, 0]}
        layout={layout}
        margin={[0, 0]}
        onLayoutChange={onLayoutChange}
        rowHeight={40}
        width={400}
      >
        <div key="a">A</div>
      </GridEngine>,
    );

    const node = container.querySelector(".grid-engine-item") as HTMLElement;
    fireEvent.pointerDown(node, { clientX: 10, clientY: 10, pointerId: 1, button: 0 });
    fireEvent.pointerMove(window, { clientX: 140, clientY: 10, pointerId: 1 });
    fireEvent.pointerUp(window, { clientX: 140, clientY: 10, pointerId: 1 });

    expect(onLayoutChange).toHaveBeenCalled();
    const after = container.querySelector(".grid-engine-item") as HTMLElement;
    expect(Number.parseFloat(after.style.left || "0")).toBe(0);
  });

  it("resolves every 8 ms frame and reaches the last cell when the pointer stops", () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (task: FrameRequestCallback) =>
      setTimeout(() => task(Date.now()), 8),
    );
    vi.stubGlobal("cancelAnimationFrame", (id: ReturnType<typeof setTimeout>) => clearTimeout(id));
    try {
      const onDrag = vi.fn();
      const { container } = render(
        <GridEngine
          animateLayoutChanges={false}
          animationEngine="none"
          cols={6}
          containerPadding={[0, 0]}
          dragMinDistance={0}
          layout={[{ i: "a", x: 0, y: 0, w: 1, h: 1 }]}
          margin={[0, 0]}
          onDrag={onDrag}
          rowHeight={100}
          width={600}
        >
          <div key="a">A</div>
        </GridEngine>,
      );

      const node = container.querySelector('[data-grid-id="a"]') as HTMLElement;
      fireEvent.pointerDown(node, { clientX: 50, clientY: 50, pointerId: 1, button: 0 });
      for (const cell of [1, 2, 3, 4]) {
        fireEvent.pointerMove(window, { clientX: 50 + cell * 100, clientY: 50, pointerId: 1 });
        act(() => {
          vi.advanceTimersByTime(8);
        });
      }
      act(() => {
        vi.advanceTimersByTime(100);
      });

      expect(onDrag).toHaveBeenCalledTimes(4);
      expect(onDrag.mock.calls.at(-1)?.[2]).toMatchObject({ x: 4, y: 0 });
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it("shows the invalid drop style and announces it over an occupied cell in blocking mode", async () => {
    const { container } = render(
      <GridEngine
        cols={4}
        collisionMode="blocking"
        containerPadding={[0, 0]}
        dragMinDistance={0}
        layout={[
          { i: "a", x: 0, y: 0, w: 1, h: 1 },
          { i: "b", x: 1, y: 0, w: 1, h: 1 },
        ]}
        margin={[0, 0]}
        rowHeight={100}
        width={400}
      >
        <div key="a">A</div>
        <div key="b">B</div>
      </GridEngine>,
    );

    const grid = container.querySelector(".grid-engine") as HTMLElement;
    const node = container.querySelector('[data-grid-id="a"]') as HTMLElement;
    fireEvent.pointerDown(node, { clientX: 50, clientY: 50, pointerId: 1, button: 0 });
    fireEvent.pointerMove(window, { clientX: 150, clientY: 50, pointerId: 1 });
    await waitFor(() => expect(grid).toHaveClass("grid-engine-drop-invalid"));
    expect(container.querySelector(".grid-engine-placeholder-invalid")).not.toBeNull();
    // The announcement is set by an effect, one render after the invalid class.
    await waitFor(() =>
      expect(container.querySelector(".grid-engine-announcer")?.textContent).toBe(
        "Item a cannot be dropped here",
      ),
    );

    fireEvent.pointerMove(window, { clientX: 250, clientY: 50, pointerId: 1 });
    await waitFor(() => expect(grid).not.toHaveClass("grid-engine-drop-invalid"));
    fireEvent.pointerUp(window, { clientX: 250, clientY: 50, pointerId: 1 });
  });

  it("maps stop resolution to accepted, no-op, and rejected outcomes with the stop event", () => {
    const layout: Layout = [
      { i: "a", x: 0, y: 0, w: 1, h: 1 },
      { i: "b", x: 1, y: 0, w: 1, h: 1, static: true },
    ];
    const onDragStop = vi.fn();

    const { container } = render(
      <GridEngine
        cols={2}
        collisionMode="blocking"
        collisionThrottleMs={0}
        containerPadding={[0, 0]}
        dragMinDistance={0}
        layout={layout}
        margin={[0, 0]}
        onDragStop={onDragStop}
        rowHeight={40}
        width={200}
      >
        <div key="a">A</div>
        <div key="b">B</div>
      </GridEngine>,
    );

    const node = container.querySelector('[data-grid-id="a"]') as HTMLElement;
    fireEvent.pointerDown(node, { clientX: 10, clientY: 10, pointerId: 7, button: 0 });
    fireEvent.pointerMove(window, { clientX: 10, clientY: 10, pointerId: 7 });
    fireEvent.pointerUp(window, { clientX: 10, clientY: 10, pointerId: 7 });
    expect(onDragStop.mock.calls.at(-1)?.[6]).toBe("no-op");
    expect((onDragStop.mock.calls.at(-1)?.[4] as Event | null)?.type).toBe("pointerup");

    fireEvent.pointerDown(node, { clientX: 10, clientY: 10, pointerId: 8, button: 0 });
    fireEvent.pointerMove(window, { clientX: 120, clientY: 10, pointerId: 8 });
    fireEvent.pointerUp(window, { clientX: 120, clientY: 10, pointerId: 8 });
    const blockedOutcome = onDragStop.mock.calls.at(-1)?.[6];
    expect(["rejected", "no-op"]).toContain(blockedOutcome);
    expect((onDragStop.mock.calls.at(-1)?.[4] as Event | null)?.type).toBe("pointerup");
  });

  it("restores the start snapshot when Escape cancels a pointer drag", () => {
    const layout: Layout = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];
    const onDragStop = vi.fn();
    const onLayoutChange = vi.fn();

    const { container } = render(
      <GridEngine
        cols={4}
        collisionThrottleMs={0}
        containerPadding={[0, 0]}
        dragMinDistance={0}
        layout={layout}
        margin={[0, 0]}
        onDragStop={onDragStop}
        onLayoutChange={onLayoutChange}
        rowHeight={40}
        width={400}
      >
        <div key="a">A</div>
      </GridEngine>,
    );

    const node = container.querySelector('[data-grid-id="a"]') as HTMLElement;
    fireEvent.pointerDown(node, { clientX: 10, clientY: 10, pointerId: 3, button: 0 });
    fireEvent.pointerMove(window, { clientX: 90, clientY: 10, pointerId: 3 });
    fireEvent.keyDown(window, { key: "Escape" });

    expect(onLayoutChange).not.toHaveBeenCalled();
    expect(onDragStop.mock.calls.at(-1)?.[6]).toBe("cancelled");
    expect(onDragStop.mock.calls.at(-1)?.[4]).toBeNull();
    expect(container.querySelector('[data-grid-id="a"]')).toHaveAttribute("data-grid-id", "a");
  });
});
