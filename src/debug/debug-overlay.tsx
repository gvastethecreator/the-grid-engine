/**
 * Grid Engine - Debug Overlay Component
 *
 * Visual debug overlay for the grid showing coordinates, collisions, and state.
 */

"use client";

import React, { type CSSProperties, useMemo } from "react";
import type { Layout, LayoutItem } from "../types";
import { createGridGeometry } from "../utils/grid-geometry";
import { useGridDebug } from "./debug-context";

export interface GridDebugOverlayProps {
  /** Container width */
  width: number;
  /** Number of columns */
  cols: number;
  /** Row height */
  rowHeight: number;
  /** Margin between items */
  margin: [number, number];
  /** Container padding */
  containerPadding: [number, number];
  /** Current layout */
  layout: Layout;
  /** Number of visible rows (for grid lines) */
  rows?: number;
  /** Active collisions to highlight */
  collisions?: LayoutItem[];
  /** Currently dragging item (or just its ID) */
  draggingItem?: LayoutItem | null;
  /** Currently resizing item (or just its ID) */
  resizingItem?: LayoutItem | null;
  /** Currently dragging item ID (alternative to draggingItem) */
  draggingId?: string | null;
  /** Currently resizing item ID (alternative to resizingItem) */
  resizingId?: string | null;
  /** Hide grid lines (useful if another grid background is active) */
  hideGridLines?: boolean;
  /** Additional class name */
  className?: string;
  /** Additional styles */
  style?: CSSProperties;
}

const EMPTY_COLLISIONS: LayoutItem[] = [];
const EMPTY_STYLE: CSSProperties = {};

/**
 * Debug overlay component
 */
export function GridDebugOverlay({
  width,
  cols,
  rowHeight,
  margin,
  containerPadding,
  layout,
  rows = 10,
  collisions = EMPTY_COLLISIONS,
  draggingItem,
  resizingItem,
  draggingId: propDraggingId,
  resizingId: propResizingId,
  hideGridLines = false,
  className = "",
  style = EMPTY_STYLE,
}: GridDebugOverlayProps) {
  // Use props or extract from items
  const draggingId = propDraggingId ?? draggingItem?.i ?? null;
  const resizingId = propResizingId ?? resizingItem?.i ?? null;

  // Debug context - returns noop when not in provider
  const debugContext = useGridDebug();

  const config = debugContext.config.enabled
    ? debugContext.config
    : {
        enabled: true,
        showGridLines: true,
        showItemBounds: true,
        showCoordinates: false,
        colors: {
          gridLines: "rgba(59, 130, 246, 0.1)",
          itemBounds: "rgba(34, 197, 94, 0.3)",
          collision: "rgba(239, 68, 68, 0.3)",
          placeholder: "rgba(59, 130, 246, 0.3)",
          dragging: "rgba(251, 191, 36, 0.3)",
          resizing: "rgba(168, 85, 247, 0.3)",
          static: "rgba(107, 114, 128, 0.3)",
        },
      };

  const geometry = useMemo(
    () => createGridGeometry({ cols, width, rowHeight, margin, containerPadding }),
    [cols, width, rowHeight, margin, containerPadding],
  );

  // Calculate container height
  const maxY = Math.max(rows, ...layout.map((item) => item.y + item.h));
  const containerHeight = geometry.containerHeight([{ x: 0, y: 0, w: 1, h: maxY }]);

  // Generate grid lines
  const gridLines = useMemo(() => {
    if (!config.showGridLines || hideGridLines) return null;

    const lines: React.ReactElement[] = [];

    // Vertical lines (columns)
    for (let i = 0; i < cols; i++) {
      // Calculate exact pixel position matching GridItem logic (including rounding)
      const itemPos = geometry.itemRect({ x: i, y: 0, w: 1, h: 1 });

      // Draw column background to visualize the gap clearly
      lines.push(
        <rect
          fill={config.colors.gridLines}
          height={containerHeight}
          key={`column-${itemPos.left}-${itemPos.width}`}
          opacity={0.1}
          width={itemPos.width}
          x={itemPos.left}
          y={0}
        />,
      );

      // Draw center line
      lines.push(
        <line
          key={`column-center-${itemPos.left + itemPos.width / 2}`}
          opacity={0.3}
          stroke={config.colors.gridLines}
          strokeDasharray="2 2"
          strokeWidth={1}
          x1={itemPos.left + itemPos.width / 2}
          x2={itemPos.left + itemPos.width / 2}
          y1={0}
          y2={containerHeight}
        />,
      );
    }

    // Horizontal lines (rows)
    for (let i = 0; i < maxY; i++) {
      const rowPos = geometry.itemRect({ x: 0, y: i, w: 1, h: 1 });

      // Draw row background to visualize the gap clearly
      lines.push(
        <rect
          fill={config.colors.gridLines}
          height={rowPos.height}
          key={`row-${rowPos.top}-${rowPos.height}`}
          opacity={0.1}
          width={width}
          x={0}
          y={rowPos.top}
        />,
      );

      // Draw center line
      lines.push(
        <line
          key={`row-center-${rowPos.top + rowPos.height / 2}`}
          opacity={0.3}
          stroke={config.colors.gridLines}
          strokeDasharray="2 2"
          strokeWidth={1}
          x1={0}
          x2={width}
          y1={rowPos.top + rowPos.height / 2}
          y2={rowPos.top + rowPos.height / 2}
        />,
      );
    }

    return lines;
  }, [
    config.showGridLines,
    config.colors.gridLines,
    cols,
    containerHeight,
    geometry,
    maxY,
    width,
  ]);

  // Generate item overlays
  const itemOverlays = useMemo(() => {
    if (!(config.showItemBounds || config.showCoordinates)) return null;

    return layout.map((item) => {
      const pos = geometry.itemRect(item);

      const isColliding = collisions.some((c) => c.i === item.i);
      const isDragging = item.i === draggingId;
      const isResizing = item.i === resizingId;
      const isStatic = item.static;

      let fillColor = "transparent";
      if (config.showItemBounds) {
        if (isColliding) fillColor = config.colors.collision;
        else if (isDragging) fillColor = config.colors.dragging;
        else if (isResizing) fillColor = config.colors.resizing;
        else if (isStatic) fillColor = config.colors.static;
        else fillColor = config.colors.itemBounds;
      }

      return (
        <g key={item.i}>
          {config.showItemBounds && (
            <rect
              fill={fillColor}
              height={pos.height}
              rx={4}
              stroke={isColliding ? config.colors.collision : "transparent"}
              strokeWidth={isColliding ? 2 : 0}
              width={pos.width}
              x={pos.left}
              y={pos.top}
            />
          )}
          {config.showCoordinates && (
            <text
              fill="#666"
              fontFamily="monospace"
              fontSize={10}
              x={pos.left + 4}
              y={pos.top + 14}
            >
              {`${item.i}: (${item.x},${item.y}) ${item.w}×${item.h}`}
            </text>
          )}
        </g>
      );
    });
  }, [
    config.showItemBounds,
    config.showCoordinates,
    config.colors,
    layout,
    collisions,
    draggingId,
    resizingId,
    geometry,
  ]);

  const overlayStyle: CSSProperties = {
    position: "absolute",
    top: 0,
    left: 0,
    width: "100%",
    height: containerHeight,
    pointerEvents: "none",
    zIndex: 1000,
    ...style,
  };

  return (
    <div className={`grid-engine-debug-overlay ${className}`} style={overlayStyle}>
      <svg
        aria-hidden="true"
        height={containerHeight}
        role="presentation"
        style={{ position: "absolute", top: 0, left: 0 }}
        width={width}
      >
        {gridLines}
        {itemOverlays}
      </svg>
    </div>
  );
}
