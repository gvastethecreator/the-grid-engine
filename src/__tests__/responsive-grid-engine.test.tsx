/**
 * Tests for ResponsiveGridEngine component
 */
import { cleanup, render } from "@testing-library/react";
import { act } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ResponsiveGridEngine } from "../components/responsive-grid-engine";
import type { ResponsiveLayouts } from "../types";

// Mock ResizeObserver
class MockResizeObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}
globalThis.ResizeObserver = MockResizeObserver;

describe("ResponsiveGridEngine", () => {
  afterEach(() => {
    cleanup();
  });

  const layouts: ResponsiveLayouts = {
    lg: [
      { i: "a", x: 0, y: 0, w: 4, h: 2 },
      { i: "b", x: 4, y: 0, w: 4, h: 2 },
      { i: "c", x: 8, y: 0, w: 4, h: 2 },
    ],
    md: [
      { i: "a", x: 0, y: 0, w: 5, h: 2 },
      { i: "b", x: 5, y: 0, w: 5, h: 2 },
      { i: "c", x: 0, y: 2, w: 10, h: 2 },
    ],
    sm: [
      { i: "a", x: 0, y: 0, w: 6, h: 2 },
      { i: "b", x: 0, y: 2, w: 6, h: 2 },
      { i: "c", x: 0, y: 4, w: 6, h: 2 },
    ],
    xs: [],
    xxs: [],
  };

  describe("rendering", () => {
    it("uses initialWidth before a content-box measurement", () => {
      const { container } = render(
        <ResponsiveGridEngine initialWidth={1280} layouts={layouts}>
          <div key="a">A</div>
          <div key="b">B</div>
          <div key="c">C</div>
        </ResponsiveGridEngine>,
      );
      const item = container.querySelector(".grid-engine-item") as HTMLElement;
      expect(item).not.toBeNull();
      expect(Number.parseFloat(item.style.width)).toBeGreaterThan(0);
    });

    it("applies custom className", () => {
      const { container } = render(
        <ResponsiveGridEngine className="custom-grid" layouts={layouts}>
          <div key="a">Item A</div>
        </ResponsiveGridEngine>,
      );

      const gridContainer = container.querySelector(".custom-grid");
      expect(gridContainer).toBeInTheDocument();
    });
  });

  describe("callbacks", () => {
    it("does not call onLayoutChange on mount", () => {
      const onLayoutChange = vi.fn();

      render(
        <ResponsiveGridEngine layouts={layouts} onLayoutChange={onLayoutChange}>
          <div key="a">Item A</div>
          <div key="b">Item B</div>
        </ResponsiveGridEngine>,
      );

      expect(onLayoutChange).not.toHaveBeenCalled();
    });

    it("calls onBreakpointChange when breakpoint changes", () => {
      const onBreakpointChange = vi.fn();

      render(
        <ResponsiveGridEngine layouts={layouts} onBreakpointChange={onBreakpointChange}>
          <div key="a">Item A</div>
        </ResponsiveGridEngine>,
      );

      expect(onBreakpointChange).toHaveBeenCalled();
      expect(onBreakpointChange.mock.calls).toContainEqual(["lg", 12]);
    });
  });

  describe("empty states", () => {
    it("renders with empty layouts", () => {
      const emptyLayouts: ResponsiveLayouts = {};

      const { container } = render(
        <ResponsiveGridEngine layouts={emptyLayouts}>
          <div key="a">Item A</div>
        </ResponsiveGridEngine>,
      );

      expect(container.querySelector(".grid-engine")).toBeInTheDocument();
    });

    it("syncs new layout props before rendering newly added children", () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      const initialSingleLayout: ResponsiveLayouts = {
        lg: [{ i: "a", x: 0, y: 0, w: 4, h: 2 }],
        md: [{ i: "a", x: 0, y: 0, w: 4, h: 2 }],
        sm: [{ i: "a", x: 0, y: 0, w: 4, h: 2 }],
        xs: [{ i: "a", x: 0, y: 0, w: 4, h: 2 }],
        xxs: [{ i: "a", x: 0, y: 0, w: 2, h: 2 }],
      };

      const nextTwoItemLayout: ResponsiveLayouts = {
        lg: [
          { i: "a", x: 0, y: 0, w: 4, h: 2 },
          { i: "b", x: 4, y: 0, w: 4, h: 2 },
        ],
        md: [
          { i: "a", x: 0, y: 0, w: 4, h: 2 },
          { i: "b", x: 4, y: 0, w: 4, h: 2 },
        ],
        sm: [
          { i: "a", x: 0, y: 0, w: 4, h: 2 },
          { i: "b", x: 0, y: 2, w: 4, h: 2 },
        ],
        xs: [
          { i: "a", x: 0, y: 0, w: 4, h: 2 },
          { i: "b", x: 0, y: 2, w: 4, h: 2 },
        ],
        xxs: [
          { i: "a", x: 0, y: 0, w: 2, h: 2 },
          { i: "b", x: 0, y: 2, w: 2, h: 2 },
        ],
      };

      try {
        const { container, rerender } = render(
          <ResponsiveGridEngine layouts={initialSingleLayout}>
            <div key="a">Item A</div>
          </ResponsiveGridEngine>,
        );

        rerender(
          <ResponsiveGridEngine layouts={nextTwoItemLayout}>
            <div key="a">Item A</div>
            <div data-testid="item-b" key="b">
              Item B
            </div>
          </ResponsiveGridEngine>,
        );

        expect(container.querySelector('[data-grid-id="b"]')).not.toBeNull();
        expect(warnSpy).not.toHaveBeenCalledWith(
          expect.stringContaining('GridEngine: No layout item found for key "b"'),
        );
      } finally {
        warnSpy.mockRestore();
      }
    });

    it("handles children without matching layout items", () => {
      const partialLayouts: ResponsiveLayouts = {
        lg: [{ i: "a", x: 0, y: 0, w: 4, h: 2 }],
      };

      const { container } = render(
        <ResponsiveGridEngine layouts={partialLayouts}>
          <div key="a">Item A</div>
          <div key="nonexistent">No Layout</div>
        </ResponsiveGridEngine>,
      );

      expect(container.querySelector(".grid-engine")).toBeInTheDocument();
    });
  });

  describe("hydration", () => {
    const narrowLayouts: ResponsiveLayouts = {
      large: [{ i: "wide", x: 8, y: 0, w: 4, h: 1 }],
    };
    const breakpoints = { large: 1000, small: 0 };
    const cols = { large: 12, small: 4 };

    function HydrationGrid({ initialWidth }: { initialWidth: number }) {
      return (
        <ResponsiveGridEngine
          breakpoints={breakpoints}
          cols={cols}
          compactType={null}
          containerPadding={[0, 0]}
          initialWidth={initialWidth}
          isDraggable={false}
          isResizable={false}
          layouts={narrowLayouts}
          margin={[0, 0]}
          rowHeight={30}
          useCSSTransforms={false}
        >
          <div key="wide">W</div>
        </ResponsiveGridEngine>
      );
    }

    it("hydrates server markup at initialWidth and keeps geometry after a zero-width measure", async () => {
      const previousObserver = globalThis.ResizeObserver;
      const observed: { callback: ResizeObserverCallback; target: Element | null }[] = [];
      globalThis.ResizeObserver = class {
        callback: ResizeObserverCallback;
        constructor(callback: ResizeObserverCallback) {
          this.callback = callback;
          observed.push({ callback, target: null });
        }
        disconnect() {}
        observe(target: Element) {
          const record = observed.find((entry) => entry.callback === this.callback);
          if (record) record.target = target;
        }
        unobserve() {}
      } as unknown as typeof ResizeObserver;

      const container = document.createElement("div");
      document.body.appendChild(container);
      container.innerHTML = renderToString(<HydrationGrid initialWidth={400} />);
      const serverItem = container.querySelector('[data-grid-id="wide"]') as HTMLElement | null;
      expect(serverItem).not.toBeNull();
      const serverGeometry = {
        left: serverItem!.style.left,
        top: serverItem!.style.top,
        width: serverItem!.style.width,
      };
      expect(Number.parseFloat(serverGeometry.left)).toBe(0);
      expect(Number.parseFloat(serverGeometry.width)).toBe(400);

      const hydrationErrors: string[] = [];
      const previousError = console.error;
      console.error = (...args: unknown[]) => {
        hydrationErrors.push(args.map(String).join(" "));
        previousError.apply(console, args);
      };

      let root: Root | undefined;
      try {
        await act(async () => {
          root = hydrateRoot(container, <HydrationGrid initialWidth={400} />);
        });
        const clientItem = container.querySelector('[data-grid-id="wide"]') as HTMLElement;
        expect(clientItem.style.left).toBe(serverGeometry.left);
        expect(clientItem.style.top).toBe(serverGeometry.top);
        expect(clientItem.style.width).toBe(serverGeometry.width);
        expect(hydrationErrors.join("\n")).not.toMatch(/hydrat/i);

        const observer = observed[0];
        expect(observer?.target).toBeTruthy();
        Object.defineProperty(observer!.target, "clientWidth", {
          configurable: true,
          get: () => 0,
        });
        Object.defineProperty(observer!.target, "offsetWidth", {
          configurable: true,
          get: () => 0,
        });
        await act(async () => {
          observer!.callback(
            [
              {
                contentBoxSize: [{ inlineSize: 0, blockSize: 0 }],
                contentRect: { width: 0, height: 0 },
                target: observer!.target as Element,
              } as unknown as ResizeObserverEntry,
            ],
            observer as unknown as ResizeObserver,
          );
        });
        expect(clientItem.style.left).toBe(serverGeometry.left);
        expect(clientItem.style.width).toBe(serverGeometry.width);
      } finally {
        console.error = previousError;
        await act(async () => {
          root?.unmount();
        });
        container.remove();
        globalThis.ResizeObserver = previousObserver;
      }
    });

    it("applies a later content-box measurement without changing the hydrated snapshot until width is real", async () => {
      const previousObserver = globalThis.ResizeObserver;
      const observed: { callback: ResizeObserverCallback; target: Element | null }[] = [];
      globalThis.ResizeObserver = class {
        callback: ResizeObserverCallback;
        constructor(callback: ResizeObserverCallback) {
          this.callback = callback;
          observed.push({ callback, target: null });
        }
        disconnect() {}
        observe(target: Element) {
          const record = observed.find((entry) => entry.callback === this.callback);
          if (record) record.target = target;
        }
        unobserve() {}
      } as unknown as typeof ResizeObserver;

      const container = document.createElement("div");
      document.body.appendChild(container);
      container.innerHTML = renderToString(<HydrationGrid initialWidth={1280} />);
      const serverItem = container.querySelector('[data-grid-id="wide"]') as HTMLElement | null;
      expect(serverItem).not.toBeNull();
      expect(Number.parseFloat(serverItem!.style.left)).toBeGreaterThan(0);

      let root: Root | undefined;
      try {
        await act(async () => {
          root = hydrateRoot(container, <HydrationGrid initialWidth={1280} />);
        });
        const hydratedItem = container.querySelector('[data-grid-id="wide"]') as HTMLElement;
        expect(hydratedItem.style.left).toBe(serverItem!.style.left);

        const observer = observed[0];
        expect(observer?.target).toBeTruthy();
        Object.defineProperty(observer!.target, "clientWidth", {
          configurable: true,
          get: () => 400,
        });
        Object.defineProperty(observer!.target, "offsetWidth", {
          configurable: true,
          get: () => 400,
        });
        await act(async () => {
          observer!.callback(
            [
              {
                contentBoxSize: [{ inlineSize: 400, blockSize: 120 }],
                contentRect: { width: 400, height: 120 },
                target: observer!.target as Element,
              } as unknown as ResizeObserverEntry,
            ],
            observer as unknown as ResizeObserver,
          );
          await new Promise<void>((resolve) => {
            requestAnimationFrame(() => resolve());
          });
        });
        const measuredItem = container.querySelector('[data-grid-id="wide"]') as HTMLElement;
        expect(Number.parseFloat(measuredItem.style.left)).toBe(0);
        expect(Number.parseFloat(measuredItem.style.width)).toBe(400);
      } finally {
        await act(async () => {
          root?.unmount();
        });
        container.remove();
        globalThis.ResizeObserver = previousObserver;
      }
    });
  });
});
