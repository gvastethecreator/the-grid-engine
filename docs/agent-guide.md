# Add the-grid-engine to an existing app

Use the app’s package manager, state store and test commands. Check the installed version before editing. From an installed package, read this file at `node_modules/the-grid-engine/docs/agent-guide.md`.

## Choose an entry

| Need | Import |
| --- | --- |
| A controlled grid with a measured width | `GridEngine` from `the-grid-engine` |
| Different layouts by container width | `ResponsiveGridEngine` from `the-grid-engine` |
| Move, resize or validate boxes without React | `the-grid-engine/core` |
| Static server output | `the-grid-engine/static-grid` |

Use the [integration example](integration.md) and [API reference](api.md) for exact props. Import only exported package paths. Load `the-grid-engine/styles.css` once for an interactive grid. Add GSAP only when the host uses a GSAP adapter.

## Keep user data intact

- Match React keys to stable, unique `LayoutItem.i` strings. Store positions and sizes in grid cells. Keep the layout in the parent and accept the next layout in `onLayoutChange`.
- Validate saved data before rendering it. For core operations, inspect `status`. Keep the previous layout on rejection and persist accepted results after the gesture ends.
- For a rigid selection use `createDragSession` with an anchor `itemId`, selected `itemIds` and `compactType: null`. Preview with `move` and commit with `stop`. Use `blocking` to keep neighbours fixed.
- For hydration, supply the same initial width and layout on both sides. Give touch users a drag handle when tiles cover a scrolling page.

## Check the integration

Move and resize one tile. Cancel a keyboard move with Escape and check that the previous layout returns. Save a change, reload and check the same ids and positions. Test the narrowest supported width, visible focus and reduced motion. Run the host’s type check and relevant tests.
