import { describe, expect, it } from "vitest";

import { getHandlePositionStyles } from "../components/drag-handle-position-model";

describe("drag handle position model", () => {
  it("resolves known presets", () => {
    expect(getHandlePositionStyles("n")).toEqual({
      left: "50%",
      top: 14,
      transform: "translateX(-50%)",
    });
    expect(getHandlePositionStyles("unknown" as never)).toEqual({ left: 14, top: 14 });
  });

  it("resolves absolute position in px or percent", () => {
    expect(getHandlePositionStyles({ x: 25, y: 75, right: 8 })).toEqual({
      left: "25%",
      right: "8px",
      top: "75%",
    });
  });
});
