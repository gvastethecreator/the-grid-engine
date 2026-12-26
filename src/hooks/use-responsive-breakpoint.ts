/**
 * Grid Engine - useResponsiveBreakpoint Hook
 *
 * Determines the current breakpoint based on container width.
 */

import { useMemo } from "react";
import { DEFAULT_BREAKPOINTS, DEFAULT_COLS } from "../constants";
import type { Breakpoint } from "../types";
import { resolveBreakpoint, sortBreakpointsDescending } from "../utils/breakpoints";

export interface UseResponsiveBreakpointOptions {
  /** Current container width */
  width: number;
  /** Breakpoint definitions (name → min-width) */
  breakpoints?: Record<Breakpoint, number>;
  /** Column counts per breakpoint */
  cols?: Record<Breakpoint, number>;
}

export interface UseResponsiveBreakpointResult {
  /** Current active breakpoint */
  breakpoint: Breakpoint;
  /** Column count for current breakpoint */
  cols: number;
  /** Sorted breakpoints from largest to smallest */
  sortedBreakpoints: Breakpoint[];
}

/** The active breakpoint and its `cols` for a width, with `DEFAULT_BREAKPOINTS` and `DEFAULT_COLS` as defaults. */
export function useResponsiveBreakpoint(
  options: UseResponsiveBreakpointOptions,
): UseResponsiveBreakpointResult {
  const { width, breakpoints = DEFAULT_BREAKPOINTS, cols = DEFAULT_COLS } = options;

  const sortedBreakpoints = useMemo(() => sortBreakpointsDescending(breakpoints), [breakpoints]);
  const breakpoint = useMemo(
    () => resolveBreakpoint(width, breakpoints, sortedBreakpoints),
    [width, breakpoints, sortedBreakpoints],
  );

  const currentCols = cols[breakpoint] ?? 12;

  return {
    breakpoint,
    cols: currentCols,
    sortedBreakpoints,
  };
}
