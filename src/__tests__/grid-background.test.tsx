import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GridBackground } from "../components/grid-background";
import { calcGridItemPosition } from "../utils/position";

describe("GridBackground", () => {
  it("fills each other tile once, inset under its corners, and skips the active tile", () => {
    const { container, rerender } = render(
      <GridBackground
        activeItemId="active-card"
        borderRadius={40}
        cols={4}
        containerPadding={[0, 0]}
        isInteracting={true}
        margin={[0, 0]}
        occupiedColor="rgba(1, 2, 3, 0.5)"
        occupiedLayout={[
          { i: "active-card", x: 0, y: 0, w: 1, h: 2 },
          { i: "neighbor-card", x: 1, y: 0, w: 2, h: 2 },
        ]}
        rowHeight={50}
        width={400}
      />,
    );

    const background = container.querySelector(".grid-engine-background") as HTMLElement;
    expect(background.style.visibility).toBe("visible");

    // The placeholder marks the active tile's target; only the neighbor is filled, as
    // one 2x2 rect (no gaps between its cells) inset by 4px: 100,0 200x100 -> 104,4 192x92.
    const paths = container.querySelectorAll("path[data-occupied]");
    expect(paths).toHaveLength(1);
    expect(paths[0]!.getAttribute("data-occupied")).toBe("other");
    expect(paths[0]!.getAttribute("fill")).toBe("rgba(1, 2, 3, 0.5)");
    expect(paths[0]!.getAttribute("d")?.match(/M/g)).toHaveLength(1);
    expect(paths[0]!.getAttribute("d")).toMatch(/^M144,4h112a40,40 /);

    rerender(
      <GridBackground
        activeItemId="active-card"
        cols={4}
        containerPadding={[0, 0]}
        isInteracting={false}
        margin={[0, 0]}
        occupiedColor="rgba(1, 2, 3, 0.5)"
        occupiedLayout={[
          { i: "active-card", x: 0, y: 0, w: 1, h: 2 },
          { i: "neighbor-card", x: 1, y: 0, w: 2, h: 2 },
        ]}
        rowHeight={100}
        visible={false}
        width={400}
      />,
    );

    expect(container.querySelectorAll("[data-occupied]")).toHaveLength(0);
    expect(background.style.opacity).toBe("0");
    expect(background.style.visibility).toBe("hidden");
  });

  it("does not create one DOM rect per empty grid cell", () => {
    const { container } = render(
      <GridBackground cols={12} containerPadding={[0, 0]} margin={[0, 0]} rowHeight={30} rows={2000} width={1200} />,
    );
    expect(container.querySelectorAll("rect").length).toBeLessThan(16);
    expect(container.querySelector("pattern")).not.toBeNull();
  });

  it("aligns the repeating pattern with the last-column tile projection", () => {
    const { container } = render(
      <GridBackground
        cols={12}
        containerPadding={[2, 2]}
        margin={[2, 2]}
        rowHeight={24}
        rows={10}
        visible
        width={1440}
      />,
    );
    const pattern = container.querySelector("pattern");
    expect(pattern).not.toBeNull();
    const period = Number(pattern?.getAttribute("width"));
    const left = Number(pattern?.getAttribute("x"));
    const expected = calcGridItemPosition({
      x: 11,
      y: 0,
      w: 1,
      h: 1,
      cols: 12,
      containerWidth: 1440,
      rowHeight: 24,
      margin: [2, 2],
      containerPadding: [2, 2],
    });
    expect(left + 11 * period).toBe(expected.left);
    const lastRow = calcGridItemPosition({
      x: 0,
      y: 9,
      w: 1,
      h: 1,
      cols: 12,
      containerWidth: 1440,
      rowHeight: 24.5,
      margin: [2, 2],
      containerPadding: [2, 2],
    });
    const vertical = render(
      <GridBackground
        cols={12}
        containerPadding={[2, 2]}
        margin={[2, 2]}
        rowHeight={24.5}
        rows={10}
        visible
        width={1440}
      />,
    );
    const vPattern = vertical.container.querySelector("pattern");
    const periodY = Number(vPattern?.getAttribute("height"));
    const top = Number(vPattern?.getAttribute("y"));
    expect(top + 9 * periodY).toBe(lastRow.top);
    vertical.unmount();
  });
});
