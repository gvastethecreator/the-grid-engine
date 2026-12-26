import type { CSSProperties } from "react";
import type { HandlePosition } from "../types";

export function getHandlePositionStyles(
  position: HandlePosition | undefined,
  defaultPosition: HandlePosition = "nw",
): CSSProperties {
  const pos = position || defaultPosition;

  if (typeof pos === "string") {
    // 14px clears the resize hit areas, which reach 12px into the tile.
    const presets: Record<string, CSSProperties> = {
      nw: { top: 14, left: 14 },
      n: { top: 14, left: "50%", transform: "translateX(-50%)" },
      ne: { top: 14, right: 14 },
      w: { top: "50%", left: 14, transform: "translateY(-50%)" },
      c: { top: "50%", left: "50%", transform: "translate(-50%, -50%)" },
      e: { top: "50%", right: 14, transform: "translateY(-50%)" },
      sw: { bottom: 14, left: 14 },
      s: { bottom: 14, left: "50%", transform: "translateX(-50%)" },
      se: { bottom: 14, right: 14 },
    };
    return presets[pos] || presets.nw;
  }

  const styles: CSSProperties = {};
  if (pos.x !== undefined) styles.left = typeof pos.x === "number" ? `${pos.x}%` : pos.x;
  if (pos.y !== undefined) styles.top = typeof pos.y === "number" ? `${pos.y}%` : pos.y;
  if (pos.top !== undefined) styles.top = typeof pos.top === "number" ? `${pos.top}px` : pos.top;
  if (pos.left !== undefined)
    styles.left = typeof pos.left === "number" ? `${pos.left}px` : pos.left;
  if (pos.right !== undefined)
    styles.right = typeof pos.right === "number" ? `${pos.right}px` : pos.right;
  if (pos.bottom !== undefined)
    styles.bottom = typeof pos.bottom === "number" ? `${pos.bottom}px` : pos.bottom;

  return styles;
}
