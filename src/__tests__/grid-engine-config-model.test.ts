import { describe, expect, it } from "vitest";

import {
  resolveDragPhysicsInput,
  resolveGridEngineConfig,
  resolveGridItemConfig,
  resolveLayoutItemConfig,
  resolveMotionSettings,
} from "../components/grid-engine-config-model";
import { MOTION_PRESETS, MOTION_TILT_STRENGTH } from "../constants";

describe("grid engine config model", () => {
  it("resolves the active defaults", () => {
    const config = resolveGridEngineConfig({});

    expect(config).toMatchObject({
      resizeHandleConfig: undefined,
      resizeHandles: ["se"],
      controlsConfig: undefined,
      showControls: true,
      controlsPosition: "bottom-left",
      draggableHandle: undefined,
      dragMinDistance: 10,
    });
  });

  it("gives canonical handle and control config precedence", () => {
    const config = resolveGridEngineConfig({
      resizeHandleConfig: [],
      controlsConfig: { lock: { enabled: false }, delete: { enabled: false }, position: "top-right" },
      dragHandleMode: "handle",
      dragMinDistance: 20,
    });

    expect(config.resizeHandles).toEqual([]);
    expect(config.showControls).toBe(false);
    expect(config.controlsPosition).toBe("top-right");
    expect(config.draggableHandle).toBe(".grid-engine-drag-handle");
    expect(config.dragMinDistance).toBe(20);
  });

  it("uses item resizeHandles when the grid has no resizeHandleConfig", () => {
    const config = resolveGridEngineConfig({
      dragMinDistance: 12,
    });
    expect(
      resolveLayoutItemConfig(config, { i: "a", x: 0, y: 0, w: 1, h: 1, resizeHandles: ["n"] })
        .resizeHandles,
    ).toEqual(["n"]);
  });

  it("uses the same policy for GridItem's private compatibility surface", () => {
    expect(
      resolveGridItemConfig({
        resizeHandleConfig: [{ id: "north", position: "n" }],
        resizeHandles: ["se"],
        controlsConfig: { lock: { enabled: true }, delete: { enabled: false } },
        showControls: false,
        dragMinDistance: 12,
      }),
    ).toMatchObject({
      resizeHandles: [],
      showControls: true,
      dragMinDistance: 12,
    });
  });

  it("takes drag motion from the preset, with valid motion fields on top", () => {
    expect(resolveMotionSettings(undefined)).toEqual(MOTION_PRESETS.marked);
    expect(resolveMotionSettings("subtle")).toEqual({
      liftScale: 1,
      tilt: 0,
      settleDuration: 180,
      settleEasing: "ease-out",
    });
    expect(
      resolveMotionSettings("expressive", {
        liftScale: 1.05,
        tilt: -1,
        settleDuration: Number.NaN,
        settleEasing: "bounce" as never,
      }),
    ).toEqual({ ...MOTION_PRESETS.expressive, liftScale: 1.05 });

    // Tilt drives the skew unless the consumer passes `dragPhysics`.
    expect(resolveDragPhysicsInput(undefined, 3)).toEqual({ maxSkewDeg: 3, strength: MOTION_TILT_STRENGTH });
    expect(resolveDragPhysicsInput(undefined, 0)).toBe(false);
    expect(resolveDragPhysicsInput(false, 3)).toBe(false);
  });
});
