import {
  DEFAULT_BREAKPOINTS,
  DEFAULT_COLS,
  DEFAULT_ROW_HEIGHT,
} from "../constants";
import type { Breakpoint, CollisionMode, LayoutItem, ResponsiveLayouts } from "../layout-types";
import { createGridGeometry, type GridGeometry } from "./grid-geometry";
import { resolveResponsiveProjection } from "./responsive-grid-model";

const DEFAULT_CONTAINER_SELECTOR = ".grid-engine-responsive";

interface StaticGridLinearLength {
  percent: number;
  px: number;
}

export interface StaticGridItemMetrics {
  heightPx: number;
  left: StaticGridLinearLength;
  topPx: number;
  width: StaticGridLinearLength;
}

export type StaticGridCssRoundMode = "nearest" | "up" | "down" | "to-zero";

export type StaticGridCssRoundProperty = "height" | "left" | "min-height" | "top" | "width";

export interface StaticGridCssRoundOptions {
  enabled?: boolean;
  intervalPx?: number;
  mode?: StaticGridCssRoundMode;
  properties?: StaticGridCssRoundProperty[];
}

export interface GenerateGridCssOptions {
  activeBreakpoint?: Breakpoint;
  breakpoints?: Record<Breakpoint, number>;
  cols?: Record<Breakpoint, number>;
  containerPadding?: [number, number] | Partial<Record<Breakpoint, [number, number] | null>> | null;
  containerSelector?: string;
  cssRound?: StaticGridCssRoundOptions;
  itemSelector?: (itemId: string) => string;
  layouts: ResponsiveLayouts;
  margin?: [number, number] | Partial<Record<Breakpoint, [number, number]>>;
  rowHeight?: number;
  compactType?: "vertical" | "horizontal" | null;
  collisionMode?: CollisionMode;
}

const CSS_ROUND_MODES = ["nearest", "up", "down", "to-zero"] as const;
const DEFAULT_CSS_ROUND_PROPERTIES: StaticGridCssRoundProperty[] = [
  "height",
  "left",
  "min-height",
  "top",
  "width",
];

const roundNumber = (value: number) => Math.round(value * 1_000_000) / 1_000_000;

const formatNumber = (value: number) => {
  const normalized = Object.is(value, -0) ? 0 : roundNumber(value);
  return Number.isInteger(normalized)
    ? normalized.toString()
    : normalized
        .toFixed(6)
        .replace(/\.0+$/u, "")
        .replace(/(\.\d*?)0+$/u, "$1");
};

const formatPx = (value: number) => `${formatNumber(value)}px`;

const resolveCssRoundMode = (value: unknown): StaticGridCssRoundMode =>
  typeof value === "string" && CSS_ROUND_MODES.includes(value as StaticGridCssRoundMode)
    ? (value as StaticGridCssRoundMode)
    : "nearest";

const resolveCssRoundIntervalPx = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.max(1, Math.min(64, Math.round(value)))
    : 1;

const resolveCssRoundProperties = (
  value: StaticGridCssRoundOptions["properties"],
): Set<StaticGridCssRoundProperty> => {
  if (!value?.length) {
    return new Set(DEFAULT_CSS_ROUND_PROPERTIES);
  }

  return new Set(value.filter((property) => DEFAULT_CSS_ROUND_PROPERTIES.includes(property)));
};

const createDeclarationFormatter = (roundOptions: GenerateGridCssOptions["cssRound"]) => {
  if (!roundOptions?.enabled) {
    return (property: StaticGridCssRoundProperty, value: string) => `${property}:${value};`;
  }

  const mode = resolveCssRoundMode(roundOptions.mode);
  const interval = formatPx(resolveCssRoundIntervalPx(roundOptions.intervalPx));
  const properties = resolveCssRoundProperties(roundOptions.properties);

  return (property: StaticGridCssRoundProperty, value: string) => {
    const fallback = `${property}:${value};`;

    if (!properties.has(property)) {
      return fallback;
    }

    return `${fallback}${property}:round(${mode}, ${value}, ${interval});`;
  };
};

const escapeCssAttributeValue = (value: string) =>
  value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');

const formatLinearLength = (value: StaticGridLinearLength) => {
  const percent = roundNumber(value.percent);
  const px = roundNumber(value.px);

  if (percent === 0) {
    return formatPx(px);
  }

  if (px === 0) {
    return `${formatNumber(percent)}%`;
  }

  const sign = px > 0 ? "+" : "-";
  return `calc(${formatNumber(percent)}% ${sign} ${formatPx(Math.abs(px))})`;
};

const indentBlock = (value: string, spaces: number) => {
  const prefix = " ".repeat(spaces);
  return value
    .split("\n")
    .map((line) => `${prefix}${line}`)
    .join("\n");
};

const sortBreakpointsAscending = (breakpoints: Record<Breakpoint, number>): Breakpoint[] =>
  Object.entries(breakpoints)
    .toSorted(([, left], [, right]) => left - right)
    .map(([breakpoint]) => breakpoint as Breakpoint);

const createDefaultItemSelector = (containerSelector: string) => (itemId: string) =>
  `${containerSelector} > [data-grid-id="${escapeCssAttributeValue(itemId)}"]`;

const toStaticGridItemMetrics = (geometry: GridGeometry, item: LayoutItem): StaticGridItemMetrics => {
  const rect = geometry.itemLinearRect(item);
  return { left: rect.left, topPx: rect.top, width: rect.width, heightPx: rect.height };
};

/** Box of one item as the static CSS uses it: `left` and `width` (`calc(% + px)`), `topPx` and `heightPx`. */
export const resolveStaticGridItemMetrics = (input: {
  cols: number;
  containerPadding: [number, number];
  item: LayoutItem;
  margin: [number, number];
  rowHeight: number;
}): StaticGridItemMetrics =>
  toStaticGridItemMetrics(
    createGridGeometry({
      cols: input.cols,
      width: 0,
      rowHeight: input.rowHeight,
      margin: input.margin,
      containerPadding: input.containerPadding,
    }),
    input.item,
  );

/** CSS for a non-interactive grid at every breakpoint, with no JavaScript. Widths follow the container; heights are fixed px. */
export const generateGridCss = (options: GenerateGridCssOptions): string => {
  const breakpoints = options.breakpoints ?? DEFAULT_BREAKPOINTS;
  const colsMap = options.cols ?? DEFAULT_COLS;
  const rowHeight = options.rowHeight ?? DEFAULT_ROW_HEIGHT;
  const containerSelector = options.containerSelector ?? DEFAULT_CONTAINER_SELECTOR;
  const itemSelector = options.itemSelector ?? createDefaultItemSelector(containerSelector);
  const ascendingBreakpoints = sortBreakpointsAscending(breakpoints);
  const formatDeclaration = createDeclarationFormatter(options.cssRound);

  const cssBlocks = [`${containerSelector}{position:relative;width:100%;}`];
  const activeBreakpoint = options.activeBreakpoint;
  const breakpointsToRender = activeBreakpoint ? [activeBreakpoint] : ascendingBreakpoints;

  for (const breakpoint of breakpointsToRender) {
    const cols = Math.max(1, colsMap[breakpoint] ?? DEFAULT_COLS[breakpoint] ?? 1);
    const projection = resolveResponsiveProjection({
      breakpoint,
      breakpoints,
      layouts: options.layouts,
      cols: colsMap,
      compactType: options.compactType,
      collisionMode: options.collisionMode,
      margin: options.margin,
      containerPadding: options.containerPadding,
    });
    const { effectivePadding, layout, margin } = projection;
    const geometry = createGridGeometry({
      cols,
      width: 0,
      rowHeight,
      margin,
      containerPadding: effectivePadding,
    });
    const containerHeight = geometry.containerHeight(layout);

    const rules = [
      `${containerSelector}{${formatDeclaration("min-height", formatPx(containerHeight))}}`,
    ];

    for (const item of layout) {
      const metrics = toStaticGridItemMetrics(geometry, item);

      rules.push(
        `${itemSelector(item.i)}{position:absolute;${formatDeclaration(
          "left",
          formatLinearLength(metrics.left),
        )}${formatDeclaration("top", formatPx(metrics.topPx))}${formatDeclaration(
          "width",
          formatLinearLength(metrics.width),
        )}${formatDeclaration("height", formatPx(metrics.heightPx))}}`,
      );
    }

    const minWidth = breakpoints[breakpoint];
    const block = rules.join("\n");

    if (activeBreakpoint || minWidth <= 0) {
      cssBlocks.push(block);
      continue;
    }

    cssBlocks.push(`@media (min-width: ${minWidth}px) {\n${indentBlock(block, 2)}\n}`);
  }

  return cssBlocks.join("\n");
};
