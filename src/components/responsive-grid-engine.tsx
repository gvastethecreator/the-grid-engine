/**
 * Grid Engine - Responsive Grid Component
 *
 * Automatically adapts to container width using breakpoints.
 */

"use client";

import {
  type CSSProperties,
  forwardRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { DEFAULT_BREAKPOINTS, DEFAULT_COLS } from "../constants";
import { useContainerWidth } from "../hooks/use-container-width";
import { useResponsiveBreakpoint } from "../hooks/use-responsive-breakpoint";
import type { Breakpoint, Layout, ResponsiveGridEngineProps, ResponsiveLayouts } from "../types";
import { cloneLayout } from "../utils/collision";
import { resolveResponsiveProjection } from "../utils/responsive-grid-model";
import { GridEngine, type GridEngineRef } from "./grid-engine";

/** Measures its container and renders the layout of the active breakpoint with the shared `GridEngine` props. See docs/api.md. */
export const ResponsiveGridEngine = forwardRef<GridEngineRef, ResponsiveGridEngineProps>(function ResponsiveGridEngine({
  layouts: initialLayouts,
  breakpoints = DEFAULT_BREAKPOINTS,
  cols = DEFAULT_COLS,
  margin: marginProp,
  containerPadding: containerPaddingProp,
  onBreakpointChange,
  onLayoutChange,
  onWidthChange,
  initialWidth = 1280,
  ...gridProps
}, ref) {
  const widthCallback = useRef(onWidthChange);
  useEffect(() => {
    widthCallback.current = onWidthChange;
  }, [onWidthChange]);

  // Track layouts for all breakpoints
  const layoutsRef = useRef<ResponsiveLayouts>(initialLayouts);
  const prevBreakpointRef = useRef<Breakpoint | null>(null);

  // Container width measurement
  const { width, containerRef, mounted } = useContainerWidth({
    initialWidth,
  });

  // Determine current breakpoint
  const {
    breakpoint,
    cols: currentCols,
  } = useResponsiveBreakpoint({
    width,
    breakpoints,
    cols,
  });

  // Sync layoutsRef with props - OPTIMIZATION: Skip during active interactions
  const isInteractingRef = useRef(false);
  useEffect(() => {
    // Skip sync if currently interacting to avoid performance issues
    if (isInteractingRef.current) return;
    layoutsRef.current = initialLayouts;
  }, [initialLayouts]);

  const projection = useMemo(
    () =>
      resolveResponsiveProjection({
        breakpoint,
        breakpoints,
        layouts: initialLayouts,
        cols: currentCols,
        compactType: gridProps.compactType ?? null,
        collisionMode: gridProps.collisionMode,
        margin: marginProp,
        containerPadding: containerPaddingProp,
      }),
    [
      breakpoint,
      breakpoints,
      containerPaddingProp,
      currentCols,
      gridProps.collisionMode,
      gridProps.compactType,
      initialLayouts,
      marginProp,
    ],
  );
  const currentLayout = useMemo<Layout>(() => cloneLayout(projection.layout), [projection]);
  const currentMargin = projection.margin;
  const currentContainerPadding = projection.containerPadding;

  // Handle breakpoint changes - OPTIMIZATION: Skip during interactions
  useEffect(() => {
    if (isInteractingRef.current) return;
    if (prevBreakpointRef.current !== breakpoint) {
      prevBreakpointRef.current = breakpoint;
      onBreakpointChange?.(breakpoint, currentCols);
    }
  }, [breakpoint, currentCols, onBreakpointChange]);

  // Handle width changes - OPTIMIZATION: Debounce width changes to reduce callbacks
  const widthChangeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (widthChangeTimeoutRef.current) {
      clearTimeout(widthChangeTimeoutRef.current);
    }
    // Debounce width changes to avoid excessive callbacks during resize
    widthChangeTimeoutRef.current = setTimeout(() => {
      widthCallback.current?.(width, currentMargin, currentCols, currentContainerPadding);
    }, 16); // ~1 frame at 60fps

    return () => {
      if (widthChangeTimeoutRef.current) {
        clearTimeout(widthChangeTimeoutRef.current);
      }
    };
  }, [width, currentMargin, currentCols, currentContainerPadding]);

  // Handle layout changes
  const handleLayoutChange = useCallback(
    (newLayout: Layout) => {
      // Update layouts ref
      layoutsRef.current = {
        ...layoutsRef.current,
        [breakpoint]: newLayout,
      };

      // Call callback with both current layout and all layouts
      onLayoutChange?.(newLayout, layoutsRef.current);
    },
    [breakpoint, onLayoutChange],
  );

  // Container style
  const containerStyle: CSSProperties = {
    width: "100%",
    ...gridProps.style,
  };

  if (!mounted) {
    // Return empty container with ref for measurement
    return <div ref={containerRef} style={containerStyle} />;
  }

  return (
    <div ref={containerRef} style={containerStyle}>
      <GridEngine
        {...gridProps}
        cols={currentCols}
        containerPadding={currentContainerPadding}
        layout={currentLayout}
        margin={currentMargin}
        onLayoutChange={handleLayoutChange}
        ref={ref}
        width={width}
      />
    </div>
  );
});

ResponsiveGridEngine.displayName = "ResponsiveGridEngine";
