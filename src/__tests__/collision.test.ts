/**
 * Tests for collision detection and layout utilities
 */
import { describe, expect, it } from "vitest";
import { resolveGridResize } from "../hooks/grid-layout-resize-model";
import type { Layout, LayoutItem } from "../types";
import {
  adaptiveSwapElements,
  cloneLayout,
  cloneLayoutItem,
  collides,
  compact,
  correctBounds,
  getAllCollisions,
  getBestSwapCandidate,
  getFirstCollision,
  getLayoutItem,
  getOverlapArea,
  getOverlapPercentage,
  hasSameDimensions,
  moveElement,
  evaluateLayoutCandidate,
  resolveMoveElement,
  resolveResizeCollisions,
  resolveResizeOperation,
  sortLayoutItems,
  swapElements,
} from "../utils/collision";

describe("collision utilities", () => {
  describe("cloneLayoutItem", () => {
    it("copies every property without sharing nested arrays", () => {
      const item: LayoutItem = {
        i: "a",
        x: 0,
        y: 0,
        w: 2,
        h: 2,
        minW: 1,
        maxW: 4,
        static: true,
        resizeHandles: ["se"],
      };
      const cloned = cloneLayoutItem(item);

      expect(cloned).toEqual(item);
      expect(cloned).not.toBe(item);
      expect(cloned.resizeHandles).not.toBe(item.resizeHandles);
      cloned.resizeHandles?.push("nw");
      expect(item.resizeHandles).toEqual(["se"]);
    });
  });

  describe("cloneLayout", () => {
    it("creates a deep copy of a layout array", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2 },
        { i: "b", x: 2, y: 0, w: 2, h: 2 },
      ];
      const cloned = cloneLayout(layout);

      expect(cloned).toEqual(layout);
      expect(cloned).not.toBe(layout);
      expect(cloned[0]).not.toBe(layout[0]);
    });

    it("returns empty array for empty layout", () => {
      const cloned = cloneLayout([]);
      expect(cloned).toEqual([]);
    });
  });

  describe("getLayoutItem", () => {
    const layout: Layout = [
      { i: "a", x: 0, y: 0, w: 2, h: 2 },
      { i: "b", x: 2, y: 0, w: 2, h: 2 },
    ];

    it("finds item by id", () => {
      const item = getLayoutItem(layout, "a");
      expect(item?.i).toBe("a");
    });

    it("returns undefined for non-existent id", () => {
      const item = getLayoutItem(layout, "nonexistent");
      expect(item).toBeUndefined();
    });
  });

  describe("sortLayoutItems", () => {
    it("sorts by y then x for vertical compaction", () => {
      const layout: Layout = [
        { i: "c", x: 0, y: 1, w: 1, h: 1 },
        { i: "a", x: 0, y: 0, w: 1, h: 1 },
        { i: "b", x: 1, y: 0, w: 1, h: 1 },
      ];
      const sorted = sortLayoutItems(layout, "vertical");

      expect(sorted.map((i) => i.i)).toEqual(["a", "b", "c"]);
    });

    it("sorts by x then y for horizontal compaction", () => {
      const layout: Layout = [
        { i: "c", x: 1, y: 0, w: 1, h: 1 },
        { i: "a", x: 0, y: 0, w: 1, h: 1 },
        { i: "b", x: 0, y: 1, w: 1, h: 1 },
      ];
      const sorted = sortLayoutItems(layout, "horizontal");

      expect(sorted.map((i) => i.i)).toEqual(["a", "b", "c"]);
    });
  });

  describe("collides", () => {
    it("detects overlapping items", () => {
      const item1: LayoutItem = { i: "a", x: 0, y: 0, w: 2, h: 2 };
      const item2: LayoutItem = { i: "b", x: 1, y: 1, w: 2, h: 2 };

      expect(collides(item1, item2)).toBe(true);
    });

    it("returns false for non-overlapping items", () => {
      const item1: LayoutItem = { i: "a", x: 0, y: 0, w: 2, h: 2 };
      const item2: LayoutItem = { i: "b", x: 3, y: 0, w: 2, h: 2 };

      expect(collides(item1, item2)).toBe(false);
    });

    it("returns false for items touching edges", () => {
      const item1: LayoutItem = { i: "a", x: 0, y: 0, w: 2, h: 2 };
      const item2: LayoutItem = { i: "b", x: 2, y: 0, w: 2, h: 2 };

      expect(collides(item1, item2)).toBe(false);
    });

    it("returns false for same item", () => {
      const item: LayoutItem = { i: "a", x: 0, y: 0, w: 2, h: 2 };

      expect(collides(item, item)).toBe(false);
    });

    it("detects vertical overlap", () => {
      const item1: LayoutItem = { i: "a", x: 0, y: 0, w: 2, h: 3 };
      const item2: LayoutItem = { i: "b", x: 0, y: 2, w: 2, h: 2 };

      expect(collides(item1, item2)).toBe(true);
    });
  });

  describe("getOverlapArea", () => {
    it("calculates overlap area correctly", () => {
      const item1: LayoutItem = { i: "a", x: 0, y: 0, w: 2, h: 2 };
      const item2: LayoutItem = { i: "b", x: 1, y: 1, w: 2, h: 2 };

      // Overlap is 1x1 = 1
      expect(getOverlapArea(item1, item2)).toBe(1);
    });

    it("returns 0 for non-overlapping items", () => {
      const item1: LayoutItem = { i: "a", x: 0, y: 0, w: 2, h: 2 };
      const item2: LayoutItem = { i: "b", x: 3, y: 3, w: 2, h: 2 };

      expect(getOverlapArea(item1, item2)).toBe(0);
    });

    it("calculates full overlap for contained items", () => {
      const item1: LayoutItem = { i: "a", x: 0, y: 0, w: 4, h: 4 };
      const item2: LayoutItem = { i: "b", x: 1, y: 1, w: 2, h: 2 };

      expect(getOverlapArea(item1, item2)).toBe(4);
    });
  });

  describe("getOverlapPercentage", () => {
    it("returns 1.0 for fully overlapping same-size items", () => {
      const item1: LayoutItem = { i: "a", x: 0, y: 0, w: 2, h: 2 };
      const item2: LayoutItem = { i: "b", x: 0, y: 0, w: 2, h: 2 };

      expect(getOverlapPercentage(item1, item2)).toBe(1);
    });

    it("returns 0 for non-overlapping items", () => {
      const item1: LayoutItem = { i: "a", x: 0, y: 0, w: 2, h: 2 };
      const item2: LayoutItem = { i: "b", x: 5, y: 5, w: 2, h: 2 };

      expect(getOverlapPercentage(item1, item2)).toBe(0);
    });

    it("calculates partial overlap correctly", () => {
      const item1: LayoutItem = { i: "a", x: 0, y: 0, w: 2, h: 2 };
      const item2: LayoutItem = { i: "b", x: 1, y: 1, w: 2, h: 2 };

      // Overlap is 1 grid unit, smaller item is 4 units
      expect(getOverlapPercentage(item1, item2)).toBe(0.25);
    });
  });

  describe("hasSameDimensions", () => {
    it("returns true for same-size items", () => {
      const item1: LayoutItem = { i: "a", x: 0, y: 0, w: 2, h: 2 };
      const item2: LayoutItem = { i: "b", x: 5, y: 5, w: 2, h: 2 };

      expect(hasSameDimensions(item1, item2)).toBe(true);
    });

    it("returns false for different width", () => {
      const item1: LayoutItem = { i: "a", x: 0, y: 0, w: 2, h: 2 };
      const item2: LayoutItem = { i: "b", x: 5, y: 5, w: 3, h: 2 };

      expect(hasSameDimensions(item1, item2)).toBe(false);
    });

    it("returns false for different height", () => {
      const item1: LayoutItem = { i: "a", x: 0, y: 0, w: 2, h: 2 };
      const item2: LayoutItem = { i: "b", x: 5, y: 5, w: 2, h: 3 };

      expect(hasSameDimensions(item1, item2)).toBe(false);
    });
  });

  describe("getFirstCollision", () => {
    it("finds the first colliding item", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2 },
        { i: "b", x: 1, y: 1, w: 2, h: 2 },
        { i: "c", x: 5, y: 5, w: 2, h: 2 },
      ];
      const item: LayoutItem = { i: "test", x: 0, y: 0, w: 2, h: 2 };

      const collision = getFirstCollision(layout, item);
      expect(collision?.i).toBe("a");
    });

    it("returns undefined when no collision", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2 },
        { i: "b", x: 3, y: 0, w: 2, h: 2 },
      ];
      const item: LayoutItem = { i: "test", x: 6, y: 6, w: 2, h: 2 };

      const collision = getFirstCollision(layout, item);
      expect(collision).toBeUndefined();
    });
  });

  describe("getAllCollisions", () => {
    it("finds all colliding items", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2 },
        { i: "b", x: 1, y: 1, w: 2, h: 2 },
        { i: "c", x: 5, y: 5, w: 2, h: 2 },
      ];
      const item: LayoutItem = { i: "test", x: 0, y: 0, w: 3, h: 3 };

      const collisions = getAllCollisions(layout, item);
      expect(collisions.map((i) => i.i)).toEqual(["a", "b"]);
    });

    it("returns empty array when no collisions", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2 },
        { i: "b", x: 3, y: 0, w: 2, h: 2 },
      ];
      const item: LayoutItem = { i: "test", x: 10, y: 10, w: 1, h: 1 };

      const collisions = getAllCollisions(layout, item);
      expect(collisions).toEqual([]);
    });
  });

  describe("getBestSwapCandidate", () => {
    it("finds the item with highest overlap percentage", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2 },
        { i: "b", x: 1, y: 0, w: 2, h: 2 },
      ];
      // Item positioned mostly over 'b'
      const item: LayoutItem = { i: "test", x: 1, y: 0, w: 2, h: 2 };

      const candidate = getBestSwapCandidate(layout, item);
      expect(candidate?.i).toBe("b");
    });

    it("ignores static items", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2, static: true },
        { i: "b", x: 3, y: 0, w: 2, h: 2 },
      ];
      const item: LayoutItem = { i: "test", x: 0, y: 0, w: 2, h: 2 };

      const candidate = getBestSwapCandidate(layout, item);
      expect(candidate).toBeUndefined();
    });

    it("returns undefined if overlap is below threshold", () => {
      const layout: Layout = [{ i: "a", x: 0, y: 0, w: 4, h: 4 }];
      // Item barely overlapping
      const item: LayoutItem = { i: "test", x: 3, y: 3, w: 2, h: 2 };

      const candidate = getBestSwapCandidate(layout, item);
      // Overlap is 1/4 = 25%, threshold is typically 50%
      expect(candidate).toBeUndefined();
    });

    it("uses separate enter and exit thresholds for active swap candidate", () => {
      const layout: Layout = [{ i: "a", x: 0, y: 0, w: 4, h: 4 }];
      const item: LayoutItem = { i: "test", x: 3, y: 2, w: 2, h: 2 };

      expect(
        getBestSwapCandidate(layout, item, {
          enterThreshold: 0.6,
          exitThreshold: 0.2,
        }),
      ).toBeUndefined();

      expect(
        getBestSwapCandidate(layout, item, {
          activeCandidateId: "a",
          enterThreshold: 0.6,
          exitThreshold: 0.2,
        })?.i,
      ).toBe("a");
    });
  });

  describe("swapElements", () => {
    it("swaps positions of two items", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2 },
        { i: "b", x: 3, y: 0, w: 2, h: 2 },
      ];

      const newLayout = swapElements(layout, "a", "b");

      expect(getLayoutItem(newLayout, "a")?.x).toBe(3);
      expect(getLayoutItem(newLayout, "b")?.x).toBe(0);
    });

    it("returns original layout if item not found", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2 },
        { i: "b", x: 3, y: 0, w: 2, h: 2 },
      ];

      const newLayout = swapElements(layout, "a", "nonexistent");

      expect(newLayout).toEqual(layout);
    });
  });

  describe("moveElement", () => {
    it("moves an item to a new position", () => {
      const layout: Layout = [{ i: "a", x: 0, y: 0, w: 2, h: 2 }];
      const item = layout[0];

      const newLayout = moveElement(layout, item, 3, 3, true, false, "vertical", 12, false);

      expect(getLayoutItem(newLayout, "a")?.x).toBe(3);
      expect(getLayoutItem(newLayout, "a")?.y).toBe(3);
    });

    it("does not move static items", () => {
      const layout: Layout = [{ i: "a", x: 0, y: 0, w: 2, h: 2, static: true }];
      const item = layout[0];

      const newLayout = moveElement(layout, item, 3, 3, true, false, "vertical", 12, false);

      expect(getLayoutItem(newLayout, "a")?.x).toBe(0);
      expect(getLayoutItem(newLayout, "a")?.y).toBe(0);
    });

    it("respects column bounds", () => {
      const layout: Layout = [{ i: "a", x: 0, y: 0, w: 2, h: 2 }];
      const item = layout[0];

      const newLayout = moveElement(layout, item, 15, 0, true, false, "vertical", 12, false);

      // Should be clamped to cols - w = 12 - 2 = 10
      expect(getLayoutItem(newLayout, "a")?.x).toBe(10);
    });

    it("prevents collision when preventCollision is true", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2 },
        { i: "b", x: 3, y: 0, w: 2, h: 2 },
      ];
      const item = layout[0];

      const newLayout = moveElement(
        layout,
        item,
        3,
        0,
        true,
        true, // preventCollision
        "vertical",
        12,
        false,
      );

      // Should stay in original position
      expect(getLayoutItem(newLayout, "a")?.x).toBe(0);
    });

    it("allows overlap when allowOverlap is true", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2 },
        { i: "b", x: 3, y: 0, w: 2, h: 2 },
      ];
      const item = layout[0];

      const newLayout = moveElement(
        layout,
        item,
        3,
        0,
        true,
        false,
        "vertical",
        12,
        true, // allowOverlap
      );

      // Both items at same position
      expect(getLayoutItem(newLayout, "a")?.x).toBe(3);
      expect(getLayoutItem(newLayout, "b")?.x).toBe(3);
    });
  });

  describe("compact", () => {
    it("compacts items vertically", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 5, w: 2, h: 2 },
        { i: "b", x: 2, y: 10, w: 2, h: 2 }, // Different x so they don't stack
      ];

      const compacted = compact(layout, "vertical", 12);

      // Items should move up to y=0 (no collision since different x)
      expect(getLayoutItem(compacted, "a")?.y).toBe(0);
      expect(getLayoutItem(compacted, "b")?.y).toBe(0);
    });

    it("compacts items horizontally", () => {
      const layout: Layout = [
        { i: "a", x: 5, y: 0, w: 2, h: 2 },
        { i: "b", x: 10, y: 2, w: 2, h: 2 }, // Different y so they don't collide
      ];

      const compacted = compact(layout, "horizontal", 12);

      // Items should move left to x=0 (no collision since different y)
      expect(getLayoutItem(compacted, "a")?.x).toBe(0);
      expect(getLayoutItem(compacted, "b")?.x).toBe(0);
    });

    it("does not move static items", () => {
      const layout: Layout = [{ i: "a", x: 0, y: 5, w: 2, h: 2, static: true }];

      const compacted = compact(layout, "vertical", 12);

      expect(getLayoutItem(compacted, "a")?.y).toBe(5);
    });

    it("returns original layout when compactType is null", () => {
      const layout: Layout = [{ i: "a", x: 0, y: 5, w: 2, h: 2 }];

      const compacted = compact(layout, null, 12);

      expect(getLayoutItem(compacted, "a")?.y).toBe(5);
    });

    it("packs a dense 500-item vertical grid without overlaps or lost ids", () => {
      const layout: Layout = Array.from({ length: 500 }, (_, index) => ({
        h: 1,
        i: `t${index}`,
        w: 1,
        x: index % 12,
        y: Math.floor(index / 12) + (index % 7 === 0 ? 2 : 0),
      }));
      const compacted = compact(layout, "vertical", 12);
      expect(compacted.map((item) => item.i)).toEqual(layout.map((item) => item.i));
      const occupied = new Set<string>();
      for (const item of compacted) {
        expect(item.y).toBeGreaterThanOrEqual(0);
        expect(item.x + item.w).toBeLessThanOrEqual(12);
        for (let x = item.x; x < item.x + item.w; x++) {
          for (let y = item.y; y < item.y + item.h; y++) {
            const cell = `${x},${y}`;
            expect(occupied.has(cell)).toBe(false);
            occupied.add(cell);
          }
        }
      }
    });
  });

  describe("resolveResizeCollisions (squeeze behavior)", () => {
    it("squeezes LEFT neighbor when resizing an item to the left", () => {
      // A(0,0,2,2) | B(2,0,2,2) — user resizes B leftward: B.x=1, B.w=3
      const layout: Layout = [
        { i: "A", x: 0, y: 0, w: 2, h: 2 },
        { i: "B", x: 1, y: 0, w: 3, h: 2 }, // already-moved resized item
      ];
      resolveResizeCollisions(layout, "B", null, 12);
      const a = getLayoutItem(layout, "A");
      expect(a?.w).toBe(1); // shrunk from 2 → 1
      expect(a?.x).toBe(0); // left edge unchanged
      expect(a?.y).toBe(0); // NOT pushed down
    });

    it("squeezes RIGHT neighbor when resizing an item to the right", () => {
      // A(0,0,2,2) | B(2,0,2,2) — user resizes A rightward: A.w=3
      const layout: Layout = [
        { i: "A", x: 0, y: 0, w: 3, h: 2 }, // already-moved resized item
        { i: "B", x: 2, y: 0, w: 2, h: 2 },
      ];
      resolveResizeCollisions(layout, "A", null, 12);
      const b = getLayoutItem(layout, "B");
      expect(b?.x).toBe(3); // pushed right to resized item's edge
      expect(b?.w).toBe(1); // shrunk from 2 → 1
      expect(b?.y).toBe(0); // NOT pushed down
    });

    it("squeezes TOP neighbor when resizing an item upward", () => {
      // A(0,0,2,2) above B(0,2,2,2) — user resizes B upward: B.y=1, B.h=3
      const layout: Layout = [
        { i: "A", x: 0, y: 0, w: 2, h: 2 },
        { i: "B", x: 0, y: 1, w: 2, h: 3 }, // resized upward
      ];
      resolveResizeCollisions(layout, "B", null, 12);
      const a = getLayoutItem(layout, "A");
      expect(a?.h).toBe(1); // shrunk from 2 → 1
      expect(a?.y).toBe(0); // top edge unchanged
    });

    it("squeezes BOTTOM neighbor when resizing an item downward", () => {
      // A(0,0,2,2) above B(0,2,2,2) — user resizes A downward: A.h=3
      const layout: Layout = [
        { i: "A", x: 0, y: 0, w: 2, h: 3 }, // resized downward
        { i: "B", x: 0, y: 2, w: 2, h: 2 },
      ];
      resolveResizeCollisions(layout, "A", null, 12);
      const b = getLayoutItem(layout, "B");
      expect(b?.y).toBe(3); // bottom edge stays at y=4, moved to y=3
      expect(b?.h).toBe(1); // shrunk from 2 → 1
    });

    it("falls back to push when squeeze would violate minW", () => {
      // A(0,0,2,2) | B(2,0,2,2) minW=2 — resizing B leftward: B.x=1
      // squeeze would give A.w=1 which violates minW=2 → push down
      const layout: Layout = [
        { i: "A", x: 0, y: 0, w: 2, h: 2, minW: 2 },
        { i: "B", x: 1, y: 0, w: 3, h: 2 },
      ];
      resolveResizeCollisions(layout, "B", null, 12);
      const a = getLayoutItem(layout, "A");
      expect(a?.w).toBe(2); // width unchanged
      expect(a?.y).toBe(2); // pushed down (below B's bottom)
    });

    it("does not move static items", () => {
      const layout: Layout = [
        { i: "A", x: 0, y: 0, w: 2, h: 2, static: true },
        { i: "B", x: 1, y: 0, w: 3, h: 2 },
      ];
      resolveResizeCollisions(layout, "B", null, 12);
      const a = getLayoutItem(layout, "A");
      expect(a?.w).toBe(2); // unchanged
      expect(a?.x).toBe(0); // unchanged
    });

    it("squeezes multiple neighbors without cascade overlap", () => {
      // Three items in a row: A(0,0,2,2) | B(2,0,2,2) | C(4,0,2,2)
      // Resize B to be huge — squeezes both A and C
      const layout: Layout = [
        { i: "A", x: 0, y: 0, w: 2, h: 2 },
        { i: "B", x: 0, y: 0, w: 6, h: 2 }, // expanded to cover A and C
        { i: "C", x: 4, y: 0, w: 2, h: 2 },
      ];
      resolveResizeCollisions(layout, "B", null, 12);
      const a = getLayoutItem(layout, "A");
      const c = getLayoutItem(layout, "C");
      if (!(a && c)) {
        throw new Error("Expected A and C to exist after collision resolution");
      }
      // A cannot squeeze left (item.x=0 not < resized.x=0) so falls to push
      // C is inside B's right region: newX=6, newW=4+2-6=0 → invalid → push
      // Both pushed below B's bottom y=2
      expect(a?.y).toBeGreaterThanOrEqual(2);
      expect(c?.y).toBeGreaterThanOrEqual(2);
      // They must not overlap each other after resolution
      expect(collides(a, c)).toBe(false);
    });

    it("does not overlap when 2 items both directly collide with the resized item (sibling pile-up)", () => {
      // Resized grows from h=1 to h=5 (rows 0–5).
      // B at y=1 (rows 1–3) and C at y=3 (rows 3–5) both overlap the resized item.
      // Without the fix, both would be pushed to y=5, landing on each other.
      const layout: Layout = [
        { i: "R", x: 0, y: 0, w: 2, h: 5 }, // resized item
        { i: "B", x: 0, y: 1, w: 2, h: 2 }, // directly collides
        { i: "C", x: 0, y: 3, w: 2, h: 2 }, // also directly collides
      ];
      resolveResizeCollisions(layout, "R", null, 12);
      const b = getLayoutItem(layout, "B")!;
      const c = getLayoutItem(layout, "C")!;
      // Both must be below the resized item
      expect(b.y).toBeGreaterThanOrEqual(5);
      expect(c.y).toBeGreaterThanOrEqual(5);
      // They must NOT overlap each other
      expect(collides(b, c)).toBe(false);
    });

    it("does not overlap when 3+ items all directly collide with the resized item", () => {
      // Resized: (0,0,2,7) — swallows B(y=1), C(y=3), D(y=5)
      const layout: Layout = [
        { i: "R", x: 0, y: 0, w: 2, h: 7 },
        { i: "B", x: 0, y: 1, w: 2, h: 2 },
        { i: "C", x: 0, y: 3, w: 2, h: 2 },
        { i: "D", x: 0, y: 5, w: 2, h: 2 },
      ];
      resolveResizeCollisions(layout, "R", null, 12);
      const b = getLayoutItem(layout, "B")!;
      const c = getLayoutItem(layout, "C")!;
      const d = getLayoutItem(layout, "D")!;
      // All must land below the resized item without overlapping each other
      expect(b.y).toBeGreaterThanOrEqual(7);
      expect(c.y).toBeGreaterThanOrEqual(7);
      expect(d.y).toBeGreaterThanOrEqual(7);
      expect(collides(b, c)).toBe(false);
      expect(collides(b, d)).toBe(false);
      expect(collides(c, d)).toBe(false);
    });

    it("does not overlap siblings when resized item expands right (horizontal compact)", () => {
      // Resized: (0,0,5,2) horizontal — B(2,0) and C(4,0) both collide
      const layout: Layout = [
        { i: "R", x: 0, y: 0, w: 5, h: 2 },
        { i: "B", x: 2, y: 0, w: 2, h: 2 },
        { i: "C", x: 4, y: 0, w: 2, h: 2 },
      ];
      resolveResizeCollisions(layout, "R", "horizontal", 12);
      const b = getLayoutItem(layout, "B")!;
      const c = getLayoutItem(layout, "C")!;
      expect(b.x).toBeGreaterThanOrEqual(5);
      expect(c.x).toBeGreaterThanOrEqual(5);
      expect(collides(b, c)).toBe(false);
    });
  }); // describe: resolveResizeCollisions

  describe("deep cascade: pushed items push their downstream neighbours", () => {
    it("cascades 3 levels deep (B pushed by resize → C pushed by B → D pushed by C)", () => {
      // Resized grows to h=3, directly pushing B.
      // C is NOT a direct collider of resized, but C is directly below B.
      // D is NOT a direct collider of resized, but D is directly below C.
      // Expected final order (no overlaps): B → C → D stacked below resized.
      const layout: Layout = [
        { i: "R", x: 0, y: 0, w: 2, h: 3 }, // resized
        { i: "B", x: 0, y: 1, w: 2, h: 2 }, // direct collider → pushed to y≥3
        { i: "C", x: 0, y: 3, w: 2, h: 2 }, // pushed by B
        { i: "D", x: 0, y: 5, w: 2, h: 2 }, // pushed by C
      ];
      resolveResizeCollisions(layout, "R", null, 12);
      const b = getLayoutItem(layout, "B")!;
      const c = getLayoutItem(layout, "C")!;
      const d = getLayoutItem(layout, "D")!;
      expect(b.y).toBeGreaterThanOrEqual(3);
      expect(collides(b, c)).toBe(false);
      expect(collides(b, d)).toBe(false);
      expect(collides(c, d)).toBe(false);
    });

    it("no overlap when a pushed item has multiple direct collisions in its new position", () => {
      // Resized pushes B to y=5. At y=5 both C and D are sitting.
      // Without deep-cascade fix both C and D land at B.y+B.h=7 → overlap.
      const layout: Layout = [
        { i: "R", x: 0, y: 0, w: 2, h: 5 }, // resized
        { i: "B", x: 0, y: 1, w: 2, h: 2 }, // direct collider → pushed to y=5
        { i: "C", x: 0, y: 5, w: 2, h: 2 }, // NOT direct collider; directly hit by B
        { i: "D", x: 0, y: 6, w: 2, h: 1 }, // also hit by B after its move
      ];
      resolveResizeCollisions(layout, "R", null, 12);
      const b = getLayoutItem(layout, "B")!;
      const c = getLayoutItem(layout, "C")!;
      const d = getLayoutItem(layout, "D")!;
      expect(b.y).toBeGreaterThanOrEqual(5);
      expect(collides(b, c)).toBe(false);
      expect(collides(b, d)).toBe(false);
      expect(collides(c, d)).toBe(false);
    });

    it("no overlap for a 4-item vertical chain pushed by resize", () => {
      // R grows to h=2, touching B which cascades into C, C into D, D into E.
      const layout: Layout = [
        { i: "R", x: 0, y: 0, w: 2, h: 2 },
        { i: "B", x: 0, y: 1, w: 2, h: 2 },
        { i: "C", x: 0, y: 3, w: 2, h: 2 },
        { i: "D", x: 0, y: 5, w: 2, h: 2 },
        { i: "E", x: 0, y: 7, w: 2, h: 2 },
      ];
      resolveResizeCollisions(layout, "R", null, 12);
      const items = ["B", "C", "D", "E"].map((id) => getLayoutItem(layout, id)!);
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          expect(collides(items[i], items[j])).toBe(false);
        }
      }
    });
  }); // describe: deep cascade

  describe("adaptiveSwapElements", () => {
    it("swaps both position and dimensions between two same-size items", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2 },
        { i: "b", x: 4, y: 0, w: 2, h: 2 },
      ];
      const result = adaptiveSwapElements(layout, "a", "b");
      const a = getLayoutItem(result, "a")!;
      const b = getLayoutItem(result, "b")!;
      expect(a).toMatchObject({ x: 4, y: 0, w: 2, h: 2 });
      expect(b).toMatchObject({ x: 0, y: 0, w: 2, h: 2 });
    });

    it("swaps both position and dimensions between two different-size items", () => {
      // item A is 2×5, item B is 2×2 in different positions
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 5 },
        { i: "b", x: 4, y: 0, w: 2, h: 2 },
      ];
      const result = adaptiveSwapElements(layout, "a", "b");
      const a = getLayoutItem(result, "a")!;
      const b = getLayoutItem(result, "b")!;
      // A takes B's full bounding box
      expect(a).toMatchObject({ x: 4, y: 0, w: 2, h: 2 });
      // B takes A's full bounding box
      expect(b).toMatchObject({ x: 0, y: 0, w: 2, h: 5 });
    });

    it("does not mutate the original layout", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2 },
        { i: "b", x: 4, y: 0, w: 3, h: 3 },
      ];
      const original = JSON.parse(JSON.stringify(layout));
      adaptiveSwapElements(layout, "a", "b");
      expect(layout[0]).toMatchObject(original[0]);
      expect(layout[1]).toMatchObject(original[1]);
    });

    it("returns original layout if one item does not exist", () => {
      const layout: Layout = [{ i: "a", x: 0, y: 0, w: 2, h: 2 }];
      const result = adaptiveSwapElements(layout, "a", "nonexistent");
      expect(result).toEqual(layout);
    });

    it("returns original layout if either item is static", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 2, static: true },
        { i: "b", x: 4, y: 0, w: 2, h: 2 },
      ];
      const result = adaptiveSwapElements(layout, "a", "b");
      expect(result).toEqual(layout);
    });

    it("returns original layout if swap would violate minW of item1", () => {
      // item1 has minW: 3 but would receive item2.w = 1 => refuse
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 4, h: 2, minW: 3 },
        { i: "b", x: 6, y: 0, w: 1, h: 2 },
      ];
      const result = adaptiveSwapElements(layout, "a", "b");
      expect(result).toEqual(layout);
    });

    it("returns original layout if swap would violate minH of item2", () => {
      // item2 has minH: 3 but would receive item1.h = 1 => refuse
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 2, h: 1 },
        { i: "b", x: 4, y: 0, w: 2, h: 4, minH: 3 },
      ];
      const result = adaptiveSwapElements(layout, "a", "b");
      expect(result).toEqual(layout);
    });

    it("returns original layout if swap would violate maxW of item2", () => {
      // item2 maxW: 2, but would receive item1.w = 5 => refuse
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 5, h: 2 },
        { i: "b", x: 6, y: 0, w: 2, h: 2, maxW: 2 },
      ];
      const result = adaptiveSwapElements(layout, "a", "b");
      expect(result).toEqual(layout);
    });

    it("allows swap when dimensions are within all constraints", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 3, h: 2, minW: 2, maxW: 5 },
        { i: "b", x: 5, y: 0, w: 4, h: 2, minW: 2, maxW: 5 },
      ];
      const result = adaptiveSwapElements(layout, "a", "b");
      const a = getLayoutItem(result, "a")!;
      const b = getLayoutItem(result, "b")!;
      expect(a).toMatchObject({ x: 5, w: 4 });
      expect(b).toMatchObject({ x: 0, w: 3 });
    });
  }); // adaptiveSwapElements

  describe("correctBounds", () => {
    it("clamps item width that exceeds the number of columns", () => {
      const layout: Layout = [{ i: "a", x: 0, y: 0, w: 15, h: 2 }];
      const result = correctBounds(layout, 12);
      expect(result[0].w).toBeLessThanOrEqual(12);
      expect(result[0].x).toBeGreaterThanOrEqual(0);
    });

    it("does not mutate the original layout when clamping width", () => {
      const layout: Layout = [{ i: "a", x: 0, y: 0, w: 15, h: 2 }];
      correctBounds(layout, 12);
      expect(layout[0].w).toBe(15);
    });

    it("corrects negative x position", () => {
      const layout: Layout = [{ i: "a", x: -2, y: 0, w: 3, h: 2 }];
      const result = correctBounds(layout, 12);
      expect(result[0].x).toBe(0);
    });

    it("corrects negative y position", () => {
      const layout: Layout = [{ i: "a", x: 0, y: -3, w: 3, h: 2 }];
      const result = correctBounds(layout, 12);
      expect(result[0].y).toBe(0);
    });
  }); // correctBounds

  describe("compactItemHorizontal same-column safety", () => {
    it("resolves two items at the same x position after horizontal compact", () => {
      // Both items start at x=3. Without the safety net, compact places them
      // both at x=0 (the first leftward slot) and they overlap.
      const layout: Layout = [
        { i: "a", x: 3, y: 0, w: 2, h: 2 },
        { i: "b", x: 3, y: 0, w: 2, h: 2 },
      ];
      const result = compact(layout, "horizontal", 12);
      const a = getLayoutItem(result, "a")!;
      const b = getLayoutItem(result, "b")!;
      expect(collides(a, b)).toBe(false);
    });

    it("still packs items as far left as possible when no y overlap", () => {
      const layout: Layout = [
        { i: "a", x: 5, y: 0, w: 2, h: 2 },
        { i: "b", x: 5, y: 3, w: 2, h: 2 }, // different y row — no overlap
      ];
      const result = compact(layout, "horizontal", 12);
      const a = getLayoutItem(result, "a")!;
      const b = getLayoutItem(result, "b")!;
      expect(a.x).toBe(0);
      expect(b.x).toBe(0);
      expect(collides(a, b)).toBe(false);
    });

    it("places a third 1x1 tile on the next row in a two-column grid", () => {
      const input: Layout = ["a", "b", "c"].map((i) => ({ i, x: 0, y: 0, w: 1, h: 1 }));
      const snapshot = cloneLayout(input);
      const result = compact(input, "horizontal", 2);
      const positions = result.map((item) => `${item.i}:${item.x},${item.y}`).sort();

      expect(new Set(result.map((item) => `${item.x},${item.y}`)).size).toBe(3);
      expect(result.every((item) => item.x >= 0 && item.x + item.w <= 2)).toBe(true);
      expect(collectOverlapCount(result)).toBe(0);
      expect(result.map((item) => item.i)).toEqual(["a", "b", "c"]);
      expect(input).toEqual(snapshot);
      expect(compact(input, "horizontal", 2).map((item) => `${item.i}:${item.x},${item.y}`).sort()).toEqual(
        positions,
      );
    });

    it("does not reuse a static cell on the next row", () => {
      const input: Layout = [
        { i: "a", x: 0, y: 0, w: 1, h: 1 },
        { i: "b", x: 0, y: 0, w: 1, h: 1 },
        { i: "c", x: 0, y: 0, w: 1, h: 1 },
        { i: "block", x: 0, y: 1, w: 1, h: 1, static: true },
      ];
      const snapshot = cloneLayout(input);
      const result = compact(input, "horizontal", 2);
      const block = getLayoutItem(result, "block")!;
      const moving = result.filter((item) => !item.static);

      expect(block).toMatchObject({ x: 0, y: 1, w: 1, h: 1, static: true });
      expect(new Set(result.map((item) => `${item.x},${item.y}`)).size).toBe(4);
      expect(collectOverlapCount(result)).toBe(0);
      expect(moving.every((item) => item.w === 1 && item.h === 1)).toBe(true);
      expect(input).toEqual(snapshot);
    });
  }); // compactItemHorizontal same-column safety

  describe("moveElement static collision", () => {
    it("pushes the dragged item away from a static instead of overlapping it", () => {
      // S is static at (2,0,2,2). Drag A (1×1) directly onto S.
      // Before fix: movedIds guard prevented A from being moved → A overlapped S.
      // After fix: A is pushed to a non-overlapping position.
      const layout: Layout = [
        { i: "S", x: 2, y: 0, w: 2, h: 2, static: true },
        { i: "A", x: 0, y: 0, w: 1, h: 1 },
      ];
      const result = moveElement(
        layout,
        getLayoutItem(layout, "A")!,
        2,
        0, // drag A onto S's position
        true,
        false,
        null,
        12,
        false,
      );
      const a = getLayoutItem(result, "A")!;
      const s = getLayoutItem(result, "S")!;
      expect(collides(a, s)).toBe(false);
    });

    it("does not alter the static item position", () => {
      const layout: Layout = [
        { i: "S", x: 2, y: 0, w: 2, h: 2, static: true },
        { i: "A", x: 0, y: 0, w: 1, h: 1 },
      ];
      const result = moveElement(
        layout,
        getLayoutItem(layout, "A")!,
        2,
        0,
        true,
        false,
        null,
        12,
        false,
      );
      const s = getLayoutItem(result, "S")!;
      expect(s).toMatchObject({ x: 2, y: 0, w: 2, h: 2 });
    });

    it("respects maxPushItems budget when cascading collisions", () => {
      const layout: Layout = [
        { i: "A", x: 0, y: 0, w: 1, h: 1 },
        { i: "B", x: 0, y: 1, w: 1, h: 1 },
        { i: "C", x: 0, y: 2, w: 1, h: 1 },
      ];

      const limited = moveElement(
        layout,
        getLayoutItem(layout, "A")!,
        0,
        1,
        true,
        false,
        null,
        12,
        false,
        { maxPushItems: 1 },
      );

      const unlimited = moveElement(
        layout,
        getLayoutItem(layout, "A")!,
        0,
        1,
        true,
        false,
        null,
        12,
        false,
        { maxPushItems: 10 },
      );

      const initialB = getLayoutItem(layout, "B")!;
      const initialC = getLayoutItem(layout, "C")!;

      const limitedB = getLayoutItem(limited, "B")!;
      const limitedC = getLayoutItem(limited, "C")!;
      const unlimitedB = getLayoutItem(unlimited, "B")!;
      const unlimitedC = getLayoutItem(unlimited, "C")!;

      const limitedMovedCount =
        Number(limitedB.x !== initialB.x || limitedB.y !== initialB.y) +
        Number(limitedC.x !== initialC.x || limitedC.y !== initialC.y);
      const unlimitedMovedCount =
        Number(unlimitedB.x !== initialB.x || unlimitedB.y !== initialB.y) +
        Number(unlimitedC.x !== initialC.x || unlimitedC.y !== initialC.y);

      expect(limitedMovedCount).toBeLessThanOrEqual(1);
      expect(unlimitedMovedCount).toBeGreaterThanOrEqual(limitedMovedCount);
    });

    it("respects maxIterations budget in resize collision resolution", () => {
      const layout: Layout = [
        { i: "R", x: 0, y: 0, w: 2, h: 4 },
        { i: "B", x: 0, y: 1, w: 2, h: 2 },
        { i: "C", x: 0, y: 3, w: 2, h: 2 },
      ];

      resolveResizeCollisions(layout, "R", null, 12, { maxIterations: 1, maxPushItems: 1 });

      const b = getLayoutItem(layout, "B")!;
      const c = getLayoutItem(layout, "C")!;
      expect(collides(b, c)).toBe(true);
    });

    it("rejects an exhausted push cascade instead of returning it as success", () => {
      const layout: Layout = [
        { i: "moving", x: 1, y: 0, w: 1, h: 1 },
        ...Array.from({ length: 10 }, (_, n) => ({
          i: "t" + n,
          x: 0,
          y: n,
          w: 1,
          h: 1,
        })),
      ];
      const snapshot = cloneLayout(layout);

      const rejected = resolveMoveElement(
        layout,
        getLayoutItem(layout, "moving")!,
        0,
        0,
        true,
        false,
        null,
        2,
        false,
        { maxPushItems: 5, maxIterations: 50 },
      );

      expect(rejected.status).toBe("rejected");
      expect(rejected.reason).toBe("incomplete");
      expect(rejected.unresolvedIds.length).toBeGreaterThan(0);
      expect(rejected.changedIds).toEqual([]);
      expect(layout).toEqual(snapshot);
      expect(collectOverlapCount(rejected.layout)).toBe(0);

      const completed = resolveMoveElement(
        layout,
        getLayoutItem(layout, "moving")!,
        0,
        0,
        true,
        false,
        null,
        2,
        false,
        { maxPushItems: 50, maxIterations: 50 },
      );
      expect(completed.status).toBe("applied");
      expect(completed.changedIds.includes("moving")).toBe(true);
      expect(completed.changedIds.length).toBeGreaterThan(1);
      expect(collectOverlapCount(completed.layout)).toBe(0);
    });

    it("does not mutate nested resize handles on the input snapshot", () => {
      const layout: Layout = [
        { i: "A", x: 0, y: 0, w: 1, h: 1, resizeHandles: ["se"] },
        { i: "B", x: 0, y: 1, w: 1, h: 1, resizeHandles: ["e"] },
      ];
      const originalHandles = layout.map((item) => item.resizeHandles);
      resolveMoveElement(layout, layout[0]!, 0, 1, true, false, null, 12, false);
      expect(layout[0]!.resizeHandles).toBe(originalHandles[0]);
      expect(layout[0]!.resizeHandles).toEqual(["se"]);
    });
  }); // moveElement static collision

  describe("accepted resize results", () => {
    it("previews a stretch without separating unrelated layers", () => {
      const layers = [
        { i: "u", x: 0, y: 0, w: 2, h: 2 },
        { i: "o", x: 1, y: 1, w: 2, h: 2 },
      ];
      const target = { x: 4, y: 0, w: 2, h: 2 };
      const result = resolveGridResize({
        phase: "frame",
        policy: { cols: 8, maxRows: 4, compactType: null, collisionMode: "push", resizeNeighbors: "shrink" },
        originalLayout: [...layers, { i: "c", x: 4, y: 0, w: 1, h: 1 }],
        itemId: "c",
        target,
      });
      expect(result).toMatchObject({
        status: "applied", changedIds: ["c"], layout: [...layers, { i: "c", ...target }],
      });
    });

    it("commits a resize without pulling an unrelated tile inside the grid", () => {
      const overflow = { i: "a", x: 7, y: 0, w: 3, h: 2 };
      const target = { x: 4, y: 2, w: 2, h: 2 };
      const result = resolveGridResize({
        phase: "stop",
        policy: { cols: 8, maxRows: 4, compactType: null, collisionMode: "push", resizeNeighbors: "shrink" },
        originalLayout: [overflow, { i: "c", x: 4, y: 3, w: 1, h: 1 }],
        itemId: "c",
        lastValidDraft: null,
        target,
      });
      expect(result).toMatchObject({
        status: "applied", changedIds: ["c"], layout: [overflow, { i: "c", ...target }],
      });
    });

    it("keeps a valid resize preview and rejects an exhausted cascade", () => {
      const layout: Layout = [
        { i: "R", x: 0, y: 0, w: 2, h: 1 },
        { i: "B", x: 0, y: 1, w: 2, h: 2 },
        { i: "C", x: 0, y: 3, w: 2, h: 2 },
      ];
      const snapshot = cloneLayout(layout);

      const exhausted = resolveResizeOperation({
        originalLayout: layout,
        itemId: "R",
        w: 2,
        h: 4,
        x: 0,
        y: 0,
        cols: 12,
        compactType: null,
        allowOverlap: false,
        maxIterations: 1,
        maxPushItems: 1,
      });
      expect(exhausted.status).toBe("rejected");
      expect(exhausted.reason).toBe("incomplete");
      expect(layout).toEqual(snapshot);

      const completed = resolveResizeOperation({
        originalLayout: layout,
        itemId: "R",
        w: 2,
        h: 4,
        x: 0,
        y: 0,
        cols: 12,
        compactType: null,
        allowOverlap: false,
        maxIterations: 50,
        maxPushItems: 50,
      });
      expect(completed.status).toBe("applied");
      expect(collectOverlapCount(completed.layout)).toBe(0);
      expect(getLayoutItem(completed.layout, "R")).toMatchObject({ w: 2, h: 4 });
      expect(getLayoutItem(layout, "B")).toMatchObject({ x: 0, y: 1, w: 2, h: 2 });
    });

    it("rejects a resize that would push a neighbor past maxRows", () => {
      const layout: Layout = [
        { i: "a", x: 0, y: 0, w: 1, h: 1 },
        { i: "b", x: 0, y: 1, w: 1, h: 1 },
      ];
      const result = resolveResizeOperation({
        originalLayout: layout,
        itemId: "a",
        w: 1,
        h: 2,
        x: 0,
        y: 0,
        cols: 2,
        compactType: null,
        allowOverlap: false,
        maxRows: 2,
      });
      expect(result.status).toBe("rejected");
      for (const item of result.layout) {
        expect(item.y + item.h).toBeLessThanOrEqual(2);
      }
      expect(getLayoutItem(result.layout, "a")).toMatchObject({ w: 1, h: 1, x: 0, y: 0 });
      expect(getLayoutItem(result.layout, "b")).toMatchObject({ w: 1, h: 1, x: 0, y: 1 });
    });

    it("preserves stacked rows when resizing with overlap enabled", () => {
      const result = resolveResizeOperation({
        originalLayout: [
          { i: "a", x: 0, y: 2, w: 1, h: 1 },
          { i: "b", x: 1, y: 2, w: 1, h: 1 },
        ],
        itemId: "a", x: 0, y: 2, w: 2, h: 1, cols: 2,
        compactType: "vertical", allowOverlap: true,
      });
      expect(result.layout).toMatchObject([{ i: "a", y: 2, w: 2 }, { i: "b", y: 2 }]);
    });

    it("does not shrink a resize below minW to fit remaining columns", () => {
      const layout: Layout = [{ i: "a", x: 0, y: 0, w: 2, h: 1, minW: 2 }];
      const result = resolveResizeOperation({
        originalLayout: layout,
        itemId: "a",
        w: 1,
        h: 1,
        x: 3,
        y: 0,
        cols: 4,
        compactType: null,
        allowOverlap: false,
      });
      const accepted = result.status === "applied" ? result.layout : layout;
      for (const item of accepted) {
        expect(item.w).toBeGreaterThanOrEqual(item.minW ?? 1);
      }
      expect(getLayoutItem(accepted, "a")?.w).not.toBe(1);
      if (result.status === "applied") {
        expect(getLayoutItem(result.layout, "a")).toMatchObject({ w: 2, h: 1 });
      } else {
        expect(result.status).toBe("rejected");
        expect(getLayoutItem(result.layout, "a")).toMatchObject({ x: 0, y: 0, w: 2, h: 1 });
      }
    });
  });

  describe("accepted-result validation", () => {
    it("rejects duplicate IDs and non-finite coordinates", () => {
      const start: Layout = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];
      const duplicate = evaluateLayoutCandidate(start, [
        { i: "dup", x: 0, y: 0, w: 1, h: 1 },
        { i: "dup", x: 2, y: 0, w: 1, h: 1 },
      ]);
      expect(duplicate.status).toBe("rejected");
      expect(duplicate.layout).toEqual(start);

      const nanSnapshot = evaluateLayoutCandidate(start, [
        { i: "nan", x: Number.NaN, y: 0, w: 1, h: 1 },
      ]);
      expect(nanSnapshot.status).toBe("rejected");
      expect(Number.isNaN(nanSnapshot.layout[0]?.x)).toBe(false);
    });

    it("rejects occupancy overlap when overlap is disabled", () => {
      const start: Layout = [{ i: "a", x: 0, y: 0, w: 1, h: 1 }];
      const result = evaluateLayoutCandidate(start, [
        { i: "a", x: 0, y: 0, w: 1, h: 1 },
        { i: "b", x: 0, y: 0, w: 1, h: 1 },
      ]);
      expect(result.status).toBe("rejected");
      expect(collectOverlapCount(result.layout)).toBe(0);
    });
  });
}); // collision utilities

function collectOverlapCount(layout: Layout): number {
  let count = 0;
  for (let i = 0; i < layout.length; i++) {
    for (let j = i + 1; j < layout.length; j++) {
      if (collides(layout[i]!, layout[j]!)) count += 1;
    }
  }
  return count;
}
