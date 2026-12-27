# Hooks

Internal hook chain used by `GridEngine` and `ResponsiveGridEngine`:

```text
useContainerWidth
  -> useResponsiveBreakpoint
  -> useGridLayout
  -> useLayoutManager
```

| Hook | Purpose | Tests |
| --- | --- | --- |
| `useContainerWidth` | Measure a container with `ResizeObserver` | `use-container-width.test.tsx` |
| `useResponsiveBreakpoint` | Resolve breakpoint and column count | `use-responsive-breakpoint.test.ts` |
| `useGridLayout` | Manage drag, resize, and collision state | `use-grid-layout*.test.ts` |
| `useLayoutManager` | Add, remove, update, and reorder items | `use-layout-manager.test.ts` |
| `useGridTransfer` | Coordinate a drag between two controlled grids | `use-grid-transfer.test.ts` |

All five hooks ship from the public subpath `the-grid-engine/hooks` (`src/hooks.ts`). See `docs/api.md` for the contract.

Defaults shared by the components live in `src/constants.ts`; stable defaults are re-exported from `src/index.ts`.

Add hook tests under `src/__tests__/` and update this map when the chain changes.
