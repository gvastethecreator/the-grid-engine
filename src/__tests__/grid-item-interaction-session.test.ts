import { describe, expect, it } from "vitest";

import {
  resolveGridItemPointerCompletion,
  resolveGridItemPointerMove,
} from "../components/grid-item-interaction-runtime";

describe("grid item pointer interaction state", () => {
  it("keeps a drag pending until its configured activation distance", () => {
    expect(
      resolveGridItemPointerMove({ deltaX: 2, deltaY: 2, minDistance: 5, phase: "pending" }),
    ).toEqual({ phase: "pending", started: false });
    expect(
      resolveGridItemPointerMove({ deltaX: 3, deltaY: 4, minDistance: 5, phase: "pending" }),
    ).toEqual({ phase: "active", started: true });
  });

  it("distinguishes pointer cancellation from a completed drag or resize", () => {
    expect(resolveGridItemPointerCompletion("idle")).toBe("ignore");
    expect(resolveGridItemPointerCompletion("pending")).toBe("cancel");
    expect(resolveGridItemPointerCompletion("active")).toBe("finish");
  });
});
