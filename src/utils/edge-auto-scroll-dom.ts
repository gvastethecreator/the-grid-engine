import {
  DEFAULT_EDGE_AUTO_SCROLL,
  DEFAULT_MAX_AUTO_SCROLL_SPEED,
  resolveEdgeAutoScroll,
} from "./edge-auto-scroll";

export function findScrollableAncestor(start: HTMLElement | null): HTMLElement | null {
  let node: HTMLElement | null = start;
  while (node) {
    const style = getComputedStyle(node);
    const overflowY = style.overflowY;
    const overflowX = style.overflowX;
    const canY = overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay";
    const canX = overflowX === "auto" || overflowX === "scroll" || overflowX === "overlay";
    const isRoot = node === document.body || node === document.documentElement;
    if (
      ((canY || isRoot) && node.scrollHeight > node.clientHeight) ||
      ((canX || isRoot) && node.scrollWidth > node.clientWidth)
    ) {
      return node;
    }
    if (isRoot) break;
    node = node.parentElement;
  }
  const scrolling = document.scrollingElement;
  if (
    scrolling instanceof HTMLElement &&
    (scrolling.scrollHeight > scrolling.clientHeight ||
      scrolling.scrollWidth > scrolling.clientWidth)
  ) {
    return scrolling;
  }
  return null;
}

export function applyEdgeAutoScroll(
  pointer: { x: number; y: number },
  scrollParent: HTMLElement,
  options?: { edge?: number; maxSpeed?: number },
): { dx: number; dy: number } {
  const rect = scrollParent.getBoundingClientRect();
  const scrolling = typeof document !== "undefined" ? document.scrollingElement : null;
  const isPageScroller =
    scrollParent === scrolling ||
    scrollParent === document.documentElement ||
    scrollParent === document.body;
  const viewport = isPageScroller
    ? { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight }
    : { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
  const { dx, dy } = resolveEdgeAutoScroll({
    pointer,
    viewport,
    edge: options?.edge ?? DEFAULT_EDGE_AUTO_SCROLL,
    maxSpeed: options?.maxSpeed ?? DEFAULT_MAX_AUTO_SCROLL_SPEED,
  });
  if (dx) scrollParent.scrollLeft += dx;
  if (dy) scrollParent.scrollTop += dy;
  return { dx, dy };
}
