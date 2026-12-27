/**
 * Grid Engine - Grid Background Component
 *
 * SVG-based grid background that aligns with grid cells.
 * Use this to visualize the grid structure behind your layout.
 */

"use client";

import { type CSSProperties, useEffect, useId, useMemo, useState } from "react";
import { resolveAnimationEngine } from "../animation";
import type { AnimationEngine } from "../animation/types";
import type { Layout } from "../types";
import { createGridGeometry } from "../utils/grid-geometry";
import { useEnclosingMotionPolicy } from "./animation-runtime-context";

/** Fade of a background with visibility control (a feedback phase: scaled, kept when reduced). */
const BACKGROUND_FADE_MS = 200;

export interface GridBackgroundProps {
  /** Container width in pixels (required) */
  width: number;
  /** Number of columns (required) */
  cols: number;
  /** Row height in pixels (required) */
  rowHeight: number;
  /** Margin between items [x, y] (default: [10, 10]) */
  margin?: [number, number];
  /** Container padding [x, y] (default: uses margin) */
  containerPadding?: [number, number] | null;
  /** Number of rows to display, or "auto" to calculate from height */
  rows?: number | "auto";
  /** Container height (used when rows="auto") */
  height?: number;
  /** Cell background color */
  color?: string;
  /** Fill under each tile other than the active one while interacting */
  occupiedColor?: string;
  /** Gap fill color (negative space between cells) */
  gapColor?: string;
  /** Padding area color (outside the grid bounds) */
  paddingColor?: string;
  /** Cell border radius */
  borderRadius?: number;
  /** Additional CSS class */
  className?: string;
  /** Additional inline styles */
  style?: CSSProperties;
  /** Show only when interacting (default: false) */
  showOnInteraction?: boolean;
  /** Currently interacting (used with showOnInteraction) */
  isInteracting?: boolean;
  /** Explicit visibility control */
  visible?: boolean;
  /** Active animation engine */
  animationEngine?: AnimationEngine;
  /** Item being dragged or resized: the drop placeholder marks its cells, so none is painted */
  activeItemId?: string | null;
  /** Layout used to highlight occupied cells while interacting */
  occupiedLayout?: Layout;
}

const EMPTY_STYLE: CSSProperties = {};
/** Inset (px) of a tile's occupied fill, so rounded tile corners cover it. */
const OCCUPIED_INSET = 4;

/**
 * Grid background component that renders aligned grid cells
 */
export function GridBackground({
  width,
  cols,
  rowHeight,
  margin = [10, 10],
  containerPadding,
  rows = 10,
  height,
  color = "rgba(255, 255, 255, 0.04)",
  occupiedColor = "rgba(245, 158, 11, 0.26)",
  gapColor = "rgba(255, 255, 255, 0.02)",
  paddingColor = "transparent",
  borderRadius = 4,
  className = "",
  style = EMPTY_STYLE,
  showOnInteraction = false,
  isInteracting = false,
  visible,
  animationEngine = "waapi",
  activeItemId,
  occupiedLayout,
}: GridBackgroundProps) {
  const effectiveAnimationEngine = resolveAnimationEngine(animationEngine);
  const fadeMs =
    useEnclosingMotionPolicy()?.duration("feedback", BACKGROUND_FADE_MS) ?? BACKGROUND_FADE_MS;

  const geometry = useMemo(
    () => createGridGeometry({ cols, width, rowHeight, margin, containerPadding }),
    [cols, width, rowHeight, margin, containerPadding],
  );
  const effectivePadding = geometry.containerPadding;

  // Calculate number of rows
  const targetRowCount = useMemo(() => {
    if (rows === "auto" && height) {
      // Calculate how many rows fit in the given height
      const availableHeight = height - effectivePadding[1] * 2;
      const rowWithMargin = rowHeight + margin[1];
      // Add a buffer so the background extends beyond the visible area.
      // In GSAP mode use a larger buffer to avoid pop-in during deep drags.
      const extraRows = effectiveAnimationEngine === "gsap" ? 12 : 5;
      return Math.max(10, Math.ceil((availableHeight + margin[1]) / rowWithMargin) + extraRows);
    }
    if (typeof rows === "number") return rows;
    return 10;
  }, [rows, height, effectivePadding, margin, rowHeight, effectiveAnimationEngine]);

  const [rowCount, setRowCount] = useState(targetRowCount);
  const patternId = `grid-engine-bg${useId().replace(/:/g, "")}`;

  useEffect(() => {
    setRowCount((prev) => {
      if (effectiveAnimationEngine === "gsap" && isInteracting) {
        return prev;
      }
      return targetRowCount;
    });
  }, [effectiveAnimationEngine, isInteracting, targetRowCount]);

  // Calculate total height
  const totalHeight = rowCount * rowHeight + (rowCount - 1) * margin[1] + effectivePadding[1] * 2;

  const cellMetrics = useMemo(() => {
    const origin = geometry.itemRect({ x: 0, y: 0, w: 1, h: 1 });
    const lastCol = geometry.itemRect({ x: Math.max(0, cols - 1), y: 0, w: 1, h: 1 });
    const lastRow = geometry.itemRect({ x: 0, y: Math.max(0, rowCount - 1), w: 1, h: 1 });
    const periodX =
      cols > 1 ? (lastCol.left - origin.left) / (cols - 1) : origin.width + margin[0];
    const periodY =
      rowCount > 1 ? (lastRow.top - origin.top) / (rowCount - 1) : origin.height + margin[1];
    return {
      origin,
      periodX,
      periodY,
      gridWidth: lastCol.left + lastCol.width - effectivePadding[0],
      gridHeight: lastRow.top + lastRow.height - effectivePadding[1],
    };
  }, [cols, effectivePadding, geometry, margin, rowCount]);

  // One rounded rect per tile, inset so it stays inside a rounded tile (radius up to
  // ~20px) instead of peeking out at its corners; the gaps between a tile's cells are
  // not drawn. The active tile is skipped: the drop placeholder already marks it.
  const occupiedPath = useMemo(() => {
    if (!isInteracting || !occupiedLayout?.length) return null;

    let path = "";
    for (const item of occupiedLayout) {
      if (activeItemId && item.i === activeItemId) continue;
      const x0 = Math.max(0, Math.floor(item.x));
      const x1 = Math.min(cols, Math.ceil(item.x + item.w));
      const y0 = Math.max(0, Math.floor(item.y));
      const y1 = Math.max(y0, Math.ceil(item.y + item.h));
      if (x1 <= x0 || y1 <= y0) continue;
      const rect = geometry.itemRect({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
      const x = rect.left + OCCUPIED_INSET;
      const y = rect.top + OCCUPIED_INSET;
      const w = rect.width - 2 * OCCUPIED_INSET;
      const h = rect.height - 2 * OCCUPIED_INSET;
      if (w <= 0 || h <= 0) continue;
      // SVG arcs clamp rx and ry separately when the rect is not square.
      const rx = Math.max(0, Math.min(borderRadius, w / 2));
      const ry = Math.max(0, Math.min(borderRadius, h / 2));
      path += `M${x + rx},${y}h${w - 2 * rx}a${rx},${ry} 0 0 1 ${rx},${ry}`
        + `v${h - 2 * ry}a${rx},${ry} 0 0 1 ${-rx},${ry}h${2 * rx - w}`
        + `a${rx},${ry} 0 0 1 ${-rx},${-ry}v${2 * ry - h}a${rx},${ry} 0 0 1 ${rx},${-ry}Z`;
    }
    return path || null;
  }, [activeItemId, borderRadius, cols, geometry, isInteracting, occupiedLayout]);

  // Handle visibility based on interaction
  const shouldShow = visible !== undefined ? visible : !showOnInteraction || isInteracting;
  const hasVisibilityControl = visible !== undefined || showOnInteraction;

  const containerStyle: CSSProperties = {
    position: "absolute",
    top: 0,
    left: 0,
    width: "100%",
    height: totalHeight,
    pointerEvents: "none",
    zIndex: 0,
    opacity: shouldShow ? 1 : 0,
    visibility: shouldShow ? "visible" : "hidden",
    transition:
      effectiveAnimationEngine === "gsap"
        ? undefined
        : hasVisibilityControl
          ? `opacity ${fadeMs}ms ease`
          : undefined,
    ...style,
  };

  return (
    <div
      className={`grid-engine-background ${className}`}
      data-animation-engine={effectiveAnimationEngine}
      style={containerStyle}
    >
      <svg
        aria-hidden="true"
        height={totalHeight}
        shapeRendering="crispEdges"
        role="presentation"
        width={width}
      >
        {/* Padding area background (outside grid bounds) */}
        <rect fill={paddingColor} height={totalHeight} width={width} x={0} y={0} />
        {/* Gap area background (between cells inside grid bounds) */}
        <rect
          fill={gapColor}
          height={cellMetrics.gridHeight}
          width={cellMetrics.gridWidth}
          x={effectivePadding[0]}
          y={effectivePadding[1]}
        />
        <defs>
          <pattern
            height={cellMetrics.periodY}
            id={patternId}
            patternUnits="userSpaceOnUse"
            width={cellMetrics.periodX}
            x={cellMetrics.origin.left}
            y={cellMetrics.origin.top}
          >
            <rect
              fill={color}
              height={cellMetrics.origin.height}
              rx={borderRadius}
              ry={borderRadius}
              width={cellMetrics.origin.width}
              x={0}
              y={0}
            />
          </pattern>
        </defs>
        <rect
          fill={`url(#${patternId})`}
          height={cellMetrics.gridHeight}
          width={cellMetrics.gridWidth}
          x={effectivePadding[0]}
          y={effectivePadding[1]}
        />
        {occupiedPath && (
          <path data-occupied="other" d={occupiedPath} fill={occupiedColor} shapeRendering="geometricPrecision" />
        )}
      </svg>
    </div>
  );
}
