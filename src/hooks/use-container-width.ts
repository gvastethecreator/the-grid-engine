/**
 * Grid Engine - useContainerWidth Hook
 *
 * Observes container width using ResizeObserver and provides reactive width updates.
 */

import { useCallback, useEffect, useRef, useState } from "react";

export interface UseContainerWidthOptions {
  /** Delay render until width is measured. Useful for SSR. Default: false */
  measureBeforeMount?: boolean;
  /** Initial width before measurement. Default: 1280 */
  initialWidth?: number;
}

export interface UseContainerWidthResult {
  /** Current container width in pixels */
  width: number;
  /** Whether the container has been measured at least once */
  mounted: boolean;
  /** Ref to attach to the container element */
  containerRef: React.RefObject<HTMLDivElement | null>;
  /** Manually trigger a width measurement */
  measureWidth: () => void;
}

/** Measures an element's content width (resize-aware) for `GridEngine`'s required `width`. Attach `containerRef`. */
export function useContainerWidth(options: UseContainerWidthOptions = {}): UseContainerWidthResult {
  const { measureBeforeMount = false, initialWidth = 1280 } = options;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(initialWidth);
  const [mounted, setMounted] = useState(!measureBeforeMount);

  // OPTIMIZATION: Use refs to track previous values and avoid unnecessary state updates
  const prevWidthRef = useRef(initialWidth);
  const rafIdRef = useRef<number | null>(null);

  const readElementWidth = useCallback((element: HTMLElement) => {
    const styles = typeof getComputedStyle === "function" ? getComputedStyle(element) : null;
    const paddingLeft = styles ? Number.parseFloat(styles.paddingLeft) || 0 : 0;
    const paddingRight = styles ? Number.parseFloat(styles.paddingRight) || 0 : 0;
    const contentWidth = element.clientWidth - paddingLeft - paddingRight;
    if (contentWidth > 0) return contentWidth;
    if (element.offsetWidth > 0) return element.offsetWidth;
    return 0;
  }, []);

  const readResizeEntryWidth = useCallback(
    (entry: ResizeObserverEntry) => {
      const contentBox = Array.isArray(entry.contentBoxSize)
        ? entry.contentBoxSize[0]
        : entry.contentBoxSize;
      if (contentBox?.inlineSize && contentBox.inlineSize > 0) {
        return contentBox.inlineSize;
      }
      if (entry.contentRect?.width > 0) {
        return entry.contentRect.width;
      }

      const target = entry.target instanceof HTMLElement ? entry.target : null;
      if (target) {
        const targetWidth = readElementWidth(target);
        if (targetWidth > 0) return targetWidth;
      }

      return 0;
    },
    [readElementWidth],
  );

  const measureWidth = useCallback(() => {
    if (containerRef.current) {
      const newWidth = readElementWidth(containerRef.current);
      if (newWidth <= 0) return;
      if (Math.abs(newWidth - prevWidthRef.current) >= 1) {
        prevWidthRef.current = newWidth;
        setWidth(Math.round(newWidth));
      }
      if (!mounted) {
        setMounted(true);
      }
    }
  }, [mounted]);

  useEffect(() => {
    if (!containerRef.current) return;

    // Initial measurement
    measureWidth();

    // Set up ResizeObserver with debouncing via requestAnimationFrame
    const resizeObserver = new ResizeObserver((entries) => {
      // OPTIMIZATION: Cancel any pending animation frame to debounce rapid resize events
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }

      rafIdRef.current = requestAnimationFrame(() => {
        for (const entry of entries) {
          const newWidth = readResizeEntryWidth(entry);
          if (newWidth <= 0) continue;
          if (Math.abs(newWidth - prevWidthRef.current) >= 1) {
            prevWidthRef.current = newWidth;
            setWidth(Math.round(newWidth));
          }
          if (!mounted) {
            setMounted(true);
          }
        }
        rafIdRef.current = null;
      });
    });

    resizeObserver.observe(containerRef.current);

    return () => {
      // OPTIMIZATION: Clean up any pending animation frame
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
      resizeObserver.disconnect();
    };
  }, [measureWidth, mounted, readResizeEntryWidth]);

  return {
    width,
    mounted,
    containerRef,
    measureWidth,
  };
}
