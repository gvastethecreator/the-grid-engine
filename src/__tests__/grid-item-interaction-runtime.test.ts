import { describe, expect, it } from "vitest";
import { resolveGridItemKeyboardAction } from "../components/grid-item-interaction-runtime";

describe("grid item interaction runtime", () => {
  it("starts and finishes keyboard drag mode", () => {
    expect(resolveGridItemKeyboardAction({ key: "Enter", mode: null, canResize: true })).toEqual({
      kind: "start-drag",
    });
    expect(resolveGridItemKeyboardAction({ key: " ", mode: "drag", canResize: true })).toEqual({
      kind: "finish",
      mode: "drag",
    });
  });

  it("starts resize only when resize is available", () => {
    expect(resolveGridItemKeyboardAction({ key: "r", mode: null, canResize: true })).toEqual({
      kind: "start-resize",
    });
    expect(resolveGridItemKeyboardAction({ key: "r", mode: null, canResize: false })).toEqual({
      kind: "none",
    });
  });

  it("maps idle arrows to cell navigation", () => {
    expect(resolveGridItemKeyboardAction({ key: "ArrowRight", mode: null, canResize: true })).toEqual({
      kind: "navigate",
      dx: 1,
      dy: 0,
    });
  });

  it("maps arrows to nudge deltas for active modes", () => {
    expect(resolveGridItemKeyboardAction({ key: "ArrowLeft", mode: "drag", canResize: true }))
      .toEqual({
        kind: "nudge",
        mode: "drag",
        dx: -1,
        dy: 0,
      });
    expect(resolveGridItemKeyboardAction({ key: "ArrowDown", mode: "resize", canResize: true }))
      .toEqual({
        kind: "nudge",
        mode: "resize",
        dx: 0,
        dy: 1,
      });
  });
});
