import { describe, expect, it } from "vitest";

import { mapEasingToCss, parseLinearEasing } from "../animation/easing-model";
import { resolveGsapTweenConfig } from "../animation/gsap-adapter";

describe("gsap adapter spring mapping", () => {
  it("keeps the normal mapping when easing is not spring", () => {
    expect(resolveGsapTweenConfig({ duration: 300, easing: "ease-out" })).toEqual({
      durationSec: 0.3,
      ease: "power2.out",
    });
  });

  it("plays spring over the caller's duration with the WAAPI/CSS curve", () => {
    const options = { duration: 300, easing: "spring", stiffness: 400, damping: 28 };
    const { durationSec, ease } = resolveGsapTweenConfig(options);
    const cssEase = parseLinearEasing(mapEasingToCss("spring", options))!;

    expect(durationSec).toBe(0.3);
    expect(typeof ease).toBe("function");
    for (const progress of [0.1, 0.3, 0.5, 0.8]) {
      expect((ease as (p: number) => number)(progress)).toBe(cssEase(progress));
    }
  });
});
