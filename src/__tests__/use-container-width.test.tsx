/**
 * Tests for useContainerWidth hook
 *
 * Covers:
 * - default initialWidth (1280) and measureBeforeMount (false) behavior
 * - mounted flag flip on first measurement
 * - prevWidthRef threshold (≥ 1px) skipping spurious updates
 * - containerRef attachment and ResizeObserver lifecycle
 * - measureBeforeMount=true initial state (mounted=false)
 *
 * jsdom does not lay out elements, so we mock `offsetWidth` on the
 * container <div> to drive the hook deterministically.
 */
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useContainerWidth } from "../hooks/use-container-width";

interface MockResizeObserver {
  observe: ReturnType<typeof vi.fn>;
  unobserve: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  trigger: (entries: Partial<ResizeObserverEntry>[]) => void;
}

type MockResizeObserverCtor = new (cb: ResizeObserverCallback) => ResizeObserver;

function createResizeObserverMock(): {
  ctor: MockResizeObserverCtor;
  instances: MockResizeObserver[];
} {
  const instances: MockResizeObserver[] = [];
  const ctor = function ResizeObserverMock(cb: ResizeObserverCallback) {
    const instance: MockResizeObserver = {
      observe: vi.fn(),
      unobserve: vi.fn(),
      disconnect: vi.fn(),
      trigger: (entries) => {
        const fakeEntries = entries.map((e) => ({
          contentRect: {
            width: 0,
            height: 0,
            top: 0,
            left: 0,
            bottom: 0,
            right: 0,
            x: 0,
            y: 0,
            toJSON() {},
          },
          target: undefined,
          ...e,
        })) as unknown as ResizeObserverEntry[];
        cb(fakeEntries, instance as unknown as ResizeObserver);
      },
    };
    instances.push(instance);
    return instance as unknown as ResizeObserver;
  } as unknown as MockResizeObserverCtor;
  return { ctor, instances };
}

function mockOffsetWidth(element: HTMLElement, width: number) {
  Object.defineProperty(element, "offsetWidth", {
    configurable: true,
    get: () => width,
  });
}

function mockBoundingClientWidth(element: HTMLElement, width: number) {
  element.getBoundingClientRect = () =>
    ({
      bottom: 0,
      height: 0,
      left: 0,
      right: width,
      top: 0,
      width,
      x: 0,
      y: 0,
      toJSON() {},
    }) as DOMRect;
}

interface HarnessProps {
  initialWidth?: number;
  measureBeforeMount?: boolean;
  containerWidth?: number;
  attachRef?: boolean;
  onReady?: (api: ReturnType<typeof useContainerWidth>) => void;
}

function Harness({
  initialWidth,
  measureBeforeMount,
  containerWidth,
  attachRef = true,
  onReady,
}: HarnessProps) {
  const api = useContainerWidth({ initialWidth, measureBeforeMount });
  if (onReady) onReady(api);
  if (!attachRef) {
    return <div data-testid="container" />;
  }
  const ref = (node: HTMLDivElement | null) => {
    api.containerRef.current = node;
    if (node && containerWidth !== undefined) {
      mockOffsetWidth(node, containerWidth);
    }
  };
  return <div data-testid="container" ref={ref} />;
}

describe("useContainerWidth", () => {
  let originalResizeObserver: typeof globalThis.ResizeObserver | undefined;
  let originalRaf: typeof globalThis.requestAnimationFrame | undefined;
  let originalCaf: typeof globalThis.cancelAnimationFrame | undefined;
  let instances: MockResizeObserver[];

  beforeEach(() => {
    const original = globalThis.ResizeObserver;
    if (original) {
      originalResizeObserver = original;
    }
    const mock = createResizeObserverMock();
    instances = mock.instances;
    globalThis.ResizeObserver = mock.ctor;

    // jsdom does not implement requestAnimationFrame by default; install a
    // synchronous shim so the hook's debounced ResizeObserver handler runs
    // deterministically in tests.
    originalRaf = globalThis.requestAnimationFrame;
    originalCaf = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    }) as typeof globalThis.requestAnimationFrame;
    globalThis.cancelAnimationFrame = (() => undefined) as typeof globalThis.cancelAnimationFrame;
  });

  afterEach(() => {
    if (originalResizeObserver) {
      globalThis.ResizeObserver = originalResizeObserver;
    } else {
      delete (globalThis as { ResizeObserver?: MockResizeObserverCtor }).ResizeObserver;
    }
    if (originalRaf) {
      globalThis.requestAnimationFrame = originalRaf;
    } else {
      delete (globalThis as { requestAnimationFrame?: typeof globalThis.requestAnimationFrame })
        .requestAnimationFrame;
    }
    if (originalCaf) {
      globalThis.cancelAnimationFrame = originalCaf;
    } else {
      delete (globalThis as { cancelAnimationFrame?: typeof globalThis.cancelAnimationFrame })
        .cancelAnimationFrame;
    }
  });

  it("defaults to 1280 initialWidth when no options are passed", () => {
    let captured: ReturnType<typeof useContainerWidth> | null = null;
    render(<Harness attachRef={false} onReady={(api) => (captured = api)} />);

    expect(captured!.width).toBe(1280);
    expect(captured!.mounted).toBe(true);
  });

  it("starts as not mounted when measureBeforeMount=true", () => {
    let captured: ReturnType<typeof useContainerWidth> | null = null;
    render(
      <Harness
        attachRef={false}
        measureBeforeMount
        initialWidth={1024}
        onReady={(api) => (captured = api)}
      />,
    );

    expect(captured!.width).toBe(1024);
    expect(captured!.mounted).toBe(false);
  });

  it("measures the container on mount and flips mounted", () => {
    let captured: ReturnType<typeof useContainerWidth> | null = null;
    render(<Harness containerWidth={640} onReady={(api) => (captured = api)} />);

    expect(captured!.width).toBe(640);
    expect(captured!.mounted).toBe(true);
  });

  it("starts a ResizeObserver on the attached container on mount", () => {
    render(<Harness containerWidth={500} />);

    expect(instances).toHaveLength(1);
    expect(instances[0]?.observe).toHaveBeenCalledTimes(1);
    expect(instances[0]?.disconnect).not.toHaveBeenCalled();
  });

  it("skips updates when the ResizeObserver reports a width delta smaller than 1px (prevWidthRef threshold)", () => {
    let captured: ReturnType<typeof useContainerWidth> | null = null;
    render(<Harness containerWidth={500} onReady={(api) => (captured = api)} />);

    // After initial mount, prevWidthRef.current = 500 and width = 500
    expect(captured!.width).toBe(500);

    const observer = instances[0];
    expect(observer).toBeDefined();

    act(() => {
      // Sub-1px delta (500.5) — should NOT trigger setState (diff = 0.5 < 1)
      observer?.trigger([{ contentRect: { width: 500.5 } as DOMRectReadOnly }]);
    });
    expect(captured!.width).toBe(500);

    act(() => {
      // Exact same width — should NOT trigger setState
      observer?.trigger([{ contentRect: { width: 500 } as DOMRectReadOnly }]);
    });
    expect(captured!.width).toBe(500);

    act(() => {
      // ≥ 1px delta — SHOULD trigger setState
      observer?.trigger([{ contentRect: { width: 501 } as DOMRectReadOnly }]);
    });
    expect(captured!.width).toBe(501);
  });

  it("uses content-box width instead of a transformed bounding rectangle", () => {
    let captured: ReturnType<typeof useContainerWidth> | null = null;
    render(<Harness containerWidth={500} onReady={(api) => (captured = api)} />);

    expect(captured!.width).toBe(500);
    const node = document.querySelector<HTMLElement>("[data-testid='container']");
    expect(node).not.toBeNull();
    mockBoundingClientWidth(node!, 516);

    act(() => {
      instances[0]?.trigger([
        {
          contentRect: { width: 500 } as DOMRectReadOnly,
          contentBoxSize: [{ inlineSize: 500, blockSize: 100 }] as unknown as ResizeObserverSize[],
          target: node!,
        },
      ]);
    });

    expect(captured!.width).toBe(500);
  });

  it("disconnects the ResizeObserver on unmount", () => {
    const { unmount } = render(<Harness containerWidth={320} />);

    const observer = instances[0];
    expect(observer).toBeDefined();

    unmount();

    expect(observer?.disconnect).toHaveBeenCalledTimes(1);
  });
});
