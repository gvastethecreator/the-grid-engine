/**
 * Pure layout core. No React or DOM imports.
 */

export {
  autoLayout,
  findOptimalStrategy,
} from "./utils/auto-layout";
export type { AutoLayoutOptions, AutoLayoutStrategy } from "./utils/auto-layout";
export {
  cloneLayout,
  cloneLayoutItem,
  collides,
  collectChangedIds,
  collectOverlappingIds,
  compact,
  correctBounds,
  compactForCollisionPolicy,
  compactTypeForCollisionPolicy,
  diagnoseLayoutSnapshot,
  diagnoseLayoutStructure,
  evaluateLayoutCandidate,
  getLayoutItem,
  moveElement,
  resolveMoveElement,
  resolveResizeOperation,
} from "./utils/collision";
export type {
  LayoutRejectionReason,
  LayoutResolution,
  LayoutResolutionStatus,
  LayoutSnapshotDiagnostic,
  LayoutSnapshotIssue,
} from "./utils/collision";
export {
  createDragSession,
  resolveDragSwapCandidateId,
  resolveGridDrag,
} from "./hooks/grid-layout-drag-model";
export type {
  DragResolutionConfig,
  DragSession,
  DragSessionOptions,
  DragSessionStep,
  DragTarget,
  GridDragResolution,
  ResolveGridDragInput,
} from "./hooks/grid-layout-drag-model";
export { resolveGridResize } from "./hooks/grid-layout-resize-model";
export type { ResizeTarget, ResolveGridResizeInput } from "./hooks/grid-layout-resize-model";
export { applyLayoutConstraints } from "./utils/constraints";
export type {
  ApplyConstraintsInput,
  ConstraintOperation,
  ItemConstraintsMap,
  LayoutConstraints,
  LayoutPolicy,
} from "./utils/constraints";
export {
  insertLayoutItem,
  proposeGridTransfer,
  proposePaletteInsert,
  removeLayoutItem,
  resolveLayoutOperation,
  setItemLayer,
} from "./utils/layout-transfer";
export type {
  GridTransferInput,
  GridTransferProposal,
  LayoutOperation,
  NewLayoutItem,
  PaletteInsertInput,
} from "./utils/layout-transfer";
export { createGridGeometry, resolveGridPadding } from "./utils/grid-geometry";
export type {
  GridBox,
  GridGeometry,
  GridGeometryInput,
  GridLinearLength,
  GridLinearRect,
  GridPoint,
  GridRect,
} from "./utils/grid-geometry";
export { resolveEdgeAutoScroll } from "./utils/edge-auto-scroll";
export type { EdgeAutoScrollInput } from "./utils/edge-auto-scroll";
export { resolveResponsiveProjection } from "./utils/responsive-grid-model";
export type {
  ResponsiveProjection,
  ResponsiveProjectionInput,
} from "./utils/responsive-grid-model";
export type {
  Breakpoint,
  CollisionMode,
  ResizeNeighbors,
  CompactType,
  Layout,
  LayoutInput,
  LayoutItem,
  OverlapLayering,
  ResizeHandleAxis,
  ResponsiveLayouts,
} from "./layout-types";
