/** Pure layout data types with no React or DOM dependency. */

export type ResizeHandleAxis = "s" | "w" | "e" | "n" | "sw" | "nw" | "se" | "ne";

export interface LayoutItem {
  i: string;
  x: number;
  y: number;
  w: number;
  h: number;
  minW?: number;
  maxW?: number;
  minH?: number;
  maxH?: number;
  static?: boolean;
  isDraggable?: boolean;
  isResizable?: boolean;
  isBounded?: boolean;
  resizeHandles?: readonly ResizeHandleAxis[];
  z?: number;
}

export type Layout = LayoutItem[];
export type LayoutInput = readonly LayoutItem[];

export type Breakpoint = string;

export type ResponsiveLayouts = Partial<Record<Breakpoint, LayoutInput>>;

export type CompactType = "vertical" | "horizontal" | null;

export type CollisionMode = "swap" | "push" | "none" | "fluid" | "overlap" | "blocking";

/** What a neighbour does when a resize grows into it: move away, or give up cells. */
export type ResizeNeighbors = "push" | "shrink";

export type OverlapLayering = "preserve" | "bring-to-front" | "send-to-back";

export interface DragState {
  dragging: LayoutItem | null;
  original: LayoutItem | null;
  originalLayout: Layout | null;
  placeholder: LayoutItem | null;
  isInvalid?: boolean;
  collisions?: string[];
}

export interface ResizeState {
  resizing: LayoutItem | null;
  original: LayoutItem | null;
  originalLayout: Layout | null;
}
