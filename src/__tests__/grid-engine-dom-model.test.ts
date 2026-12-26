import { describe, expect, it } from "vitest";

import { resolveGridItemElement } from "../components/grid-engine-dom-model";

describe("grid engine dom model", () => {
  it("prefers the nearby item from the target", () => {
    const item = document.createElement("div");
    item.className = "grid-engine-item";
    const child = document.createElement("button");
    item.append(child);

    expect(resolveGridItemElement("a", child, null)).toBe(item);
  });

  it("usa fallback por data-grid-id escapando comillas", () => {
    const container = document.createElement("div");
    const item = document.createElement("div");
    item.className = "grid-engine-item";
    item.dataset.gridId = 'a"b';
    container.append(item);

    expect(resolveGridItemElement('a"b', null, container)).toBe(item);
  });
});
