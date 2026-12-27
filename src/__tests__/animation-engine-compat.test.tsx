import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnimationAdapter, AnimationTarget } from "../animation";
import {
  createAnimationRuntime,
  registerAdapter,
  resolveAnimationEngine,
  unregisterAdapter,
} from "../animation";
import { MOTION_TOKENS } from "../animation/motion-policy";
import { GridEngine } from "../components/grid-engine";
import { GridItem } from "../components/grid-item";
import type { GridEngineProps, Layout } from "../types";

function getElement(target: HTMLElement | string): HTMLElement | null {
  if (typeof target === "string") {
    return document.querySelector(target) as HTMLElement | null;
  }
  return target;
}

function applyTarget(element: HTMLElement, props: AnimationTarget): void {
  if (props.x !== undefined || props.y !== undefined) {
    const x = props.x ?? 0;
    const y = props.y ?? 0;
    element.style.transform = `translate(${x}px, ${y}px)`;
  }
  if (props.width !== undefined) element.style.width = `${props.width}px`;
  if (props.height !== undefined) element.style.height = `${props.height}px`;
  if (props.left !== undefined) element.style.left = `${props.left}px`;
  if (props.top !== undefined) element.style.top = `${props.top}px`;
}

const FakeGSAPAdapter: AnimationAdapter = {
  name: "gsap",
  init() {
    // no-op
  },
  animate(target, props) {
    const element = getElement(target);
    if (element) {
      applyTarget(element, props);
    }
    return {
      stop: () => {
        if (element) {
          applyTarget(element, props);
        }
      },
      finished: Promise.resolve(),
    };
  },
  set(target, props) {
    const element = getElement(target);
    if (element) {
      applyTarget(element, props);
    }
  },
  kill() {
    // no-op
  },
  prefersReducedMotion() {
    return false;
  },
};

describe("animation engine compatibility", () => {
  beforeEach(() => {
    unregisterAdapter("gsap");
  });

  afterEach(() => {
    unregisterAdapter("gsap");
    vi.restoreAllMocks();
    cleanup();
  });

  it("keeps per-grid animation runtimes isolated", () => {
    const left = createAnimationRuntime();
    const right = createAnimationRuntime();
    left.register({ ...FakeGSAPAdapter, name: "gsap" });
    expect(left.getAdapter("gsap").name).toBe("gsap");
    expect(right.getAdapter("css").name).toBe("css");
    left.dispose();
    expect(left.getAdapter("gsap").name).not.toBe("gsap");
    right.dispose();
  });

  it("keeps an injected custom adapter after StrictMode mount", () => {
    const runtime = createAnimationRuntime();
    const base = runtime.getAdapter("css");
    const custom = { ...base, name: "css" as const };
    runtime.register(custom);
    expect(runtime.getAdapter("css")).toBe(custom);

    const layout: Layout = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];
    const { unmount } = render(
      <StrictMode>
        <GridEngine
          animationEngine="css"
          animationRuntime={runtime}
          cols={6}
          layout={layout}
          width={600}
        >
          <div key="a">A</div>
        </GridEngine>
      </StrictMode>,
    );

    expect(runtime.getAdapter("css")).toBe(custom);
    unmount();
    expect(runtime.getAdapter("css")).toBe(custom);
    runtime.dispose();
  });

  it("resolves missing gsap to waapi and registered gsap to gsap", () => {
    expect(resolveAnimationEngine("gsap")).toBe("waapi");

    registerAdapter(FakeGSAPAdapter);
    expect(resolveAnimationEngine("gsap")).toBe("gsap");
  });

  it("degrades multiple gsap GridEngine items consistently when gsap is not registered", () => {
    const layout: Layout = [
      { i: "a", x: 0, y: 0, w: 2, h: 2 },
      { i: "b", x: 2, y: 0, w: 2, h: 2 },
    ];

    const { container } = render(
      <GridEngine
        animationEngine="gsap"
        cols={12}
        containerPadding={[0, 0]}
        layout={layout}
        margin={[0, 0]}
        rowHeight={60}
        width={1200}
      >
        <div key="a">A</div>
        <div key="b">B</div>
      </GridEngine>,
    );

    const grid = container.querySelector(".grid-engine") as HTMLElement;
    const items = Array.from(container.querySelectorAll(".grid-engine-item")) as HTMLElement[];

    expect(grid.dataset.animationEngine).toBe("waapi");
    expect(items).toHaveLength(2);
    for (const item of items) {
      expect(item.dataset.animationEngine).toBe("waapi");
      expect(item.className).not.toContain("grid-engine-item-gsap");
    }
  });

  it("degrades GridItem gsap request to waapi when gsap is not registered", () => {
    const { container } = render(
      <GridItem
        animationEngine="gsap"
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        isDraggable={false}
        isDragging={false}
        isResizable={false}
        isResizing={false}
        item={{ i: "a", x: 0, y: 0, w: 2, h: 2 }}
        margin={[10, 10]}
        rowHeight={60}
        transformScale={1}
        useCSSTransforms={true}
      >
        <div>Item A</div>
      </GridItem>,
    );

    const item = container.querySelector(".grid-engine-item") as HTMLElement;
    expect(item.dataset.animationEngine).toBe("waapi");
    expect(item.className).not.toContain("grid-engine-item-gsap");
  });

  it("uses gsap-specific classes when gsap adapter is registered", () => {
    registerAdapter(FakeGSAPAdapter);

    const { container } = render(
      <GridItem
        animationEngine="gsap"
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        isDraggable={false}
        isDragging={false}
        isResizable={false}
        isResizing={false}
        item={{ i: "a", x: 0, y: 0, w: 2, h: 2 }}
        margin={[10, 10]}
        rowHeight={60}
        transformScale={1}
        useCSSTransforms={true}
      >
        <div>Item A</div>
      </GridItem>,
    );

    const item = container.querySelector(".grid-engine-item") as HTMLElement;
    expect(item.dataset.animationEngine).toBe("gsap");
    expect(item.className).toContain("grid-engine-item-gsap");
  });

  it("holds one reduced-motion listener per grid and follows system changes", () => {
    const listeners = new Set<() => void>();
    let reduce = false;
    vi.stubGlobal("matchMedia", (query: string) => ({
      get matches() {
        return reduce && query.includes("reduce");
      },
      media: query,
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
    }));
    try {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2 },
        { i: "b", x: 2, y: 0, w: 2, h: 2 },
        { i: "c", x: 4, y: 0, w: 2, h: 2 },
      ];
      const { container, unmount } = render(
        <GridEngine animationEngine="css" cols={12} layout={layout} rowHeight={60} width={1200}>
          {layout.map((item) => (
            <div key={item.i}>{item.i}</div>
          ))}
        </GridEngine>,
      );
      const items = [...container.querySelectorAll<HTMLElement>(".grid-engine-item")];
      expect(listeners.size).toBe(1);
      expect(items.map((item) => item.style.transition)).toEqual(["", "", ""]);

      reduce = true;
      act(() => listeners.forEach((listener) => listener()));

      // jsdom drops the default `ease` keyword when it serializes the value.
      const feedback = `box-shadow ${MOTION_TOKENS.durationFeedback}ms, opacity ${MOTION_TOKENS.durationFeedback}ms`;
      expect(items.map((item) => item.style.transition)).toEqual([feedback, feedback, feedback]);
      unmount();
      expect(listeners.size).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("forces reduced motion without the system listener and writes scaled tokens on the root", () => {
    const listeners = new Set<() => void>();
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
    }));
    try {
      const layout: Layout = [{ i: "a", x: 0, y: 0, w: 2, h: 2 }];
      const grid = (props: Partial<GridEngineProps>) => (
        <GridEngine animationEngine="css" cols={12} layout={layout} rowHeight={60} width={1200} {...props}>
          <div key="a">a</div>
        </GridEngine>
      );
      // The system asks for reduced motion; "never" runs full motion at ×4.
      const { container, rerender } = render(grid({ reducedMotion: "never", durationScale: 4 }));
      const root = container.querySelector(".grid-engine") as HTMLElement;
      const item = container.querySelector(".grid-engine-item") as HTMLElement;
      const token = (name: string) => root.style.getPropertyValue(`--grid-engine-duration-${name}`);
      expect(listeners.size).toBe(0);
      expect(root.dataset.reducedMotion).toBe("never");
      expect(item.style.transition).toBe("");
      expect([token("lift"), token("settle"), token("resize")]).toEqual(["400ms", "384ms", "320ms"]);

      rerender(grid({ reducedMotion: "always", durationScale: 4 }));
      expect(root.dataset.reducedMotion).toBe("always");
      expect(item.style.transition).toBe("box-shadow 480ms, opacity 480ms");
      expect([token("lift"), token("feedback")]).toEqual(["0ms", "480ms"]);

      // Following the system at token speed leaves the stylesheet in charge.
      rerender(grid({}));
      expect(listeners.size).toBe(1);
      expect(root.dataset.reducedMotion).toBeUndefined();
      expect(token("lift")).toBe("");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("kills the bound adapter when GridItem unmounts", () => {
    const kill = vi.fn();
    registerAdapter({ ...FakeGSAPAdapter, kill });

    const { container, unmount } = render(
      <GridItem
        animationEngine="gsap"
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        isDraggable={false}
        isDragging={false}
        isResizable={false}
        isResizing={false}
        item={{ i: "a", x: 0, y: 0, w: 2, h: 2 }}
        margin={[10, 10]}
        rowHeight={60}
        transformScale={1}
        useCSSTransforms={true}
      >
        <div>Item A</div>
      </GridItem>,
    );
    const item = container.querySelector(".grid-engine-item") as HTMLElement;

    unmount();

    expect(kill).toHaveBeenCalledWith(item);
  });

  it("keeps a pending keyboard stop when the built-in adapter cache settles", async () => {
    unregisterAdapter("waapi");
    const onDragStop = vi.fn();

    const { container } = render(
      <GridItem
        animationEngine="waapi"
        cols={12}
        containerPadding={[0, 0]}
        containerWidth={1200}
        isDraggable={true}
        isDragging={false}
        isResizable={false}
        isResizing={false}
        item={{ i: "keyboard-stop", x: 0, y: 0, w: 2, h: 2 }}
        margin={[10, 10]}
        onDragStop={onDragStop}
        rowHeight={60}
        transformScale={1}
        useCSSTransforms={true}
      >
        <div>Item</div>
      </GridItem>,
    );
    const item = container.querySelector(".grid-engine-item") as HTMLElement;

    fireEvent.keyDown(item, { key: "Enter" });
    fireEvent.keyDown(item, { key: "Enter" });

    await waitFor(() => expect(onDragStop.mock.calls[0]?.[0]).toBe("keyboard-stop"));
  });
});
