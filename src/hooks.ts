/**
 * Public React hooks for custom grid presentation.
 */

export {
  layoutItemsAreEqual,
  layoutsAreEqual,
  useGridLayout,
} from "./hooks/use-grid-layout";
export type {
  UseGridLayoutOptions,
  UseGridLayoutResult,
} from "./hooks/use-grid-layout";
export type { LayoutSnapshotDiagnostic, LayoutSnapshotIssue } from "./utils/collision";
export { useContainerWidth, type UseContainerWidthOptions, type UseContainerWidthResult } from "./hooks/use-container-width";
export { useLayoutManager, type UseLayoutManagerOptions, type UseLayoutManagerResult } from "./hooks/use-layout-manager";
export { useResponsiveBreakpoint, type UseResponsiveBreakpointOptions, type UseResponsiveBreakpointResult } from "./hooks/use-responsive-breakpoint";
export { useGridTransfer } from "./hooks/use-grid-transfer";
export type {
  UseGridTransferOptions,
  UseGridTransferResult,
} from "./hooks/use-grid-transfer";
