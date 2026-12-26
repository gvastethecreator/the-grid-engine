/**
 * Tests for useResponsiveBreakpoint hook
 */
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useResponsiveBreakpoint } from "../hooks/use-responsive-breakpoint";

describe("useResponsiveBreakpoint", () => {
  const defaultBreakpoints = {
    lg: 1200,
    md: 996,
    sm: 768,
    xs: 480,
    xxs: 0,
  };

  const defaultCols = {
    lg: 12,
    md: 10,
    sm: 6,
    xs: 4,
    xxs: 2,
  };

  describe("breakpoint detection", () => {
    it.each([
      [1400, "lg", 12],
      [1200, "lg", 12],
      [1199, "md", 10],
      [1000, "md", 10],
      [996, "md", 10],
      [800, "sm", 6],
      [500, "xs", 4],
      [300, "xxs", 2],
      [0, "xxs", 2],
    ])("width %i resolves to %s with %i cols", (width, breakpoint, cols) => {
      const { result } = renderHook(() =>
        useResponsiveBreakpoint({
          width,
          breakpoints: defaultBreakpoints,
          cols: defaultCols,
        }),
      );

      expect(result.current.breakpoint).toBe(breakpoint);
      expect(result.current.cols).toBe(cols);
    });
  });

  describe("sortedBreakpoints", () => {
    it("sorts breakpoints from largest to smallest", () => {
      const { result } = renderHook(() =>
        useResponsiveBreakpoint({
          width: 1000,
          breakpoints: defaultBreakpoints,
          cols: defaultCols,
        }),
      );

      expect(result.current.sortedBreakpoints).toEqual(["lg", "md", "sm", "xs", "xxs"]);
    });
  });

  describe("default values", () => {
    it("uses default breakpoints when not provided", () => {
      const { result } = renderHook(() =>
        useResponsiveBreakpoint({
          width: 1400,
        }),
      );

      // Should use default breakpoints and return lg
      expect(result.current.breakpoint).toBe("lg");
      expect(result.current.cols).toBe(12);
    });
  });

  describe("reactivity", () => {
    it("updates breakpoint when width changes", () => {
      const { result, rerender } = renderHook(
        ({ width }) =>
          useResponsiveBreakpoint({
            width,
            breakpoints: defaultBreakpoints,
            cols: defaultCols,
          }),
        { initialProps: { width: 1400 } },
      );

      expect(result.current.breakpoint).toBe("lg");

      rerender({ width: 500 });

      expect(result.current.breakpoint).toBe("xs");
      expect(result.current.cols).toBe(4);
    });
  });

  describe("custom breakpoints", () => {
    it("works with custom breakpoint definitions", () => {
      const customBreakpoints = {
        lg: 1000,
        md: 800,
        sm: 600,
        xs: 400,
        xxs: 0,
      };

      const { result } = renderHook(() =>
        useResponsiveBreakpoint({
          width: 900,
          breakpoints: customBreakpoints,
          cols: defaultCols,
        }),
      );

      expect(result.current.breakpoint).toBe("md");
    });
  });
});
