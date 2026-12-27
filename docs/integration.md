# Integration guide

How to consume `the-grid-engine` in a React application.

## Install

Use matching versions of React and React DOM (18 or 19). Follow the [install steps](../README.md#install-in-your-app) for the local archive or the npm release when available. Only the GSAP adapters need `gsap`.

For a coding assistant, start with the [agent guide](agent-guide.md).

## Minimal wiring

1. Import `GridEngine` (or `ResponsiveGridEngine`)
2. Import `the-grid-engine/styles.css` once at app root
3. Keep layout state in the parent (`useState` / store)
4. Give each child a stable `key` matching `LayoutItem.i`

```tsx
import { useState } from "react";
import { GridEngine, type Layout } from "the-grid-engine";
import "the-grid-engine/styles.css";

export function Dashboard() {
  const [layout, setLayout] = useState<Layout>([
    { i: "stats", x: 0, y: 0, w: 4, h: 2 },
    { i: "chart", x: 4, y: 0, w: 8, h: 2 },
  ]);

  return (
    <GridEngine
      width={1200}
      cols={12}
      rowHeight={80}
      layout={layout}
      onLayoutChange={setLayout}
      collisionMode="swap"
    >
      <section key="stats">Stats</section>
      <section key="chart">Chart</section>
    </GridEngine>
  );
}
```

## Width measurement

`GridEngine` expects a numeric `width`. Measure the container (ResizeObserver / `use-container-width` patterns) and pass the value down.

## Animation

- Default path uses WAAPI/CSS adapters inside the package
- Optional GSAP: install `gsap`, import `GSAPAdapter` from `the-grid-engine/gsap`, and register it on the grid’s own [animation runtime](./api.md#animation)
- Always respect user reduced-motion preferences in host UI

## Timeline

`the-grid-engine/timeline` plays a grid animation described as data in any DOM element and exports it as one HTML page or an ES module, with no React and no dependencies. `the-grid-engine/timeline/tools` is for agents that build the animation with a person. See the Timeline section of [api.md](./api.md#timeline).

## SSR / static output

Render `GridEngine` with the same width and layout on server and client. `ResponsiveGridEngine` first renders a container and measures it after mounting. Prefer `the-grid-engine/static-grid` when you need layout CSS without interactive drag/resize.

## Debugging

```tsx
import { GridDebugProvider, GridDebugOverlay } from "the-grid-engine/debug";
```

Use debug tools only in development bundles.

## Persistence

Serialize `layout` (and responsive `layouts`) in your own storage. The engine is controlled-component style: parent owns truth.
