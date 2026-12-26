/**
 * Grid Engine - Position Calculation Utilities
 *
 * Positional wrappers over `createGridGeometry` (`./grid-geometry`), kept for the
 * root `calcGridColWidth` export and older call shapes. New code uses the geometry.
 */

import type { LayoutItem, Position } from "../types";
import { createGridGeometry } from "./grid-geometry";

export interface CalcPositionParams {
  x: number;
  y: number;
  w: number;
  h: number;
  cols: number;
  containerWidth: number;
  rowHeight: number;
  margin: [number, number];
  containerPadding: [number, number];
}

/**
 * Calculate the width of a single grid column in pixels
 */
export function calcGridColWidth(
  containerWidth: number,
  cols: number,
  margin: [number, number],
  containerPadding: [number, number],
): number {
  return createGridGeometry({ cols, width: containerWidth, rowHeight: 0, margin, containerPadding })
    .colWidth;
}

/**
 * Calculate pixel position for a grid item
 */
export function calcGridItemPosition(params: CalcPositionParams): Position {
  const { cols, containerWidth, rowHeight, margin, containerPadding } = params;
  return createGridGeometry({ cols, width: containerWidth, rowHeight, margin, containerPadding })
    .itemRect(params);
}

/**
 * Calculate grid coordinates from pixel position
 */
export function calcXY(
  top: number,
  left: number,
  cols: number,
  containerWidth: number,
  rowHeight: number,
  margin: [number, number],
  containerPadding: [number, number],
  w: number,
  _h: number,
): { x: number; y: number } {
  return createGridGeometry({ cols, width: containerWidth, rowHeight, margin, containerPadding })
    .cellAt({ x: left, y: top }, w);
}

/**
 * Calculate width and height in grid units from pixel dimensions
 */
export function calcWH(
  width: number,
  height: number,
  cols: number,
  containerWidth: number,
  rowHeight: number,
  margin: [number, number],
  containerPadding: [number, number],
  x: number,
): { w: number; h: number } {
  return createGridGeometry({ cols, width: containerWidth, rowHeight, margin, containerPadding })
    .sizeAt({ width, height }, x);
}

/**
 * Get container height based on layout bottom
 */
export function getContainerHeight(
  layout: LayoutItem[],
  rowHeight: number,
  margin: [number, number],
  containerPadding: [number, number],
): number {
  return createGridGeometry({ cols: 1, width: 0, rowHeight, margin, containerPadding })
    .containerHeight(layout);
}
