import { afterEach, describe, expect, it, vi } from "vitest";

import { WaapiAdapter } from "../animation/waapi-adapter";

// jsdom has no Web Animations API: a minimal stand-in records keyframes and
// lets the test finish or interrupt the animation.
function stubAnimate(element: HTMLElement) {
  const calls: { keyframes: Keyframe[]; animation: Animation; finish: () => void }[] = [];
  element.animate = vi.fn((keyframes: Keyframe[]) => {
    let finish!: () => void;
    let interrupt!: (error: Error) => void;
    const finished = new Promise<Animation>((resolve, reject) => {
      finish = () => {
        animation.playState = "finished";
        resolve(animation as unknown as Animation);
      };
      interrupt = reject;
    });
    finished.catch(() => {});
    const animation = {
      playState: "running" as AnimationPlayState,
      finished,
      cancel: vi.fn(() => {
        if (animation.playState === "running") interrupt(new Error("AbortError"));
        animation.playState = "idle";
      }),
    };
    calls.push({ keyframes, animation: animation as unknown as Animation, finish });
    return animation as unknown as Animation;
  }) as unknown as HTMLElement["animate"];
  return calls;
}

describe("WaapiAdapter", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keyframes only what changes and cancels the animation once it ends", async () => {
    const element = document.createElement("div");
    const calls = stubAnimate(element);

    const controller = WaapiAdapter.animate(
      element,
      { x: 120, y: 40, width: 200, height: 100 },
      { duration: 200, from: { x: 0, y: 40, width: 200, height: 100 } },
    );

    expect(calls[0].keyframes).toEqual([
      { transform: "translate(0px, 40px)" },
      { transform: "translate(120px, 40px)" },
    ]);

    calls[0].finish();
    await controller.finished;

    expect(element.style.transform).toBe("translate(120px, 40px)");
    expect(element.style.width).toBe("200px");
    expect(calls[0].animation.cancel).toHaveBeenCalledTimes(1);
  });

  it("retargets from the on-screen value, not the previous target", () => {
    const element = document.createElement("div");
    const calls = stubAnimate(element);

    WaapiAdapter.animate(element, { x: 120, y: 0 }, { duration: 200, from: { x: 0, y: 0 } });

    // Mid-flight the browser reports the animated transform.
    const computed = window.getComputedStyle(element);
    vi.spyOn(window, "getComputedStyle").mockReturnValue({
      ...computed,
      transform: "matrix(1, 0, 0, 1, 48, 0)",
    } as CSSStyleDeclaration);

    // GridItem passes its last target (120) as `from` when it redirects.
    WaapiAdapter.animate(element, { x: 0, y: 0 }, { duration: 200, from: { x: 120, y: 0 } });

    expect(calls[0].animation.cancel).toHaveBeenCalled();
    expect(calls[1].keyframes[0]).toEqual({ transform: "translate(48px, 0px)" });
  });
});
