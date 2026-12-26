import { describe, expect, it } from "vitest";
import {
  appendDragPhysicsTransform,
  computeDragPhysicsState,
  createDragFollow,
  dragFollowStyle,
  dragPhysicsToTransform,
  recordDragTarget,
  resolveDragPhysicsConfig,
  stepDragFollow,
  type DragFollowOptions,
} from "../utils/drag-physics";

const rect = (left: number, top = 0) => ({ left, top, width: 100, height: 60 });

describe("drag physics", () => {
  it("is disabled by default and enabled by boolean opt-in", () => {
    expect(resolveDragPhysicsConfig().enabled).toBe(false);
    expect(resolveDragPhysicsConfig(false).enabled).toBe(false);
    expect(resolveDragPhysicsConfig(true).enabled).toBe(true);
    expect(resolveDragPhysicsConfig(true).smoothingMs).toBe(0);
  });

  it("leans against the pointer velocity, clamped per axis", () => {
    const config = resolveDragPhysicsConfig({ strength: 0.1, maxSkewDeg: 6 });

    // px/ms: strength 0.1 is 0.1° per px covered in 100 ms.
    expect(computeDragPhysicsState({ x: -0.2, y: 0 }, config).skewXDeg).toBeCloseTo(2);
    expect(computeDragPhysicsState({ x: 0.2, y: 0 }, config).skewXDeg).toBeCloseTo(-2);
    expect(
      computeDragPhysicsState({ x: -1, y: 1 }, resolveDragPhysicsConfig({ strength: 0.2, maxSkewDeg: 3 })),
    ).toEqual({ skewXDeg: 3, skewYDeg: -3 });
  });

  it("composes physics with the existing positional transform", () => {
    const state = computeDragPhysicsState(
      { x: -0.25, y: 0.1 },
      resolveDragPhysicsConfig({ strength: 0.1, maxSkewDeg: 5 }),
    );

    expect(dragPhysicsToTransform(state)).toBe("skewX(2.500deg) skewY(-1.000deg)");
    expect(appendDragPhysicsTransform("translate(10px, 20px)", state)).toBe(
      "translate(10px, 20px) skewX(2.500deg) skewY(-1.000deg)",
    );
  });
});

describe("drag follow", () => {
  const off: DragFollowOptions = { smoothingMs: 0, physics: resolveDragPhysicsConfig(false) };

  it("lands on the pointer target in the same step without smoothing", () => {
    const follow = createDragFollow();
    recordDragTarget(follow, rect(0), 0);
    expect(stepDragFollow(follow, rect(0), 0, off)).toBe(true);
    recordDragTarget(follow, rect(240, 30), 16);
    expect(stepDragFollow(follow, rect(240, 30), 16, off)).toBe(true);
    expect(follow.visual).toEqual(rect(240, 30));
  });

  it("smooths by elapsed time, the same at 60 Hz and 120 Hz", () => {
    const options: DragFollowOptions = {
      smoothingMs: 30,
      physics: { ...resolveDragPhysicsConfig(false), smoothingMs: 30 },
    };
    const run = (frameMs: number) => {
      const follow = createDragFollow();
      stepDragFollow(follow, rect(0), 0, options);
      for (let t = frameMs; t <= 48; t += frameMs) stepDragFollow(follow, rect(300), t, options);
      return follow.visual!.left;
    };

    // 48 ms is 1.6 time constants: 1 - e^-1.6 ≈ 80% of the jump at either rate.
    expect(run(16)).toBeCloseTo(300 * (1 - Math.exp(-1.6)), 6);
    expect(run(8)).toBeCloseTo(run(16), 6);
  });

  it("leans while the pointer moves and straightens after it stops", () => {
    const options: DragFollowOptions = { smoothingMs: 0, physics: resolveDragPhysicsConfig(true) };
    const follow = createDragFollow();
    let t = 0;
    for (let x = 0; x <= 160; x += 8, t += 8) {
      recordDragTarget(follow, rect(x), t);
      stepDragFollow(follow, rect(x), t, options);
    }
    // Moving right at 1 px/ms leans left (negative skewX), up to the clamp.
    expect(follow.skew.skewXDeg).toBeLessThan(-1);

    let settled = false;
    for (let frames = 0; frames < 60 && !settled; frames += 1) {
      t += 16;
      settled = stepDragFollow(follow, rect(160), t, options);
    }
    expect(settled).toBe(true);
    expect(follow.skew).toEqual({ skewXDeg: 0, skewYDeg: 0 });
  });

  it("lifts over its duration with ease-out, then settles, pivoting on the grab point", () => {
    const options: DragFollowOptions = {
      ...off,
      lift: { scale: 1.03, durationMs: 100 },
    };
    const follow = createDragFollow();
    expect(stepDragFollow(follow, rect(0), 0, options)).toBe(false);
    expect(follow.lift).toBe(1);
    stepDragFollow(follow, rect(0), 50, options);
    // Ease-out cubic: 87.5 % of the lift at half the duration.
    expect(follow.lift).toBeCloseTo(1 + 0.03 * 0.875, 6);
    expect(stepDragFollow(follow, rect(0), 100, options)).toBe(true);
    expect(follow.lift).toBe(1.03);

    const style = dragFollowStyle(rect(40, 10), { skewXDeg: -2, skewYDeg: 0 }, true, follow.lift, "30px 12px");
    expect(style.transform).toBe("translate(40px, 10px) scale(1.0300) skewX(-2.000deg)");
    expect(style.transformOrigin).toBe("30px 12px");
    expect(dragFollowStyle(rect(40, 10), { skewXDeg: 0, skewYDeg: 0 }, true, 1, "30px 12px")).toMatchObject({
      transform: "translate(40px, 10px)",
      transformOrigin: "",
    });
  });
});
