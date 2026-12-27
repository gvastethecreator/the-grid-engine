# Changelog

## 0.2.0 · 2026-12-27

The package is now `the-grid-engine`. Behavior is the same as `tiled-engine` 0.1.0. To move from it, change these names:

- Package and imports: `tiled-engine` is `the-grid-engine`, with the same subpaths.
- CSS custom properties: `--tiled-*` is `--grid-engine-*`.
- Default drag handle class: `tiled-drag-handle` is `grid-engine-drag-handle`, with the same `--minimal`, `--grip`, `--dots` and `--corner` variants.
- Default container of `generateGridCss`: `.tiled-responsive-grid` is `.grid-engine-responsive`.
- Saved timelines: `format` is `"the-grid-engine/timeline"`.

## 0.1.0 · 2026-12-26

Published as `tiled-engine`.


- Controlled and responsive grids for React 18 and 19 with pointer and keyboard controls.
- Layout operations, constraints, collision policies, transfers, and static CSS generation.
- Rigid selections in core drag sessions, sideways displacement on bounded grids and region-aware insertion.
- Consistent adaptive swaps, a 50-item preview budget, SVG drag starts and scrolling outside drag handles.
- West resize handles keep the right edge fixed. Adaptive swaps preserve the relative grab point on both axes.
- Active drags use the release coordinates. Applied and cancelled moves and resizes reach the live region formatter.
- Non-compacting resizes and inserts preserve unrelated overlapping and overflowing tiles.
- Timeline compilation, playback, review tools, and optional GSAP adapters.
- ESM and CommonJS entries with TypeScript declarations and a shared stylesheet.
