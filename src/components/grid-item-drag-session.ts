import type { Layout, LayoutItem, Position } from "../types";
import type { SnapConfig } from "../utils/snapping";

export type GridItemDragGridPosition = Pick<LayoutItem, "x" | "y">;

const finiteCoordinate = (value: number) => (Number.isFinite(value) ? value : 0);

export const resolveGridItemDragSnapPosition = (input: {
  colWidth: number;
  item: LayoutItem;
  layout?: Layout;
  margin: [number, number];
  position: GridItemDragGridPosition;
  rowHeight: number;
  snap: SnapConfig;
}): GridItemDragGridPosition => {
  if (!input.snap.enabled) return input.position;

  let { x, y } = input.position;
  const thresholdX = input.snap.threshold / Math.max(input.colWidth + input.margin[0], 1);
  const thresholdY = input.snap.threshold / Math.max(input.rowHeight + input.margin[1], 1);

  if (input.snap.snapToGrid) {
    x = Math.round(x);
    y = Math.round(y);
  }

  if (!input.snap.snapToElements || !input.layout) return { x, y };

  let bestX = x;
  let bestY = y;
  let bestDx = Number.POSITIVE_INFINITY;
  let bestDy = Number.POSITIVE_INFINITY;
  const itemLeft = x;
  const itemRight = x + input.item.w;
  const itemCenterX = x + input.item.w / 2;
  const itemTop = y;
  const itemBottom = y + input.item.h;
  const itemCenterY = y + input.item.h / 2;

  for (const other of input.layout) {
    if (other.i === input.item.i) continue;

    const xCandidates = [
      { position: other.x, reference: itemLeft },
      { position: other.x + other.w, reference: itemLeft },
      { position: other.x + other.w - input.item.w, reference: itemRight - input.item.w },
      {
        position: other.x + other.w / 2 - input.item.w / 2,
        reference: itemCenterX - input.item.w / 2,
      },
    ];
    for (const candidate of xCandidates) {
      const distance = Math.abs(
        finiteCoordinate(candidate.reference) - finiteCoordinate(candidate.position),
      );
      if (distance <= thresholdX && distance < bestDx) {
        bestDx = distance;
        bestX = candidate.position;
      }
    }

    const yCandidates = [
      { position: other.y, reference: itemTop },
      { position: other.y + other.h, reference: itemTop },
      { position: other.y + other.h - input.item.h, reference: itemBottom - input.item.h },
      {
        position: other.y + other.h / 2 - input.item.h / 2,
        reference: itemCenterY - input.item.h / 2,
      },
    ];
    for (const candidate of yCandidates) {
      const distance = Math.abs(
        finiteCoordinate(candidate.reference) - finiteCoordinate(candidate.position),
      );
      if (distance <= thresholdY && distance < bestDy) {
        bestDy = distance;
        bestY = candidate.position;
      }
    }
  }

  return { x: bestX, y: bestY };
};

export const resolveGridItemDragBounds = (input: {
  cols: number;
  itemWidth: number;
  position: GridItemDragGridPosition;
}): GridItemDragGridPosition => ({
  x: Math.max(0, Math.min(Math.round(input.position.x), input.cols - input.itemWidth)),
  y: Math.max(0, Math.round(input.position.y)),
});

export const resolveGridItemDragPreview = (input: {
  draggedItemOffset: { x: number; y: number };
  gridLeft: number;
  gridTop: number;
  rawPixelPosition: Position;
  resolvedPixelPosition: Position;
}): Position => ({
  height: input.resolvedPixelPosition.height,
  left:
    input.gridLeft +
    input.draggedItemOffset.x +
    (input.resolvedPixelPosition.left - input.rawPixelPosition.left),
  top:
    input.gridTop +
    input.draggedItemOffset.y +
    (input.resolvedPixelPosition.top - input.rawPixelPosition.top),
  width: input.resolvedPixelPosition.width,
});
