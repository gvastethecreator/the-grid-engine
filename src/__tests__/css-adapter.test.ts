import { afterEach, describe, expect, it, vi } from "vitest";

import { CSSAdapter } from "../animation/css-adapter";

describe("CSSAdapter", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("does not apply a pending frame after kill", async () => {
    vi.useFakeTimers();
    let pendingFrame: FrameRequestCallback | null = null;
    const cancelFrame = vi.fn();
    vi.stubGlobal(
      "requestAnimationFrame",
      vi.fn((callback: FrameRequestCallback) => {
        pendingFrame = callback;
        return 17;
      }),
    );
    vi.stubGlobal("cancelAnimationFrame", cancelFrame);
    const element = document.createElement("div");

    const controller = CSSAdapter.animate(element, { left: 40 }, { duration: 100 });
    CSSAdapter.kill(element);
    pendingFrame?.(0);
    await controller.finished;

    expect(cancelFrame).toHaveBeenCalledWith(17);
    expect(element.style.left).toBe("");
  });

  it("transitions only the moved properties with the shared spring curve", () => {
    vi.stubGlobal("requestAnimationFrame", vi.fn(() => 1));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const element = document.createElement("div");

    CSSAdapter.animate(element, { x: 10, y: 20 }, { duration: 200, easing: "spring" });

    expect(element.style.transition.startsWith("transform 200ms linear(0, ")).toBe(true);
    expect(element.style.transition).not.toMatch(/width|height|left|top/);
    CSSAdapter.kill(element);
  });
});
