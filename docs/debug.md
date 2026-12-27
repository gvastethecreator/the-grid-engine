# Inspect a grid during development

Wrap the grid once. GridEngine draws the overlay from the provider configuration.

```tsx
import { GridDebugProvider } from "the-grid-engine/debug";

<GridDebugProvider initialConfig={{ enabled: true, showGridLines: true, showCoordinates: true }}>
  <Dashboard />
</GridDebugProvider>
```

For a custom grid, render `GridDebugOverlay` inside the provider and a positioned container. Give it the same `layout`, `width`, `cols`, `rowHeight`, `margin` and `containerPadding` as your grid. Use `GridDebugOverlayProps` for the full set of options. Load the usual `the-grid-engine/styles.css` once. Keep diagnostics in development builds.
