/**
 * Layout Manager Hook
 *
 * Provides utilities for dynamic layout manipulation:
 * - Add items with auto-positioning
 * - Remove items with optional compaction
 * - Update item properties
 */

import { useCallback, useMemo } from "react";
import type { CompactType, Layout, LayoutInput, LayoutItem } from "../types";
import {
  insertLayoutItem,
  removeLayoutItem,
  setItemLayer,
  type NewLayoutItem,
} from "../utils/layout-transfer";

export interface UseLayoutManagerOptions {
  /** Number of columns in the grid */
  cols: number;
  /** Compaction type for auto-positioning */
  compactType?: CompactType;
  /** Compact layout after remove (default: true) */
  compactOnRemove?: boolean;
}

export interface UseLayoutManagerResult {
  /** Add an item to the layout */
  addItem: (item: Partial<LayoutItem> & Pick<LayoutItem, "i" | "w" | "h">) => Layout;
  /** Remove an item from the layout */
  removeItem: (itemId: string) => Layout;
  /** Update an item's properties */
  updateItem: (itemId: string, updates: Partial<Omit<LayoutItem, "i">>) => Layout;
  /** Bring item to front (set highest z-index) */
  bringToFront: (itemId: string) => Layout;
  /** Send item to back (set lowest z-index) */
  sendToBack: (itemId: string) => Layout;
}

/**
 * Thin hook over `insertLayoutItem`, `removeLayoutItem` and `setItemLayer` from
 * `the-grid-engine/core`. Prefer those pure functions outside React.
 *
 * @example
 * ```tsx
 * const { addItem, removeItem, updateItem } = useLayoutManager(layout, {
 *   cols: 12,
 *   compactType: "vertical"
 * });
 *
 * // Add new item
 * const newLayout = addItem({ i: "new-id", w: 2, h: 2 });
 * setLayout(newLayout);
 *
 * // Remove item
 * const afterRemove = removeItem("item-id");
 * setLayout(afterRemove);
 * ```
 */
export function useLayoutManager(
  layout: LayoutInput,
  options: UseLayoutManagerOptions,
): UseLayoutManagerResult {
  const { cols, compactType = "vertical", compactOnRemove = true } = options;
  const policy = useMemo(
    () => ({ cols, compactType, collisionMode: "push" as const }),
    [cols, compactType],
  );

  const addItem = useCallback(
    (item: NewLayoutItem): Layout => insertLayoutItem(policy, layout, item).layout,
    [layout, policy],
  );

  const removeItem = useCallback(
    (itemId: string): Layout => removeLayoutItem(layout, itemId, compactOnRemove ? policy : undefined),
    [layout, policy, compactOnRemove],
  );

  const updateItem = useCallback(
    (itemId: string, updates: Partial<Omit<LayoutItem, "i">>): Layout =>
      layout.map((item) => (item.i === itemId ? { ...item, ...updates } : item)),
    [layout],
  );

  const bringToFront = useCallback(
    (itemId: string): Layout => setItemLayer(layout, itemId, "front"),
    [layout],
  );

  const sendToBack = useCallback(
    (itemId: string): Layout => setItemLayer(layout, itemId, "back"),
    [layout],
  );

  return { addItem, removeItem, updateItem, bringToFront, sendToBack };
}
