import { DRAG_CURSOR_OFFSET } from "../constants";
import { layoutItemsAreEqual } from "../hooks/use-grid-layout";
import type { DragPreviewOffset } from "../types";
import type { GridItemProps } from "./grid-item";

function dragHandleConfigsAreEqual(
  prevConfig: GridItemProps["dragHandleConfig"],
  nextConfig: GridItemProps["dragHandleConfig"],
): boolean {
  if (prevConfig === nextConfig) return true;
  if (!prevConfig || !nextConfig) return !prevConfig && !nextConfig;
  return (
    prevConfig.enabled === nextConfig.enabled &&
    prevConfig.position === nextConfig.position &&
    prevConfig.render === nextConfig.render
  );
}

export function gridItemPropsAreEqual(prevProps: GridItemProps, nextProps: GridItemProps): boolean {
  if (
    prevProps.isDragging !== nextProps.isDragging ||
    prevProps.isResizing !== nextProps.isResizing ||
    prevProps.isPlaceholder !== nextProps.isPlaceholder ||
    prevProps.containerWidth !== nextProps.containerWidth ||
    prevProps.cols !== nextProps.cols ||
    prevProps.rowHeight !== nextProps.rowHeight ||
    prevProps.useCSSTransforms !== nextProps.useCSSTransforms ||
    prevProps.transformScale !== nextProps.transformScale ||
    prevProps.isDraggable !== nextProps.isDraggable ||
    prevProps.isResizable !== nextProps.isResizable ||
    prevProps.keyboardInteractionsEnabled !== nextProps.keyboardInteractionsEnabled ||
    prevProps.getItemAriaLabel !== nextProps.getItemAriaLabel ||
    prevProps.itemAriaRoleDescription !== nextProps.itemAriaRoleDescription ||
    prevProps.getResizeHandleAriaLabel !== nextProps.getResizeHandleAriaLabel ||
    prevProps.resizeSnapsToCells !== nextProps.resizeSnapsToCells ||
    prevProps.showDraggedItem !== nextProps.showDraggedItem ||
    prevProps.dragPhysics !== nextProps.dragPhysics ||
    prevProps.motionSettings !== nextProps.motionSettings ||
    prevProps.positionStrategy !== nextProps.positionStrategy ||
    prevProps.respectReducedMotion !== nextProps.respectReducedMotion ||
    prevProps.showControls !== nextProps.showControls ||
    prevProps.controlsPosition !== nextProps.controlsPosition ||
    prevProps.animationEngine !== nextProps.animationEngine ||
    prevProps.animateLayoutChanges !== nextProps.animateLayoutChanges ||
    prevProps.animationDuration !== nextProps.animationDuration ||
    prevProps.animationEasing !== nextProps.animationEasing ||
    prevProps.animationStiffness !== nextProps.animationStiffness ||
    prevProps.animationDamping !== nextProps.animationDamping ||
    prevProps.draggableHandle !== nextProps.draggableHandle ||
    !dragHandleConfigsAreEqual(prevProps.dragHandleConfig, nextProps.dragHandleConfig) ||
    prevProps.draggableCancel !== nextProps.draggableCancel ||
    prevProps.controlsConfig !== nextProps.controlsConfig ||
    prevProps.resizeHandleConfig !== nextProps.resizeHandleConfig ||
    prevProps.resizeMinWidth !== nextProps.resizeMinWidth ||
    prevProps.resizeMinHeight !== nextProps.resizeMinHeight ||
    prevProps.resizeMinDistance !== nextProps.resizeMinDistance ||
    prevProps.dragMinDistance !== nextProps.dragMinDistance ||
    prevProps.getLayout !== nextProps.getLayout
  ) {
    return false;
  }

  if (!!prevProps.snapConfig !== !!nextProps.snapConfig) {
    return false;
  }

  if (prevProps.snapConfig && nextProps.snapConfig) {
    if (
      prevProps.snapConfig.enabled !== nextProps.snapConfig.enabled ||
      prevProps.snapConfig.snapToGrid !== nextProps.snapConfig.snapToGrid ||
      prevProps.snapConfig.snapToElements !== nextProps.snapConfig.snapToElements ||
      prevProps.snapConfig.threshold !== nextProps.snapConfig.threshold ||
      prevProps.snapConfig.showGuides !== nextProps.snapConfig.showGuides ||
      prevProps.snapConfig.gridSize !== nextProps.snapConfig.gridSize
    ) {
      return false;
    }
  }

  const prevOffset = normalizeDraggedItemOffset(prevProps.draggedItemOffset);
  const nextOffset = normalizeDraggedItemOffset(nextProps.draggedItemOffset);
  if (prevOffset.x !== nextOffset.x || prevOffset.y !== nextOffset.y) {
    return false;
  }

  if (prevProps.margin[0] !== nextProps.margin[0] || prevProps.margin[1] !== nextProps.margin[1]) {
    return false;
  }
  if (
    prevProps.containerPadding[0] !== nextProps.containerPadding[0] ||
    prevProps.containerPadding[1] !== nextProps.containerPadding[1]
  ) {
    return false;
  }

  if (!layoutItemsAreEqual(prevProps.item, nextProps.item)) {
    return false;
  }

  if (
    prevProps.onDragStart !== nextProps.onDragStart ||
    prevProps.onDrag !== nextProps.onDrag ||
    prevProps.onDragStop !== nextProps.onDragStop ||
    prevProps.onDragCancel !== nextProps.onDragCancel ||
    prevProps.onResizeStart !== nextProps.onResizeStart ||
    prevProps.onResize !== nextProps.onResize ||
    prevProps.onResizeStop !== nextProps.onResizeStop ||
    prevProps.onResizeCancel !== nextProps.onResizeCancel ||
    prevProps.onToggleLock !== nextProps.onToggleLock ||
    prevProps.onDelete !== nextProps.onDelete ||
    prevProps.onNavigate !== nextProps.onNavigate ||
    prevProps.tabIndex !== nextProps.tabIndex
  ) {
    return false;
  }

  if (
    prevProps.children !== nextProps.children ||
    prevProps.className !== nextProps.className ||
    prevProps.style !== nextProps.style
  ) {
    return false;
  }

  return true;
}

export function normalizeDraggedItemOffset(offset?: DragPreviewOffset): { x: number; y: number } {
  if (typeof offset === "number") {
    return { x: offset, y: offset };
  }

  return {
    x: offset?.x ?? DRAG_CURSOR_OFFSET,
    y: offset?.y ?? DRAG_CURSOR_OFFSET,
  };
}
