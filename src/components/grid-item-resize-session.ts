import type { LayoutItem, Position, ResizeHandleAxis } from "../types";
import { createGridGeometry } from "../utils/grid-geometry";

export type GridItemResizeStartState = {
  handle: ResizeHandleAxis | null;
  itemH: number;
  itemW: number;
  itemX: number;
  itemY: number;
  pixelHeight: number;
  pixelLeft: number;
  pixelTop: number;
  pixelWidth: number;
  startX: number;
  startY: number;
};

export const resolveGridItemResizePlan = (input: {
  clientX: number;
  clientY: number;
  cols: number;
  containerPadding: [number, number];
  containerWidth: number;
  item: LayoutItem;
  margin: [number, number];
  minHeight: number;
  minWidth: number;
  rowHeight: number;
  start: GridItemResizeStartState;
  transformScale: number;
}) => {
  const deltaX = (input.clientX - input.start.startX) / input.transformScale;
  const deltaY = (input.clientY - input.start.startY) / input.transformScale;
  let width = input.start.pixelWidth;
  let height = input.start.pixelHeight;
  let left = input.start.pixelLeft;
  let top = input.start.pixelTop;

  if (input.start.handle?.includes("e")) width += deltaX;
  else if (input.start.handle?.includes("w")) {
    width -= deltaX;
    left += deltaX;
  }
  if (input.start.handle?.includes("s")) height += deltaY;
  else if (input.start.handle?.includes("n")) {
    height -= deltaY;
    top += deltaY;
  }

  const constrainedWidth = Math.max(input.minWidth, width);
  const constrainedHeight = Math.max(input.minHeight, height);
  if (input.start.handle?.includes("w") && width < input.minWidth) {
    left = input.start.pixelLeft + input.start.pixelWidth - constrainedWidth;
  }
  if (input.start.handle?.includes("n") && height < input.minHeight) {
    top = input.start.pixelTop + input.start.pixelHeight - constrainedHeight;
  }

  const geometry = createGridGeometry({
    cols: input.cols,
    width: input.containerWidth,
    rowHeight: input.rowHeight,
    margin: input.margin,
    containerPadding: input.containerPadding,
  });
  const size = geometry.sizeAt(
    { width: constrainedWidth, height: constrainedHeight },
    input.start.itemX,
  );
  let x = input.start.itemX;
  let y = input.start.itemY;
  if (input.start.handle?.includes("w")) {
    x = geometry.cellAt({ x: left, y: input.start.pixelTop }, size.w).x;
  }
  if (input.start.handle?.includes("n")) {
    y = geometry.cellAt({ x: input.start.pixelLeft, y: top }, input.start.itemW).y;
  }

  const w = Math.max(input.item.minW ?? 1, Math.min(size.w, input.item.maxW ?? input.cols - x));
  const h = Math.max(
    input.item.minH ?? 1,
    Math.min(size.h, input.item.maxH ?? Number.POSITIVE_INFINITY),
  );
  x = Math.max(0, Math.min(x, input.cols - w));
  y = Math.max(0, y);
  const preview: Position = geometry.itemRect({ x, y, w, h });

  return { deltaX, deltaY, h, preview, w, x, y };
};
