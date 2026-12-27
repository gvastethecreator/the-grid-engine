import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  mapEasingToCss,
  mapEasingToGsap,
  parseLinearEasing,
  springToLinearEasing,
} from "../animation/easing-model";
import {
  MOTION_TOKENS,
  motionTokenStyle,
  REDUCED_MOTION_POLICY,
  resolveMotionPolicy,
} from "../animation/motion-policy";

function peak(ease: (progress: number) => number): number {
  let highest = 0;
  for (let step = 0; step <= 1000; step += 1) highest = Math.max(highest, ease(step / 1000));
  return highest;
}

describe("animation easing model", () => {
  it("mapea easings CSS compartidos por CSS y WAAPI", () => {
    expect(mapEasingToCss("linear")).toBe("linear");
    expect(mapEasingToCss("bounce")).toBe("cubic-bezier(0.34, 1.56, 0.64, 1)");
    expect(mapEasingToCss("cubic-bezier(0, 0, 1, 1)")).toBe("cubic-bezier(0, 0, 1, 1)");
    expect(mapEasingToCss("unknown")).toBe("ease");
  });

  it("deja pasar linear( sin tocarlo y traduce los nombres GSAP que llegan a WAAPI", () => {
    const custom = "linear(0, 0.4 30%, 1.02 70%, 1)";
    expect(mapEasingToCss(custom)).toBe(custom);
    // El release de GridItem pide "power3.out"; antes caía en "ease".
    expect(mapEasingToCss("power3.out")).toBe("cubic-bezier(0.25, 1, 0.5, 1)");
    expect(mapEasingToCss("none")).toBe("linear");
  });

  it("mapea easings GSAP y deja pasar easings nativos", () => {
    expect(mapEasingToGsap("linear")).toBe("none");
    expect(mapEasingToGsap("bounce")).toBe("bounce");
    expect(mapEasingToGsap("power2.out")).toBe("power2.out");
    expect(mapEasingToGsap("unknown")).toBe("power2.out");
  });

  it("usa la misma curva spring en CSS, WAAPI y GSAP", () => {
    const params = { stiffness: 600, damping: 40, mass: 1 };
    const css = mapEasingToCss("spring", params);
    const gsapEase = mapEasingToGsap("spring", params);
    const cssEase = parseLinearEasing(css);

    expect(css).toBe(springToLinearEasing(params));
    expect(css.startsWith("linear(0, ")).toBe(true);
    expect(typeof gsapEase).toBe("function");
    for (const progress of [0, 0.1, 0.25, 0.5, 0.66, 0.9, 1]) {
      expect((gsapEase as (p: number) => number)(progress)).toBe(cssEase?.(progress));
    }
    // Resorte del token --grid-engine-ease-spring: ~1,2 % de sobrepaso, sin rebote.
    expect(peak(cssEase!)).toBeCloseTo(1.012, 3);
  });

  it("stiffness y damping cambian la curva; valores inválidos vuelven al resorte por defecto", () => {
    const loose = parseLinearEasing(springToLinearEasing({ stiffness: 400, damping: 20 }))!;
    const damped = parseLinearEasing(springToLinearEasing({ stiffness: 400, damping: 40 }))!;

    expect(peak(loose)).toBeGreaterThan(peak(damped));
    expect(springToLinearEasing({ stiffness: 0, damping: 0 })).toBe(springToLinearEasing());
  });

  it("lee linear() con posiciones implícitas como CSS", () => {
    const ease = parseLinearEasing("linear(0, 0.5, 1)")!;
    expect(ease(0.25)).toBeCloseTo(0.25);
    expect(ease(0.75)).toBeCloseTo(0.75);
    expect(parseLinearEasing("linear(0, 1 50%, 0.5)")!(0.75)).toBeCloseTo(0.75);
    expect(parseLinearEasing("cubic-bezier(0, 0, 1, 1)")).toBeNull();
  });

  it("keeps the CSS motion tokens equal to the JS tokens and the default spring", () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../styles.css"), "utf8");
    const block = (selector: string) => {
      const start = css.indexOf(selector);
      return css.slice(start, css.indexOf("}", start));
    };
    const tokens = block(":where(:root) {");
    const reduced = block("@media (prefers-reduced-motion: reduce) {");
    const read = (source: string, name: string) =>
      source.match(new RegExp(`--grid-engine-${name}:\\s*([^;]+);`))?.[1].trim();

    expect(read(tokens, "ease-spring")).toBe(springToLinearEasing());
    expect(read(tokens, "ease-out")).toBe(MOTION_TOKENS.easeOut);
    expect(read(tokens, "ease-in-out")).toBe(MOTION_TOKENS.easeInOut);
    const durations = {
      feedback: MOTION_TOKENS.durationFeedback,
      lift: MOTION_TOKENS.durationLift,
      release: MOTION_TOKENS.durationRelease,
      settle: MOTION_TOKENS.durationSettle,
      reflow: MOTION_TOKENS.durationReflow,
      resize: MOTION_TOKENS.durationResize,
    } as const;
    for (const [phase, ms] of Object.entries(durations)) {
      expect(read(tokens, `duration-${phase}`)).toBe(`${ms}ms`);
      // Reduced motion: CSS and the JS policy both drop every phase but feedback to 0.
      const expected = phase === "feedback" ? undefined : "0ms";
      expect(read(reduced, `duration-${phase}`)).toBe(expected);
      expect(REDUCED_MOTION_POLICY.duration(phase as keyof typeof durations)).toBe(
        phase === "feedback" ? ms : 0,
      );
    }
  });

  it("forces reduced motion either way and scales every duration; reduced wins over the scale", () => {
    const resolve = (options: Partial<Parameters<typeof resolveMotionPolicy>[0]>) =>
      resolveMotionPolicy({ respectReducedMotion: true, systemPrefersReduced: false, ...options });

    expect(resolve({ reducedMotion: "always" }).reduced).toBe(true);
    expect(resolve({ reducedMotion: "always", respectReducedMotion: false }).reduced).toBe(true);
    expect(resolve({ reducedMotion: "never", systemPrefersReduced: true }).reduced).toBe(false);
    expect(resolve({ systemPrefersReduced: true }).reduced).toBe(true);
    expect(resolve({ systemPrefersReduced: true, respectReducedMotion: false }).reduced).toBe(false);

    // ×4: the fixed steps (lift 100, settle 96, resize 80) and requested durations alike.
    const slow = resolve({ durationScale: 4 });
    expect(slow.duration("lift")).toBe(400);
    expect(slow.duration("settle")).toBe(384);
    expect(slow.duration("resize")).toBe(320);
    expect(slow.duration("release", 300)).toBe(1200);
    expect(slow.duration("reflow", 250)).toBe(1000);
    expect(slow.transitions.settle).toContain("transform 384ms");
    expect(slow.transitions.resize).toContain("width 320ms");
    expect(motionTokenStyle(slow, false)).toMatchObject({
      "--grid-engine-duration-lift": "400ms",
      "--grid-engine-duration-settle": "384ms",
      "--grid-engine-duration-resize": "320ms",
    });

    const reducedSlow = resolve({ reducedMotion: "always", durationScale: 4 });
    expect(reducedSlow.duration("lift")).toBe(0);
    expect(reducedSlow.duration("reflow", 300)).toBe(0);
    expect(reducedSlow.duration("feedback")).toBe(480);
    expect(motionTokenStyle(reducedSlow, true)).toMatchObject({
      "--grid-engine-duration-feedback": "480ms",
      "--grid-engine-duration-lift": "0ms",
    });

    // Default speed and following the system: the stylesheet tokens apply as they are.
    expect(resolve({ durationScale: Number.NaN }).durationScale).toBe(1);
    expect(motionTokenStyle(resolve({}), false)).toBeUndefined();
  });
});
