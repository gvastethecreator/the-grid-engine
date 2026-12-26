import { describe, expect, it } from "vitest";

import {
  applyAnimationTargetStyles,
  resolveAnimationElement,
} from "../animation/target-style-model";

describe("animation target style model", () => {
  it("applies transform and measurements to the element", () => {
    const element = document.createElement("div");

    applyAnimationTargetStyles(element, {
      height: 40,
      left: 5,
      top: 9,
      width: 20,
      x: 10,
      y: 15,
    });

    expect(element.style.transform).toBe("translate(10px, 15px)");
    expect(element.style.width).toBe("20px");
    expect(element.style.height).toBe("40px");
    expect(element.style.left).toBe("5px");
    expect(element.style.top).toBe("9px");
  });

  it("resolves a direct element or selector", () => {
    const element = document.createElement("div");
    element.className = "target";
    document.body.append(element);

    expect(resolveAnimationElement(element)).toBe(element);
    expect(resolveAnimationElement(".target")).toBe(element);
    element.remove();
  });
});
