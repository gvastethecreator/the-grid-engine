import { DEFAULT_COLS, DEFAULT_GRID_CONFIG } from "../constants";
import type { Breakpoint, CollisionMode, Layout, LayoutInput } from "../layout-types";
import { resolveBreakpointKey, sortBreakpointsDescending } from "./breakpoints";
import { cloneLayout, compactForCollisionPolicy, correctBounds } from "./collision";

type Spacing = [number, number];
type ResponsiveSpacing = Spacing | Partial<Record<Breakpoint, Spacing>>;
type ResponsivePadding =
  | Spacing
  | Partial<Record<Breakpoint, Spacing | null>>
  | null;

/** Active breakpoint, the breakpoint widths, the layouts per breakpoint, and optional per-breakpoint cols, margin, and padding. */
export interface ResponsiveProjectionInput {
  breakpoint: Breakpoint;
  breakpoints: Readonly<Record<Breakpoint, number>>;
  layouts: Readonly<Partial<Record<Breakpoint, LayoutInput>>>;
  cols?: number | Readonly<Record<Breakpoint, number>>;
  compactType?: "vertical" | "horizontal" | null;
  collisionMode?: CollisionMode;
  margin?: ResponsiveSpacing;
  containerPadding?: ResponsivePadding;
}

/** The layout and spacing to render for one breakpoint; `effectivePadding` is the padding or, when null, the margin. */
export interface ResponsiveProjection {
  layout: Layout;
  margin: Spacing;
  containerPadding: Spacing | null;
  effectivePadding: Spacing;
}

const EMPTY_LAYOUT: Layout = [];

const isSpacing = (value: unknown): value is Spacing =>
  Array.isArray(value) &&
  value.length === 2 &&
  typeof value[0] === "number" &&
  typeof value[1] === "number";


const resolveDestinationCols = (
  breakpoint: Breakpoint,
  cols: ResponsiveProjectionInput["cols"],
): number | undefined => {
  if (typeof cols === "number" && Number.isFinite(cols) && cols > 0) {
    return cols;
  }
  if (cols && typeof cols === "object") {
    const mapped = cols[breakpoint];
    if (typeof mapped === "number" && Number.isFinite(mapped) && mapped > 0) {
      return mapped;
    }
  }
  const fallback = DEFAULT_COLS[breakpoint];
  if (typeof fallback === "number" && Number.isFinite(fallback) && fallback > 0) {
    return fallback;
  }
  return undefined;
};

/**
 * Picks the layout for a breakpoint (the nearest larger breakpoint that has one when it has none), fits it to
 * the breakpoint's `cols`, applies the compaction policy, and resolves margin and padding.
 */
export function resolveResponsiveProjection(
  input: ResponsiveProjectionInput,
): ResponsiveProjection {
  const descendingBreakpoints = sortBreakpointsDescending(input.breakpoints);
  const margin = !input.margin
    ? DEFAULT_GRID_CONFIG.margin
    : isSpacing(input.margin)
      ? input.margin
      : (input.margin[input.breakpoint] ?? DEFAULT_GRID_CONFIG.margin);
  const containerPadding =
    input.containerPadding == null
      ? null
      : isSpacing(input.containerPadding)
        ? input.containerPadding
        : (input.containerPadding[input.breakpoint] ?? null);

  const source = resolveBreakpointKey(input.layouts, input.breakpoint, descendingBreakpoints);
  const selected = (source && input.layouts[source]) || EMPTY_LAYOUT;
  const cols = resolveDestinationCols(input.breakpoint, input.cols);
  const layout =
    typeof cols === "number"
      ? compactForCollisionPolicy(
          correctBounds(selected, cols),
          input.compactType ?? null,
          cols,
          input.collisionMode,
        )
      : cloneLayout(selected);

  return {
    layout,
    margin,
    containerPadding,
    effectivePadding: containerPadding ?? margin,
  };
}
