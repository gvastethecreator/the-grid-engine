import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { Profiler } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnimationAdapter } from "../animation";
import { registerAdapter, unregisterAdapter } from "../animation";
import { GridItem } from "../components/grid-item";
import { MOTION_TOKENS } from "../animation/motion-policy";
import { mapEasingToCss } from "../animation/easing-model";
import { MOTION_PRESETS } from "../constants";
import type { GridItemAriaLabelFormatter, Layout } from "../types";

const FakeGSAPAdapter: AnimationAdapter = {
  name: "gsap",
  animate() {
    return {
      stop: () => {},
      finished: Promise.resolve(),
    };
  },
  set() {
    // no-op
  },
  kill() {
    // no-op
  },
  prefersReducedMotion() {
    return false;
  },
};

describe("GridItem regressions", () => {
  afterEach(() => {
    unregisterAdapter("gsap");
    cleanup();
  });

  it("snaps drag to nearby element edge when snapToElements is enabled", () => {
    const onDrag = vi.fn();

    const layout: Layout = [
      { i: "a", x: 0, y: 0, w: 2, h: 2 },
      { i: "b", x: 4, y: 0, w: 2, h: 2 },
    ];

    const { container } = render(
      <GridItem
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        isDraggable={true}
        isDragging={false}
        isResizable={false}
        isResizing={false}
        item={layout[0]}
        getLayout={() => layout}
        margin={[10, 10]}
        onDrag={onDrag}
        rowHeight={60}
        snapConfig={{
          enabled: true,
          snapToGrid: false,
          snapToElements: true,
          threshold: 80,
          showGuides: true,
        }}
        transformScale={1}
        useCSSTransforms={true}
      >
        <div>Item A</div>
      </GridItem>,
    );

    const node = container.querySelector(".grid-engine-item") as HTMLElement;
    expect(node).not.toBeNull();

    fireEvent.pointerDown(node, { button: 2, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 500, clientY: 100 });
    expect(onDrag).not.toHaveBeenCalled();

    fireEvent.pointerDown(node, { clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 500, clientY: 100 });

    expect(onDrag).toHaveBeenCalled();

    const lastCall = onDrag.mock.calls[onDrag.mock.calls.length - 1];
    expect(lastCall?.[0]).toBe("a");
    expect(lastCall?.[1]).toBeGreaterThanOrEqual(3);
    expect(lastCall?.[1]).toBeLessThanOrEqual(6);
  });

  it("keeps controls visible when only one control is enabled", () => {
    const onDelete = vi.fn();

    const { container } = render(
      <GridItem
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        controlsConfig={{
          lock: { enabled: false },
          delete: { enabled: true },
        }}
        isDraggable={false}
        isDragging={false}
        isResizable={false}
        isResizing={false}
        item={{ i: "a", x: 0, y: 0, w: 2, h: 2 }}
        margin={[10, 10]}
        onDelete={onDelete}
        rowHeight={60}
        transformScale={1}
        useCSSTransforms={true}
      >
        <div>Item A</div>
      </GridItem>,
    );

    const deleteBtn = container.querySelector(".grid-engine-control-delete");
    expect(deleteBtn).not.toBeNull();
  });

  it.each([
    { label: "css", animationEngine: "css", animateLayoutChanges: true },
    { label: "css without layout animation", animationEngine: "css", animateLayoutChanges: false },
    { label: "gsap", animationEngine: "gsap", animateLayoutChanges: true },
    { label: "none", animationEngine: "none", animateLayoutChanges: true },
  ] as const)(
    "keeps a keyboard-dragged tile visible with showDraggedItem=false ($label)",
    ({ animationEngine, animateLayoutChanges }) => {
      // Keyboard drag sets only the engine's `isDragging`; no CSS pickup keyframe
      // runs for gsap, none or animateLayoutChanges={false}, so the inline opacity
      // alone decides whether the tile is seen.
      const { container } = render(
        <GridItem
          animateLayoutChanges={animateLayoutChanges}
          animationEngine={animationEngine}
          cols={12}
          containerPadding={[0, 0]}
          containerWidth={1200}
          isDraggable={true}
          isDragging={true}
          isResizable={false}
          isResizing={false}
          item={{ i: "a", x: 0, y: 0, w: 2, h: 2 }}
          margin={[10, 10]}
          rowHeight={60}
          showDraggedItem={false}
          transformScale={1}
          useCSSTransforms={true}
        >
          <div>Item A</div>
        </GridItem>,
      );

      const node = container.querySelector(".grid-engine-item") as HTMLElement;
      expect(node).not.toBeNull();
      expect(node.style.opacity).toBe("1");
    },
  );

  it("shows dragged item when showDraggedItem is true", () => {
    const { container } = render(
      <GridItem
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        isDraggable={true}
        isDragging={true}
        isResizable={false}
        isResizing={false}
        item={{ i: "a", x: 0, y: 0, w: 2, h: 2 }}
        margin={[10, 10]}
        rowHeight={60}
        showDraggedItem={true}
        transformScale={1}
        useCSSTransforms={true}
      >
        <div>Item A</div>
      </GridItem>,
    );

    const node = container.querySelector(".grid-engine-item") as HTMLElement;
    expect(node).not.toBeNull();
    expect(node.style.opacity).toBe("0.55");
  });

  it("uses safe transformScale fallback during drag when transformScale is invalid", () => {
    const onDrag = vi.fn();

    const { container } = render(
      <GridItem
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        isDraggable={true}
        isDragging={false}
        isResizable={false}
        isResizing={false}
        item={{ i: "a", x: 0, y: 0, w: 2, h: 2 }}
        margin={[10, 10]}
        onDrag={onDrag}
        rowHeight={60}
        transformScale={0}
        useCSSTransforms={true}
      >
        <div>Item A</div>
      </GridItem>,
    );

    const node = container.querySelector(".grid-engine-item") as HTMLElement;
    expect(node).not.toBeNull();

    fireEvent.pointerDown(node, { clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 420, clientY: 220 });

    expect(onDrag).toHaveBeenCalled();

    const lastCall = onDrag.mock.calls[onDrag.mock.calls.length - 1];
    expect(Number.isFinite(lastCall?.[1])).toBe(true);
    expect(Number.isFinite(lastCall?.[2])).toBe(true);
  });

  it("caches the grid container rect during drag instead of reading layout on every move", () => {
    const onDrag = vi.fn();

    const { container } = render(
      <div className="grid-engine">
        <GridItem
          cols={12}
          containerPadding={[0, 0]}
          containerWidth={1200}
          isDraggable={true}
          isDragging={false}
          isResizable={false}
          isResizing={false}
          item={{ i: "a", x: 0, y: 0, w: 2, h: 2 }}
          margin={[0, 0]}
          onDrag={onDrag}
          rowHeight={60}
          transformScale={1}
          useCSSTransforms={true}
        >
          <div>Item A</div>
        </GridItem>
      </div>,
    );

    const grid = container.querySelector(".grid-engine") as HTMLElement;
    const node = container.querySelector(".grid-engine-item") as HTMLElement;
    const gridRect = vi.fn(() => ({
      bottom: 600,
      height: 600,
      left: 50,
      right: 1250,
      top: 20,
      width: 1200,
      x: 50,
      y: 20,
      toJSON: () => ({}),
    }));
    const itemRect = vi.fn(() => ({
      bottom: 140,
      height: 120,
      left: 50,
      right: 250,
      top: 20,
      width: 200,
      x: 50,
      y: 20,
      toJSON: () => ({}),
    }));

    grid.getBoundingClientRect = gridRect;
    node.getBoundingClientRect = itemRect;

    fireEvent.pointerDown(node, { clientX: 100, clientY: 80 });
    fireEvent.pointerMove(window, { clientX: 180, clientY: 120 });
    fireEvent.pointerMove(window, { clientX: 260, clientY: 180 });
    fireEvent.pointerMove(window, { clientX: 340, clientY: 220 });

    expect(onDrag).toHaveBeenCalled();
    expect(gridRect).toHaveBeenCalledTimes(1);
  });

  it("allows dragging from an explicit handle even if the handle is a button matched by draggableCancel", () => {
    const onDrag = vi.fn();

    const { container } = render(
      <GridItem
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        draggableCancel="button, a, input, textarea, select, [role=button]"
        draggableHandle=".drag-handle"
        isDraggable={true}
        isDragging={false}
        isResizable={false}
        isResizing={false}
        item={{ i: "a", x: 0, y: 0, w: 2, h: 2 }}
        margin={[10, 10]}
        onDrag={onDrag}
        rowHeight={60}
        transformScale={1}
        useCSSTransforms={true}
      >
        <button className="drag-handle" type="button">
          Drag
        </button>
      </GridItem>,
    );

    const handle = container.querySelector(".drag-handle") as HTMLElement;
    expect(handle).not.toBeNull();

    fireEvent.pointerDown(handle, { clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 280, clientY: 160 });

    expect(onDrag).toHaveBeenCalled();
  });

  it("ignores draggableCancel matches from ancestors outside the grid item", () => {
    const onDrag = vi.fn();

    const { container } = render(
      <div role="button">
        <div className="grid-engine">
          <GridItem
            cols={12}
            containerPadding={[0, 0]}
            containerWidth={1200}
            draggableCancel="button, a, input, textarea, select, [role=button]"
            isDraggable={true}
            isDragging={false}
            isResizable={false}
            isResizing={false}
            item={{ i: "a", x: 0, y: 0, w: 2, h: 2 }}
            margin={[10, 10]}
            onDrag={onDrag}
            rowHeight={60}
            transformScale={1}
            useCSSTransforms={true}
          >
            <div>Item A</div>
          </GridItem>
        </div>
      </div>,
    );

    const node = container.querySelector(".grid-engine-item") as HTMLElement;
    expect(node).not.toBeNull();

    fireEvent.pointerDown(node, { clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 280, clientY: 160 });

    expect(onDrag).toHaveBeenCalled();
  });

  it("can disable keyboard drag and resize affordances for editor-managed previews", () => {
    const onDragStart = vi.fn();
    const onResizeStart = vi.fn();

    const { container } = render(
      <GridItem
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        isDraggable={true}
        isDragging={false}
        isResizable={true}
        isResizing={false}
        item={{ i: "a", x: 0, y: 0, w: 2, h: 2 }}
        keyboardInteractionsEnabled={false}
        margin={[10, 10]}
        onDragStart={onDragStart}
        onResizeStart={onResizeStart}
        rowHeight={60}
        transformScale={1}
        useCSSTransforms={true}
      >
        <div>Item A</div>
      </GridItem>,
    );

    const node = container.querySelector(".grid-engine-item") as HTMLElement;
    expect(node).not.toBeNull();
    expect(node).toHaveAttribute("tabindex", "-1");

    fireEvent.keyDown(node, { key: "Enter" });
    fireEvent.keyDown(node, { key: " " });
    fireEvent.keyDown(node, { key: "r" });

    expect(onDragStart).not.toHaveBeenCalled();
    expect(onResizeStart).not.toHaveBeenCalled();
    expect(node).not.toHaveClass("grid-engine-keyboard-active");
  });

  it("keeps descendant control keys out of the grid item keyboard owner", () => {
    const onDragStart = vi.fn();
    const onResizeStart = vi.fn();

    const { container } = render(
      <GridItem
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        isDraggable={true}
        isDragging={false}
        isResizable={true}
        isResizing={false}
        item={{ i: "a", x: 0, y: 0, w: 2, h: 2 }}
        margin={[10, 10]}
        onDragStart={onDragStart}
        onResizeStart={onResizeStart}
        rowHeight={60}
        transformScale={1}
        useCSSTransforms={true}
      >
        <button type="button">Child control</button>
      </GridItem>,
    );

    const node = container.querySelector(".grid-engine-item") as HTMLElement;
    const child = container.querySelector("button") as HTMLButtonElement;
    expect(node).not.toBeNull();
    expect(child).not.toBeNull();

    fireEvent.keyDown(child, { key: "Enter" });
    fireEvent.keyDown(child, { key: "ArrowRight" });
    fireEvent.keyDown(child, { key: "r" });

    expect(onDragStart).not.toHaveBeenCalled();
    expect(onResizeStart).not.toHaveBeenCalled();

    fireEvent.keyDown(node, { key: "Enter" });
    expect(onDragStart).toHaveBeenCalledTimes(1);
  });

  it("does not cancel passive touchstart events when touch-action owns scroll suppression", () => {
    const { container } = render(
      <GridItem
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        isDraggable={true}
        isDragging={false}
        isResizable={true}
        isResizing={false}
        item={{ i: "touch-passive", x: 0, y: 0, w: 2, h: 2 }}
        margin={[10, 10]}
        resizeHandles={["se"]}
        rowHeight={60}
        transformScale={1}
        useCSSTransforms={true}
      >
        <div>Touch item</div>
      </GridItem>,
    );

    const item = container.querySelector(".grid-engine-item") as HTMLElement;
    const handle = container.querySelector(".grid-engine-resize-handle-se") as HTMLElement;
    const touch = { clientX: 10, clientY: 10, identifier: 1, target: item };

    expect(fireEvent.touchStart(item, { touches: [touch] })).toBe(true);
    expect(
      fireEvent.touchStart(handle, {
        touches: [{ ...touch, target: handle }],
      }),
    ).toBe(true);
  });

  it("uses the caller formatter for idle and active keyboard labels", () => {
    const getItemAriaLabel = vi.fn<GridItemAriaLabelFormatter>(
      (item, mode) => `${item.i}:${mode ?? "idle"}`,
    );

    const { container } = render(
      <GridItem
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        getItemAriaLabel={getItemAriaLabel}
        getResizeHandleAriaLabel={(handle) => `Handle:${handle}`}
        isDraggable={true}
        isDragging={false}
        isResizable={true}
        isResizing={false}
        item={{ i: "localized-item", x: 0, y: 0, w: 2, h: 2 }}
        itemAriaRoleDescription="Movable item"
        margin={[10, 10]}
        resizeHandles={["se"]}
        rowHeight={60}
        transformScale={1}
        useCSSTransforms={true}
      >
        <div>Item</div>
      </GridItem>,
    );

    const node = container.querySelector(".grid-engine-item") as HTMLElement;
    expect(node).toHaveAttribute("aria-label", "localized-item:idle");
    expect(node).toHaveAttribute("aria-roledescription", "Movable item");
    expect(container.querySelector('[aria-label="Handle:se"]')).not.toBeNull();

    fireEvent.keyDown(node, { key: "Enter" });
    expect(node).toHaveAttribute("aria-label", "localized-item:drag");

    fireEvent.keyDown(node, { key: "Escape" });
    fireEvent.keyDown(node, { key: "r" });
    expect(node).toHaveAttribute("aria-label", "localized-item:resize");
    expect(getItemAriaLabel).toHaveBeenCalledWith(
      expect.objectContaining({ i: "localized-item" }),
      "resize",
    );
  });

  it("restores the initial layout when keyboard drag or resize is cancelled", async () => {
    const onDrag = vi.fn();
    const onDragCancel = vi.fn();
    const onDragStop = vi.fn();
    const onResize = vi.fn();
    const onResizeStop = vi.fn();

    const { container, rerender } = render(
      <GridItem
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        isDraggable={true}
        isDragging={false}
        isResizable={true}
        isResizing={false}
        item={{ i: "keyboard-cancel", x: 2, y: 3, w: 4, h: 5 }}
        margin={[10, 10]}
        onDrag={onDrag}
        onDragCancel={onDragCancel}
        onDragStop={onDragStop}
        onResize={onResize}
        onResizeStop={onResizeStop}
        rowHeight={60}
        transformScale={1}
        useCSSTransforms={true}
      >
        <div>Item</div>
      </GridItem>,
    );

    let node = container.querySelector(".grid-engine-item") as HTMLElement;
    fireEvent.keyDown(node, { key: "Enter" });
    fireEvent.keyDown(node, { key: "ArrowRight" });
    rerender(
      <GridItem
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        isDraggable={true}
        isDragging={false}
        isResizable={true}
        isResizing={false}
        item={{ i: "keyboard-cancel", x: 3, y: 3, w: 4, h: 5 }}
        margin={[10, 10]}
        onDrag={onDrag}
        onDragCancel={onDragCancel}
        onDragStop={onDragStop}
        onResize={onResize}
        onResizeStop={onResizeStop}
        rowHeight={60}
        transformScale={1}
        useCSSTransforms={true}
      >
        <div>Item</div>
      </GridItem>,
    );
    node = container.querySelector(".grid-engine-item") as HTMLElement;
    fireEvent.keyDown(node, { key: "Escape" });

    expect(onDragCancel.mock.calls[0]?.[0]).toBe("keyboard-cancel");
    expect(onDragCancel.mock.calls[0]?.[1]).toBeInstanceOf(KeyboardEvent);
    expect(onDragStop).not.toHaveBeenCalled();

    rerender(
      <GridItem
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        isDraggable={true}
        isDragging={false}
        isResizable={true}
        isResizing={false}
        item={{ i: "keyboard-cancel", x: 2, y: 3, w: 4, h: 5 }}
        margin={[10, 10]}
        onDrag={onDrag}
        onDragCancel={onDragCancel}
        onDragStop={onDragStop}
        onResize={onResize}
        onResizeStop={onResizeStop}
        rowHeight={60}
        transformScale={1}
        useCSSTransforms={true}
      >
        <div>Item</div>
      </GridItem>,
    );
    node = container.querySelector(".grid-engine-item") as HTMLElement;
    fireEvent.keyDown(node, { key: "r" });
    fireEvent.keyDown(node, { key: "ArrowRight" });
    rerender(
      <GridItem
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        isDraggable={true}
        isDragging={false}
        isResizable={true}
        isResizing={false}
        item={{ i: "keyboard-cancel", x: 2, y: 3, w: 5, h: 5 }}
        margin={[10, 10]}
        onDrag={onDrag}
        onDragCancel={onDragCancel}
        onDragStop={onDragStop}
        onResize={onResize}
        onResizeStop={onResizeStop}
        rowHeight={60}
        transformScale={1}
        useCSSTransforms={true}
      >
        <div>Item</div>
      </GridItem>,
    );
    node = container.querySelector(".grid-engine-item") as HTMLElement;
    fireEvent.keyDown(node, { key: "Escape" });

    expect(onResize.mock.calls.at(-1)?.slice(0, 5)).toEqual(["keyboard-cancel", 4, 5, 2, 3]);
    expect(onResize.mock.calls.at(-1)?.[5]).toBeInstanceOf(KeyboardEvent);
    expect(onResizeStop).not.toHaveBeenCalled();
  });

  it("applies draggedItemOffset visually without changing drag activation", () => {
    const onDrag = vi.fn();

    const { container } = render(
      <GridItem
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        draggedItemOffset={{ x: 40, y: 24 }}
        isDraggable={true}
        isDragging={false}
        isResizable={false}
        isResizing={false}
        item={{ i: "a", x: 0, y: 0, w: 2, h: 2 }}
        margin={[0, 0]}
        onDrag={onDrag}
        rowHeight={60}
        showDraggedItem={true}
        transformScale={1}
        useCSSTransforms={true}
      >
        <div>Item A</div>
      </GridItem>,
    );

    const node = container.querySelector(".grid-engine-item") as HTMLElement;
    expect(node).not.toBeNull();

    fireEvent.pointerDown(node, { clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 140, clientY: 130 });

    expect(onDrag).toHaveBeenCalled();
    expect(node.style.transform).toContain("translate(80px, 54px)");
  });

  it.each([true, false])("follows the pointer 1:1 without a React render per move (useCSSTransforms %s)", (useCSSTransforms) => {
    let commits = 0;
    const { container } = render(
      <Profiler id="tile" onRender={() => (commits += 1)}>
        <GridItem
          cols={12}
          containerPadding={[0, 0]}
          containerWidth={1200}
          isDraggable={true}
          isDragging={false}
          isResizable={false}
          isResizing={false}
          item={{ i: "a", x: 0, y: 0, w: 2, h: 2 }}
          margin={[0, 0]}
          onDrag={vi.fn()}
          rowHeight={60}
          transformScale={1}
          useCSSTransforms={useCSSTransforms}
        >
          <div>Item A</div>
        </GridItem>
      </Profiler>,
    );
    const node = container.querySelector(".grid-engine-item") as HTMLElement;

    fireEvent.pointerDown(node, { clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 140, clientY: 130 });
    const commitsAfterActivation = commits;
    for (let step = 1; step <= 10; step += 1) {
      fireEvent.pointerMove(window, { clientX: 140 + step * 7, clientY: 130 + step * 3 });
      // Same frame as the move: the tile is drawn under the pointer (offset 100,100 → 0,0).
      const left = 40 + step * 7;
      const top = 30 + step * 3;
      // The default preset lifts the tile (scale) inside the same transform, still without a render.
      const transform = node.style.transform.replace(/ ?scale\([\d.]+\)/, "") || "none";
      expect({ transform, left: node.style.left, top: node.style.top }).toEqual(
        useCSSTransforms
          ? { transform: `translate(${left}px, ${top}px)`, left: "0px", top: "0px" }
          : { transform: "none", left: `${left}px`, top: `${top}px` },
      );
    }

    expect(commits).toBe(commitsAfterActivation);
  });

  it.each(["waapi", "css", "none"] as const)(
    "applies drag physics transform during active %s drag",
    async (animationEngine) => {
      const onDrag = vi.fn();

      const { container } = render(
        <GridItem
          animationEngine={animationEngine}
          cols={12}
          containerPadding={[0, 0]}
          containerWidth={1200}
          dragPhysics={{ strength: 0.2, maxSkewDeg: 8 }}
          isDraggable={true}
          isDragging={false}
          isResizable={false}
          isResizing={false}
          item={{ i: "a", x: 0, y: 0, w: 2, h: 2 }}
          margin={[0, 0]}
          onDrag={onDrag}
          rowHeight={60}
          showDraggedItem={true}
          transformScale={1}
          useCSSTransforms={true}
        >
          <div>Item A</div>
        </GridItem>,
      );

      const node = container.querySelector(".grid-engine-item") as HTMLElement;
      expect(node).not.toBeNull();

      fireEvent.pointerDown(node, { clientX: 100, clientY: 100 });
      fireEvent.pointerMove(window, { clientX: 140, clientY: 130 });
      fireEvent.pointerMove(window, { clientX: 260, clientY: 130 });

      expect(onDrag).toHaveBeenCalled();

      await waitFor(() => {
        expect(node.style.transform).toMatch(/skew[XY]\(/);
      });
    },
  );

  it("applies drag physics transform during active registered gsap drag", async () => {
    registerAdapter(FakeGSAPAdapter);
    const onDrag = vi.fn();

    const { container } = render(
      <GridItem
        animationEngine="gsap"
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        dragPhysics={{ strength: 0.2, maxSkewDeg: 8 }}
        isDraggable={true}
        isDragging={false}
        isResizable={false}
        isResizing={false}
        item={{ i: "a", x: 0, y: 0, w: 2, h: 2 }}
        margin={[0, 0]}
        onDrag={onDrag}
        rowHeight={60}
        showDraggedItem={true}
        transformScale={1}
        useCSSTransforms={true}
      >
        <div>Item A</div>
      </GridItem>,
    );

    const node = container.querySelector(".grid-engine-item") as HTMLElement;
    expect(node).not.toBeNull();
    expect(node.dataset.animationEngine).toBe("gsap");

    fireEvent.pointerDown(node, { clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 140, clientY: 130 });
    fireEvent.pointerMove(window, { clientX: 260, clientY: 130 });

    expect(onDrag).toHaveBeenCalled();

    await waitFor(() => {
      expect(node.style.transform).toMatch(/skew[XY]\(/);
    });
  });

  it("applies positionStrategy.calcStyle to rendered item styles", () => {
    const positionStrategy = {
      calcStyle: (position: { left: number; top: number; width: number; height: number }) => ({
        transform: `translate(${position.left + 123}px, ${position.top}px)`,
      }),
    };

    const { container } = render(
      <GridItem
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        isDraggable={false}
        isDragging={false}
        isResizable={false}
        isResizing={false}
        item={{ i: "a", x: 0, y: 0, w: 2, h: 2 }}
        margin={[10, 10]}
        positionStrategy={positionStrategy as never}
        rowHeight={60}
        transformScale={1}
        useCSSTransforms={true}
      >
        <div>Item A</div>
      </GridItem>,
    );

    const node = container.querySelector(".grid-engine-item") as HTMLElement;
    expect(node).not.toBeNull();
    expect(node.style.transform).toContain("123px");
  });

  it("uses positionStrategy.calcDragPosition and dragMinDistance during drag", () => {
    const onDrag = vi.fn();
    const onDragStart = vi.fn();

    const positionStrategy = {
      calcDragPosition: () => ({ x: 4, y: 2 }),
    };

    const { container } = render(
      <GridItem
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        dragMinDistance={0}
        isDraggable={true}
        isDragging={false}
        isResizable={false}
        isResizing={false}
        item={{ i: "a", x: 0, y: 0, w: 2, h: 2 }}
        margin={[0, 0]}
        onDrag={onDrag}
        onDragStart={onDragStart}
        positionStrategy={positionStrategy as never}
        rowHeight={60}
        transformScale={1}
        useCSSTransforms={true}
      >
        <div>Item A</div>
      </GridItem>,
    );

    const node = container.querySelector(".grid-engine-item") as HTMLElement;
    expect(node).not.toBeNull();

    fireEvent.pointerDown(node, { clientX: 50, clientY: 50 });
    fireEvent.pointerMove(window, { clientX: 250, clientY: 50 });

    expect(onDragStart).toHaveBeenCalled();
    expect(onDrag).toHaveBeenCalled();

    const lastCall = onDrag.mock.calls[onDrag.mock.calls.length - 1];
    expect(lastCall?.[1]).toBe(4);
    expect(lastCall?.[2]).toBe(2);
  });

  it("applies resizeMinDistance before activating resize callbacks", () => {
    const onResizeStart = vi.fn();
    const onResizeStop = vi.fn();

    const { container } = render(
      <GridItem
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        isDraggable={false}
        isDragging={false}
        isResizable={true}
        isResizing={false}
        item={{ i: "a", x: 0, y: 0, w: 2, h: 2 }}
        margin={[10, 10]}
        onResizeStart={onResizeStart}
        onResizeStop={onResizeStop}
        resizeHandles={["se"]}
        resizeMinDistance={20}
        rowHeight={60}
        transformScale={1}
        useCSSTransforms={true}
      >
        <div>Item A</div>
      </GridItem>,
    );

    const handle = container.querySelector(".grid-engine-resize-handle-se") as HTMLElement;
    expect(handle).not.toBeNull();

    fireEvent.pointerDown(handle, { clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 110, clientY: 110 });
    fireEvent.pointerUp(window);

    expect(onResizeStart).not.toHaveBeenCalled();
    expect(onResizeStop).not.toHaveBeenCalled();

    fireEvent.pointerDown(handle, { clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 130, clientY: 100 });
    fireEvent.pointerUp(window);

    expect(onResizeStart).toHaveBeenCalledTimes(1);
    expect(onResizeStop).toHaveBeenCalledTimes(1);
  });
});

describe("GridItem interaction fixes", () => {
  const baseProps = {
    cols: 12,
    containerPadding: [0, 0] as [number, number],
    containerWidth: 1200,
    isDragging: false,
    isResizing: false,
    item: { i: "a", x: 0, y: 0, w: 2, h: 2 },
    margin: [10, 10] as [number, number],
    rowHeight: 60,
    transformScale: 1,
    useCSSTransforms: true,
  };

  afterEach(() => {
    unregisterAdapter("gsap");
    vi.unstubAllGlobals();
    cleanup();
  });

  it("starts a drag from a role=button content root but not from controls nested in it", () => {
    const onDrag = vi.fn();
    const card = (
      <div data-testid="card" role="button" tabIndex={0}>
        Card
        <span data-testid="nested" role="button">
          Open
        </span>
      </div>
    );

    const first = render(
      <GridItem {...baseProps} isDraggable isResizable={false} onDrag={onDrag}>
        {card}
      </GridItem>,
    );
    fireEvent.pointerDown(first.getByTestId("card"), { clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 400, clientY: 160 });
    fireEvent.pointerUp(window);
    expect(onDrag).toHaveBeenCalled();
    first.unmount();

    onDrag.mockClear();
    const second = render(
      <GridItem {...baseProps} isDraggable isResizable={false} onDrag={onDrag}>
        {card}
      </GridItem>,
    );
    fireEvent.pointerDown(second.getByTestId("nested"), { clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 400, clientY: 160 });
    expect(onDrag).not.toHaveBeenCalled();
  });

  it.each([
    ["default handles", { resizeHandles: ["se", "e"] as const }],
    ["handle config", { resizeHandleConfig: [{ id: "se" }, { id: "e" }] }],
  ])("marks only the grabbed resize handle active with %s", (_label, handleProps) => {
    const { container } = render(
      <GridItem {...baseProps} {...handleProps} isDraggable={false} isResizable>
        <div>Item A</div>
      </GridItem>,
    );
    const se = container.querySelector(".grid-engine-resize-handle-se") as HTMLElement;

    const cell = container.querySelector(".grid-engine-item")!;
    fireEvent.keyDown(cell, { key: "Enter" });
    expect(cell).not.toHaveClass("grid-engine-keyboard-active");
    expect(cell.getAttribute("aria-label")).not.toContain("Enter to drag");
    fireEvent.pointerDown(se, { button: 2, clientX: 100, clientY: 100 });
    expect(se).not.toHaveClass("active");
    fireEvent.pointerDown(se, { clientX: 100, clientY: 100 });

    expect(se.classList).toContain("active");
    expect(se.classList).toContain("grid-engine-resize-handle-se");
    expect(container.querySelector(".grid-engine-resize-handle-e")).not.toHaveClass("active");
  });

  it("hands the inline transition back after a drag start stops running animations", () => {
    const { container } = render(
      <GridItem {...baseProps} animationEngine="waapi" isDraggable isResizable={false}>
        <div>Item A</div>
      </GridItem>,
    );
    const node = container.querySelector(".grid-engine-item") as HTMLElement;
    expect(node.style.transition).toBe("");

    fireEvent.pointerDown(node, { clientX: 100, clientY: 100 });

    expect(node.style.transition).toBe("");
  });

  it.each([
    ["subtle", MOTION_PRESETS.subtle, `transform 180ms ${MOTION_TOKENS.easeOut}`],
    ["marked", MOTION_PRESETS.marked, `transform 300ms ${mapEasingToCss("spring")}`],
  ])("glides the %s release through transform with its preset curve", async (_preset, motionSettings, expected) => {
    const { container } = render(
      <GridItem
        {...baseProps}
        animationEngine="waapi"
        isDraggable
        isResizable={false}
        motionSettings={motionSettings}
      >
        <div>Item A</div>
      </GridItem>,
    );
    const node = container.querySelector(".grid-engine-item") as HTMLElement;

    fireEvent.pointerDown(node, { clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 400, clientY: 160 });
    fireEvent.pointerUp(window);

    // A lifted preset keeps one function list, so scale and skew settle with the glide.
    if (motionSettings.liftScale !== 1) {
      expect(node.style.transform).toMatch(/^translate\(.+\) scale\([\d.]+\) skewX\([-\d.]+deg\) skewY\([-\d.]+deg\)$/);
    } else {
      expect(node.style.transform).not.toContain("scale(");
    }
    await waitFor(() => expect(node.style.transition).toContain(expected));
  });

  it("jumps reflow, release, and settle to place under reduced motion", () => {
    vi.stubGlobal(
      "matchMedia",
      (query: string) =>
        ({
          matches: query.includes("reduce"),
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
    const animate = vi.fn(FakeGSAPAdapter.animate);
    const set = vi.fn();
    registerAdapter({ ...FakeGSAPAdapter, animate, set });
    const onDragStop = vi.fn();

    const { container, rerender } = render(
      <GridItem {...baseProps} animationEngine="gsap" isDraggable isResizable={false} onDragStop={onDragStop}>
        <div>Item A</div>
      </GridItem>,
    );
    const node = container.querySelector(".grid-engine-item") as HTMLElement;
    animate.mockClear();
    set.mockClear();

    rerender(
      <GridItem
        {...baseProps}
        animationEngine="gsap"
        isDraggable
        isResizable={false}
        item={{ ...baseProps.item, x: 4 }}
        onDragStop={onDragStop}
      >
        <div>Item A</div>
      </GridItem>,
    );
    expect(set).toHaveBeenCalled();

    fireEvent.pointerDown(node, { clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 400, clientY: 160 });
    fireEvent.pointerUp(window);

    expect(onDragStop).toHaveBeenCalledTimes(1);
    expect(animate).not.toHaveBeenCalled();
    expect(node).not.toHaveClass("grid-engine-settling");
    expect(node.style.transition).toContain("box-shadow 120ms");
    expect(node.style.transition).not.toMatch(/transform|left|top|width|height/);
    expect(node.style.scale).toBe("");
  });

  it("keeps the pointer-dragged tile visible without the CSS pickup keyframe", () => {
    const { container } = render(
      <GridItem {...baseProps} animateLayoutChanges={false} isDraggable isResizable={false}>
        <div>Item A</div>
      </GridItem>,
    );
    const node = container.querySelector(".grid-engine-item") as HTMLElement;

    fireEvent.pointerDown(node, { clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 400, clientY: 160 });

    expect(node).toHaveClass("grid-engine-dragging");
    expect(node.style.opacity).toBe("1");
    fireEvent.pointerUp(window);
  });

  describe("pointer geometry inside a scaled or scrolled grid", () => {
    // 12 cols over 1200 local px, no gaps: one column is 100 px, one row 60 px.
    const rect = (left: number, top: number, width: number, height: number) => () =>
      ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

    const renderInGrid = (props: {
      item: Layout[number];
      transformScale: number;
      onDrag?: ReturnType<typeof vi.fn>;
      onResize?: ReturnType<typeof vi.fn>;
    }) => {
      const { container } = render(
        <div className="grid-engine">
          <GridItem
            cols={12}
            containerPadding={[0, 0]}
            containerWidth={1200}
            isDraggable={Boolean(props.onDrag)}
            isDragging={false}
            isResizable={Boolean(props.onResize)}
            isResizing={false}
            item={props.item}
            margin={[0, 0]}
            onDrag={props.onDrag}
            onResize={props.onResize}
            resizeHandles={["se", "n"]}
            rowHeight={60}
            transformScale={props.transformScale}
            useCSSTransforms={true}
          >
            <div>Item</div>
          </GridItem>
        </div>,
      );
      return {
        grid: container.querySelector(".grid-engine") as HTMLElement,
        node: container.querySelector(".grid-engine-item") as HTMLElement,
      };
    };

    it("keeps the grab offset of a scaled tile, so the tile does not jump under the pointer", () => {
      const onDrag = vi.fn();
      const { grid, node } = renderInGrid({ item: { i: "a", x: 0, y: 0, w: 4, h: 2 }, transformScale: 0.5, onDrag });
      // At scale 0.5 the 400x120 tile measures 200x60 on screen.
      grid.getBoundingClientRect = rect(50, 20, 600, 300);
      node.getBoundingClientRect = rect(50, 20, 200, 60);

      // Grab at local x 300 (three quarters across), then move 200 local px right.
      fireEvent.pointerDown(node, { clientX: 200, clientY: 30 });
      fireEvent.pointerMove(window, { clientX: 300, clientY: 30 });

      expect(onDrag).toHaveBeenLastCalledWith("a", 2, 0, expect.anything());
    });

    it("keeps the same point under a stationary pointer when a swap changes both dimensions", () => {
      const onDrag = vi.fn();
      const tile = (w: number, h: number) => (
        <GridItem
          cols={12} containerPadding={[0, 0]} containerWidth={1200}
          isDraggable isDragging={false} isResizable={false} isResizing={false}
          item={{ i: "a", x: 0, y: 0, w, h }} margin={[0, 0]} onDrag={onDrag}
          rowHeight={60} transformScale={1} useCSSTransforms={false}
        >
          <div>Item</div>
        </GridItem>
      );
      const { container, rerender } = render(tile(2, 2));
      const node = container.querySelector(".grid-engine-item") as HTMLElement;
      node.getBoundingClientRect = rect(0, 0, 200, 120);
      fireEvent.pointerDown(node, { clientX: 50, clientY: 90 });
      fireEvent.pointerMove(window, { clientX: 350, clientY: 210 });
      rerender(tile(4, 4));
      expect(node.style.left).toBe("250px");
      expect(node.style.top).toBe("30px");
      expect(onDrag).toHaveBeenCalledTimes(1);
      fireEvent.pointerMove(window, { clientX: 370, clientY: 230 });
      expect(node.style.left).toBe("270px");
      expect(node.style.top).toBe("50px");
    });

    it("resizes from the measured size in local px at scale 0.5", () => {
      const onResize = vi.fn();
      const { grid, node } = renderInGrid({ item: { i: "a", x: 0, y: 0, w: 2, h: 2 }, transformScale: 0.5, onResize });
      grid.getBoundingClientRect = rect(50, 20, 600, 300);
      node.getBoundingClientRect = rect(50, 20, 100, 60);
      const se = node.querySelector(".grid-engine-resize-handle-se") as HTMLElement;

      // 50 screen px = 100 local px: 200 px wide becomes 300 px, three columns.
      fireEvent.pointerDown(se, { clientX: 150, clientY: 80 });
      fireEvent.pointerMove(window, { clientX: 200, clientY: 80 });

      expect(onResize).toHaveBeenLastCalledWith("a", 3, 2, 0, 0, expect.anything());
    });

    it("resizes from the north edge in content px when the grid is scrolled", () => {
      const onResize = vi.fn();
      const { grid, node } = renderInGrid({ item: { i: "a", x: 0, y: 5, w: 2, h: 2 }, transformScale: 1, onResize });
      // Row 5 starts at local 300; scrolled by 300 it sits at the top of the visible grid.
      grid.scrollTop = 300;
      grid.getBoundingClientRect = rect(50, 20, 1200, 300);
      node.getBoundingClientRect = rect(50, 20, 200, 120);
      const n = node.querySelector(".grid-engine-resize-handle-n") as HTMLElement;

      fireEvent.pointerDown(n, { clientX: 150, clientY: 20 });
      fireEvent.pointerMove(window, { clientX: 150, clientY: -40 });

      expect(onResize).toHaveBeenLastCalledWith("a", 2, 3, 0, 4, expect.anything());
    });
  });
});
