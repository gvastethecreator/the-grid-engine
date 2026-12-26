# tiled-engine

[Try tiled-engine in your browser](https://tiled-engine.gvaste.dev)

Build a React dashboard where people can drag, resize and arrange tiles using a pointer or keyboard. You own the layout and decide where to save it. This independent library has no affiliation with the Tiled map editor.

## Try the grid

To try the [playground](https://github.com/gvastethecreator/tiled-engine/tree/main/playground) before the first npm release, clone this repository and run these commands with Node 26 and pnpm 12.28.0.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm run playground
```

## Install in your app

To use the source build, run `pnpm run build` and `pnpm pack` in this repository. Copy the archive into your app and run `pnpm add ./tiled-engine-0.1.0.tgz`. Once 0.1.0 is published, you can use `pnpm add tiled-engine` directly.

For server rendering use Node 20 or newer. Use matching React and React DOM versions (18 or 19). Install `gsap` only for the two GSAP entries. Both ESM and CommonJS include TypeScript declarations.

## Quick start

```tsx
import { useState } from "react";
import { GridEngine, type Layout } from "tiled-engine";
import "tiled-engine/styles.css";

const initialLayout: Layout = [
  { i: "a", x: 0, y: 0, w: 2, h: 2 },
  { i: "b", x: 2, y: 0, w: 2, h: 1 },
  { i: "c", x: 4, y: 0, w: 2, h: 1 },
];

export function Dashboard() {
  const [layout, setLayout] = useState(initialLayout);

  return (
    <GridEngine
      cols={12}
      layout={layout}
      onLayoutChange={setLayout}
      rowHeight={100}
      width={1200}
    >
      <section key="a">Item A</section>
      <section key="b">Item B</section>
      <section key="c">Item C</section>
    </GridEngine>
  );
}
```

Each child key must match its `LayoutItem.i`. `GridEngine` requires a measured width. Use `ResponsiveGridEngine` when the component should measure its own container.

To try the keyboard, focus a tile and press Enter to grab it or R to resize it. Use the arrow keys, then Enter to finish or Escape to cancel. On touch screens, set `dragHandleConfig={{ enabled: true }}` to scroll over a tile and drag by its handle.

## Features

- Controlled drag and resize
- Collision modes: `push`, `swap`, `fluid`, `none`, `overlap`, and `blocking`
- Responsive layouts through `ResponsiveGridEngine`
- Keyboard interaction and reduced-motion support
- WAAPI, CSS and optional GSAP animation adapters
- Selectable feedback presets (`"subtle"`, `"marked"`, `"expressive"`) with drag motion and `--tiled-*` tokens
- Grid animations as data: `tiled-engine/timeline` plays and exports them, and `tiled-engine/timeline/tools` helps an agent review them
- Static CSS generation for non-interactive output
- Development diagnostics provider and overlay

## Resize into neighbours

By default a resize pushes the items in its way. With `resizeNeighbors="shrink"` they give up cells instead, so nothing moves to another row:

```tsx
<GridEngine cols={6} maxRows={4} resizeNeighbors="shrink" layout={layout} width={width} rowHeight={80}>
```

The same option is a field of `LayoutPolicy` for `tiled-engine/core` (`resolveLayoutOperation`, `resolveGridResize`) and of `useGridLayout`.

- A neighbour keeps at least `minW` × `minH` (1×1 by default). It gives the side that loses the fewest cells.
- `static` items and items with `isResizable: false` give nothing. A neighbour is never pushed to make room for another one.
- When a neighbour cannot give more, the resize stops at the largest size that fits. It also stops at the grid edge.
- With the mouse, the tile is drawn on its cells during the resize instead of following the pointer, so it stops where the resize stops.
- Every preview starts from the layout at resize start, so going back in the same gesture restores the neighbours.
- It works in every collision mode except `overlap` and `none`, and also in `blocking`.

## Package surface

| Import | Purpose |
| --- | --- |
| `tiled-engine` | Components, helpers, constants, and public types |
| `tiled-engine/core` | Pure layout: collision, drag and resize steps, constraints, geometry, palette insert, grid transfer, and layout edits. No React. |
| `tiled-engine/hooks` | Public React hooks for a custom presentation |
| `tiled-engine/styles.css` | Required runtime styles |
| `tiled-engine/static-grid` | Static layout CSS helpers |
| `tiled-engine/debug` | Development diagnostics provider and overlay |
| `tiled-engine/gsap` | Optional GSAP adapter and `resolveGsapTweenConfig` |
| `tiled-engine/timeline` | Timeline model, validator, compiler, player, and HTML or module export. No React. |
| `tiled-engine/timeline/tools` | `describeTimeline` and `renderTimelineReview` for agents |
| `tiled-engine/timeline/gsap` | Optional GSAP driver for the timeline player (`gsapDriver`) |

```ts
import { proposePaletteInsert, resolveMoveElement } from "tiled-engine/core";
import { useGridLayout } from "tiled-engine/hooks";
```

## Documentation

| Doc | Purpose |
| --- | --- |
| [API reference](docs/api.md) | Public exports by subpath, props, layout model, presets, and timeline |
| [Integration](docs/integration.md) | Consumer setup and runtime boundaries |
| [Guide for coding agents](docs/agent-guide.md) | Add a grid to an existing app and verify it |
| [Setup](https://github.com/gvastethecreator/tiled-engine/blob/main/docs/setup.md) | Local development, build, and release |
| [Debug tools](https://github.com/gvastethecreator/tiled-engine/blob/main/docs/debug.md) | Inspect tile positions and collisions |
| [Contributing](https://github.com/gvastethecreator/tiled-engine/blob/main/docs/contributing.md) | Contribution workflow |
| [Security](https://github.com/gvastethecreator/tiled-engine/blob/main/SECURITY.md) | Vulnerability reporting |

## Development

Use Node 26 and pnpm 12.28.0. Run `pnpm install --frozen-lockfile --ignore-scripts` and `pnpm run verify`. See [AGENTS.md](https://github.com/gvastethecreator/tiled-engine/blob/main/AGENTS.md) for entry points and editing guidance.

## License

MIT © [tiled-engine contributors](https://github.com/gvastethecreator/tiled-engine)
