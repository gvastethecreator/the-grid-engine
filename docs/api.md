# API reference

The public package name is `the-grid-engine`. Only exports from `src/index.ts` and the documented package subpaths are stable package APIs.

## Core imports

```tsx
import {
  GridEngine,
  ResponsiveGridEngine,
  type GridEngineProps,
  type Layout,
  type LayoutItem,
  type ResponsiveLayouts,
} from "the-grid-engine";
import "the-grid-engine/styles.css";
```

### `GridEngine`

Controlled grid component. The parent owns `layout`; every child key must match a `LayoutItem.i`.

| Prop | Type | Default |
| --- | --- | --- |
| `width` | `number` | required |
| `layout` | `Layout` | required |
| `children` | `ReactNode` | required |
| `cols` | `number` | `12` |
| `rowHeight` | `number` | `150` |
| `margin` | `[number, number]` | `[10, 10]` |
| `containerPadding` | `[number, number] \| null` | `null` (uses margin) |
| `compactType` | `"vertical" \| "horizontal" \| null` | `null` |
| `collisionMode` | `CollisionMode` | `"push"` |
| `resizeNeighbors` | `"push" \| "shrink"` (`ResizeNeighbors`) | `"push"` |
| `isDraggable` | `boolean` | `true` |
| `isResizable` | `boolean` | `true` |
| `keyboardInteractionsEnabled` | `boolean` | `true` |
| `animationEngine` | `"waapi" \| "css" \| "gsap" \| "none"` | `"waapi"` |
| `respectReducedMotion` | `boolean` | `true` |
| `reducedMotion` | `"system" \| "always" \| "never"` (`ReducedMotionMode`) | `"system"` |
| `durationScale` | `number` (finite, ≥ 0) | `1` |
| `feedbackPreset` | `"subtle" \| "marked" \| "expressive"` | `"marked"` |
| `feedbackStyle` | `{ handle?, drop? }` with `{ color?, opacity?, thickness? }` | — |
| `motion` | `{ liftScale?, tilt?, settleDuration?, settleEasing? }` | from `feedbackPreset` |
| `onLayoutChange` | `(layout: Layout) => void` | — |

See `GridEngineProps` for the full typed contract, including callbacks, controls, drag physics, collision tuning, accessibility labels, layout constraints, palette drop, and custom position strategies.

### Collision policy

Use one `collisionMode`: `"push"` | `"swap"` | `"fluid"` | `"none"` | `"overlap"` | `"blocking"`. Do not combine it with `allowOverlap` or `preventCollision`. `overlap` keeps layered items and skips compaction. `blocking` refuses occupied targets.

In `swap` mode, `adaptiveSwap` defaults to `true` in the component, hook and core. Two differently sized items exchange boxes if their constraints allow it. Set it to `false` to preserve sizes. Below the swap threshold the preview tries the same push as the drop. A deliberate activation delay can temporarily show the pending swap.

A free drag (`compactType: null`, excluding `fluid`) checks each changed box against the entire board. Unchanged layers and legacy overflow stay put. Duplicate ids and malformed geometry still fail validation. Keep validating imported snapshots. A vertical push that exceeds `maxRows` tries nearby free positions for the displaced neighbours, including sideways. This is a greedy search. It can refuse a move that would require repacking the board.

### Touch scrolling

Full-tile dragging reserves the tile for pointer movement. To scroll the page over a tile, use `dragHandleConfig={{ enabled: true, size: 28 }}`. Drag by the handle, resize by the corner, and swipe anywhere else. With a custom `draggableHandle` selector, put `touch-action: none` on the handle itself. Links remain interactive. An SVG `<use href>` inside a tile can start a drag.

### Resize into neighbours

`resizeNeighbors` sets what neighbours do when a resize grows into them. `"push"` (default) moves them out of the way. With `"shrink"` they give up cells instead:

- Each neighbour gives the side that loses the fewest cells, down to its `minW`/`minH` (1×1 by default) and within its constraints. Ties go left, right, top, bottom.
- `static` and `isResizable: false` items give none.
- The resize stops at the largest size that fits, and at the grid edge. Neighbours do not cascade into each other.
- Going back within the same gesture gives the neighbours their size back.
- It also works with `"swap"` and `"blocking"`. It has no effect in `"overlap"` and `"none"`.
- In `GridEngine` the tile being resized stays on its cells instead of following the pointer.

### Collision tuning props

Five flat props tune collision work. They keep their names and stay ungrouped until 0.2.0.

| Prop | Default | What it does |
|---|---|---|
| `collisionThrottleMs` | `0` | Minimum ms between two resolved drag moves. The animation frame is the only limit at 0. |
| `collisionMaxIterations` | `50` | Collision iterations per drag or resize preview frame. The drop has no limit. |
| `collisionMaxPushItems` | `50` | Items pushed in a cascade per preview frame. The drop has no limit. |
| `collisionEnableCache` | `true` | Caches collision lookups and turns on the spatial grid. |
| `collisionSpatialGridThreshold` | `5` | Item count from which the spatial grid is used (needs `collisionEnableCache`). |

The swap thresholds (`swapEnterThreshold`, `swapExitThreshold`, `swapActivationDelayMs`) are separate and only apply to `collisionMode="swap"`.

### Drag follow and physics

A pointer-dragged tile follows the pointer 1:1 in the same frame. The tile writes its own `transform`, so a move costs no React render (the lift scale and tilt of [drag motion](#drag-motion) included). `dragPhysics` adds motion on top of that:

| Field | Default | What it does |
|---|---|---|
| `strength` | `0.08` | Skew in degrees for each px the pointer covers in 100 ms. The tile leans against its velocity and straightens when the pointer stops. |
| `maxSkewDeg` | `4.5` | Skew clamp per axis. `0` turns the skew off. |
| `smoothingMs` | `0` | Time constant of the follow smoothing, the same at any frame rate. About 3× this value covers 95% of a jump. `0` is 1:1. |

`dragPhysics: true` uses the defaults. When `dragPhysics` is unset, `motion.tilt` (3° with the `"expressive"` preset, otherwise 0) sets `maxSkewDeg` with a `strength` of `0.015`; a `dragPhysics` value, `false` included, replaces it. Reduced motion turns the physics off.

### Callbacks

`onDrag`, `onResize`, `onDragStop`, and `onResizeStop` use the computed layout and item for that phase, plus the native event and the originating tile element. `outcome` is `"accepted"` | `"cancelled"` | `"rejected"` | `"no-op"` | `"preview"`. The live region calls `formatAnnouncement` with `accepted` for an applied move or resize and `cancelled` for a cancellation. Handing a drag to another grid silently clears the origin preview. Rejected and unchanged stops never announce success. Keyboard move/finish/cancel pass the real key event; `null` is only for programmatic work or pointer-session Escape. `onLayoutChange` fires once for an accepted layout that actually changed. `useGridLayout` exposes `layoutDiagnostic` when an external snapshot is structurally invalid.

### Pure core and hooks

```ts
import { applyLayoutConstraints, proposePaletteInsert, proposeGridTransfer } from "the-grid-engine/core";
import { useGridLayout, useGridTransfer } from "the-grid-engine/hooks";
```

`the-grid-engine/core` has no React or DOM types. Public core inputs accept `LayoutInput` (readonly arrays/items/handles). Results stay mutable `Layout` where the documented result type is a new layout.

`createGridGeometry({ cols, width, rowHeight, margin, containerPadding })` is the grid's pixel geometry, the same one `GridEngine` renders with: `itemRect` (rounded px), `itemLinearRect` (`percent% + px`, as in `generateGridCss`), `cellAt`, `sizeAt`, `containerHeight`, and `clientToLocal`. Without `containerPadding`, the padding is equal to `margin`. `resolveGridPadding(margin, containerPadding)` is that padding rule on its own. Types: `GridGeometry`, `GridGeometryInput`, `GridRect`, `GridLinearRect`, `GridLinearLength`, `GridBox`, `GridPoint`.

`LayoutPolicy` is one grid's layout rules: `cols`, `maxRows`, `compactType`, `collisionMode`, `resizeNeighbors`, shared `constraints`, per-item `itemConstraints` (`ItemConstraintsMap`), and the preview collision budget. `resolveLayoutOperation(policy, base, operation)` resolves one `LayoutOperation` under that policy and returns a `LayoutResolution`:

| `kind` | What it is | Differences |
|---|---|---|
| `programmatic` | `setLayout` | Rejected snapshots keep `base`. |
| `external` | the controlled `layout` prop | Same rules as `programmatic`. A rejected snapshot still returns a layout valid for the current policy (for example after `cols` change), with no overlaps. |
| `resize-frame` | one resize preview | Bounded collision budget. |
| `resize-stop` | the end of a resize | No budget; an impossible target keeps `lastValidDraft`. |
| `insert` | a palette drop | Same as `proposePaletteInsert`. |

`insertLayoutItem(policy, layout, item)`, `removeLayoutItem(layout, itemId, policy?)` and `setItemLayer(layout, itemId, "front" | "back")` are the pure layout edits behind `useLayoutManager`. `insertLayoutItem` follows `policy` like a palette drop (without `x`/`y` the item takes the first free slot) and returns a `LayoutResolution`. `removeLayoutItem` compacts only when you pass a `policy` with `compactType`. `useLayoutManager` stays in `the-grid-engine/hooks` as a thin wrapper over them.

`resolveGridResize` is the resize step on its own (`phase: "frame"` or `"stop"`, with `ResizeTarget`). `GridEngine` and `useGridLayout` use these same functions. `resolveResizeOperation` takes `resizeNeighbors` too.

`createDragSession({ policy, originalLayout, itemId, clock })` is one drag gesture with its time rules (swap delay and hysteresis, optional `throttleMs`). With a fixed `clock`, a recorded gesture replays the same way. `move(target)` and `wake()` return a `DragSessionStep`: the `preview`, `invalid`, and `wakeAt` (when to call `wake()`; the session sets no timers). `stop()` resolves the drop. `useGridLayout` runs every drag through it.

For a rigid selection pass `itemIds` to `createDragSession` or `resolveGridDrag`. The app manages selection. Target coordinates refer to `itemId`, which is always included. All members translate by the same distance, keeping their sizes and gaps. Missing or static members and positions outside the board or constraints refuse the whole move.

```ts
const drag = createDragSession({
  policy: { cols: 8, maxRows: 6, compactType: null, collisionMode: "push" },
  originalLayout: layout,
  itemId: "photo",
  itemIds: ["photo", "caption"],
})
const { preview, invalid } = drag.move({ x: 2, y: 1 })
const result = drag.stop()
```

Use a non-compacting policy for groups. `blocking` refuses occupied cells, `overlap` and `none` allow layers, `push` relocates neighbours and `swap` first tries the vacated positions. Group swaps skip single-item activation delays, size changes and thresholds. Compaction and `fluid` can break a selection apart, so grouped moves reject those policies.

With `compactType: null` on a non-fluid grid, a resize or insert leaves unrelated overlaps and overflow intact. Each changed tile must still fit and respect the collision mode. Transfers and compacting operations validate the whole layout.

With no explicit position, `insertLayoutItem` searches in reading order inside the intersection of grid and item regions. Use `compactType: null` to keep the slot. A full region rejects the insert. To repeat content, supply one new id per insert and stop on rejection. The app owns asset creation and undo.

Drag moves are limited only by the animation frame: `GridEngine` resolves the last pointer move of each frame. `collisionThrottleMs` (default 0) adds a minimum time between resolutions; a move inside that window still resolves when it ends. An active drag resolves the release position even when it differs from the last pointer move. While the drag target is refused (an occupied cell in `blocking`, a cell outside `allowedRegion`, a push past `maxRows`), `dragState.isInvalid` is true: the placeholder stays on the last valid cell with the invalid style, the cursor is `not-allowed`, and the live region announces it (`formatAnnouncement` kind `"blocked"`). A preview cut short by the collision budget is not invalid, because the drop resolves it without a budget.

`the-grid-engine/hooks` is the public React interaction seam without `GridEngine`. `useGridLayout.setLayout` returns a proposal; the displayed layout stays on the controlled snapshot until the parent accepts it.

`useGridTransfer` is the pointer coordinator for a joint origin/destination proposal. It starts only from a primary-button drag on an eligible origin tile, not from resize handles, buttons, or static/non-draggable items. Hidden or zero-size destinations do not accept a drop. `proposeGridTransfer` remains the pure resolver.

Palette insertion uses `droppingItem` plus `onPaletteDrop`. Optional `droppingPointerId` binds the initiating pointer; otherwise the engine adopts the last primary `pointerdown` (a grid listens for it only while it has `onPaletteDrop` or a `droppingItem`). Equal `droppingItem` rerenders keep that owner. Insertion policy follows `collisionMode`: `overlap`/`none` keep layers and skip compaction; `blocking` rejects occupied cells; `push`/`fluid`/`swap` use the shared resolver. Omitted `compactType` defaults to `vertical` for those modes; explicit `compactType={null}` disables compaction.

### Renamed props

If you used the earlier unpublished code, these names changed. There is no alias for the old names.

| Earlier code | Current API |
| --- | --- |
| `dragThreshold` | `dragMinDistance` |
| `resizeHandles` | `resizeHandleConfig` |
| `showItemControls` / `controlsPosition` | `controlsConfig` (corner: `controlsConfig.position`) |
| `allowOverlap={true}` | `collisionMode="overlap"` |
| `preventCollision={true}` | `collisionMode="blocking"` |
| `autoLayout` returning a layout array | `LayoutResolution` (`applied` / `unchanged` / `rejected`) |
| six-argument stop callbacks | same arguments plus `outcome` |
| global `registerAdapter` for GSAP | `createAnimationRuntime()` + `animationRuntime` on `GridEngine` |
| palette / transfer host logic | `droppingItem` + `onPaletteDrop`, or `useGridTransfer` |

### `ResponsiveGridEngine`

Measures its container and selects a layout by breakpoint. It accepts the shared `GridEngine` behavior props without `width`, `layout`, or scalar `cols`.

```tsx
import { ResponsiveGridEngine, type ResponsiveLayouts } from "the-grid-engine";

const layouts: ResponsiveLayouts = {
  lg: [{ i: "a", x: 0, y: 0, w: 4, h: 2 }],
  md: [{ i: "a", x: 0, y: 0, w: 4, h: 2 }],
  sm: [{ i: "a", x: 0, y: 0, w: 6, h: 2 }],
  xs: [{ i: "a", x: 0, y: 0, w: 4, h: 2 }],
  xxs: [{ i: "a", x: 0, y: 0, w: 2, h: 2 }],
};

export function ResponsiveDashboard() {
  return (
    <ResponsiveGridEngine layouts={layouts} rowHeight={80}>
      <section key="a">Item A</section>
    </ResponsiveGridEngine>
  );
}
```

Default breakpoints: `lg: 1200`, `md: 996`, `sm: 768`, `xs: 480`, `xxs: 0`.

## Layout model

```ts
interface LayoutItem {
  i: string;
  x: number;
  y: number;
  w: number;
  h: number;
  minW?: number;
  maxW?: number;
  minH?: number;
  maxH?: number;
  static?: boolean;
  isDraggable?: boolean;
  isResizable?: boolean;
  isBounded?: boolean;
  resizeHandles?: ResizeHandleAxis[];
  z?: number;
}

type Layout = LayoutItem[];
type LayoutInput = readonly LayoutItem[];
```

## Collision modes

- `push` (default): moves collisions away from the active item.
- `swap`: swaps a valid candidate and falls back to push.
- `none`: skips collision resolution and automatic compaction. Use `overlap` when layered items should remain.
- `fluid`: uses push resolution and vertical compaction during each drag frame and at drag stop.
- `overlap`: keeps layered items (ordered by `z`) and skips compaction.
- `blocking`: refuses a target that is already occupied.

There is no `smart` or `custom` mode. Use `swap` or `push` instead of `smart`, and `PositionStrategy` or a mode above instead of `custom`.

## Styling tokens

`the-grid-engine/styles.css` reads the interaction feedback from `--grid-engine-*` custom properties. Set them on `.grid-engine`, on a wrapper, or on `:root`. The defaults sit in `:where(:root)`, which has zero specificity, so any consumer declaration wins.

| Token | Controls | Default |
| --- | --- | --- |
| `--grid-engine-accent` | Focus, active handles, and drop feedback | `#3b82f6` |
| `--grid-engine-danger` | Invalid drop and delete hover | `#ef4444` |
| `--grid-engine-handle-color` | Resize and drag handle glyphs, corner marks, edge bars | near black / white in dark |
| `--grid-engine-handle-contrast` | Halo and drag-handle chip behind the handle color | white / black in dark |
| `--grid-engine-handle-opacity` | Opacity of a shown handle (hover, focus) | `0.9` |
| `--grid-engine-handle-thickness` | Edge bar thickness; corner stroke is half | `4px` |
| `--grid-engine-focus-color` | Focus ring | falls back to `--grid-engine-accent` |
| `--grid-engine-focus-width` | Focus ring width | `2px` |
| `--grid-engine-drop-color` | Placeholder and drop preview border and tint | falls back to `--grid-engine-accent` |
| `--grid-engine-drop-opacity` | Drop tint opacity (invalid stripes use 2.5×) | `0.14` (`0.18` dark) |
| `--grid-engine-drop-thickness` | Drop border width | `2px` |
| `--grid-engine-drop-radius` | Drop corner radius | `8px` |
| `--grid-engine-item-radius` | Corner radius of the tile box: the drag shadow and focus ring follow it. Match your tile content | `8px` |
| `--grid-engine-lift-shadow` | Shadow of the dragged tile | `0 20px 40px -10px rgb(0 0 0 / 0.25)` |
| `--grid-engine-control-bg`, `--grid-engine-control-color`, `--grid-engine-control-hover-bg` | Item controls (lock, delete) | light / dark pairs |
| `--grid-engine-ease-out` | Feedback, pickup, release, settle, and resize easing | `cubic-bezier(0.23, 1, 0.32, 1)` |
| `--grid-engine-ease-in-out` | Symmetric moves | `cubic-bezier(0.77, 0, 0.175, 1)` |
| `--grid-engine-ease-spring` | The `linear()` curve of `animationEasing: "spring"` with the default spring (stiffness 600, damping 40) | `linear(0, …, 1)` |
| `--grid-engine-duration-feedback` | Hover, handle, control, placeholder, and shadow fades | `120ms` |
| `--grid-engine-duration-lift` | Pickup of the dragged tile | `100ms` |
| `--grid-engine-duration-release` | Glide of a released tile to its cell with the default preset; each preset and `motion.settleDuration` set the runtime value | `300ms` |
| `--grid-engine-duration-settle` | Settle after the release glide | `96ms` |
| `--grid-engine-duration-reflow` | Reflow of the other tiles (matches the `animationDuration` default) | `300ms` |
| `--grid-engine-duration-resize` | Resize follow | `80ms` |

Under `prefers-reduced-motion: reduce`, every duration except `--grid-engine-duration-feedback` is `0ms`: tiles jump to place, and shadow and opacity feedback still fade. With `respectReducedMotion` (default `true`) each grid holds one media-query listener and follows system changes live.

`reducedMotion` forces the mode: `"always"` runs the reduced path whatever the system says (it also wins over `respectReducedMotion={false}`), `"never"` runs full motion, and `"system"` (default) follows the preference as above. `respectReducedMotion={false}` is the same as `"never"`. A forced mode holds no media-query listener and sets `data-reduced-motion="always"` or `"never"` on `.grid-engine`, so the stylesheet's reduced rules follow the grid, not the system.

`durationScale` multiplies every motion duration the grid uses: reflow (`animationDuration`), lift, release glide (`motion.settleDuration`), settle, resize, feedback fades, and the `dragPhysics.smoothingMs` follow, in the WAAPI, CSS and GSAP engines. `4` plays everything four times slower; an invalid value (not finite, or negative) is `1`. Reduced motion still wins: spatial phases stay `0ms` and only feedback is scaled.

With `durationScale` other than `1` or a forced mode, the grid writes the six `--grid-engine-duration-*` values on its root (each token times the scale, spatial ones `0ms` when reduced). A `:root` override of those tokens then does not reach that grid; set them on the grid's `style` instead.

Dark values apply with `prefers-color-scheme: dark` (unless `:root[data-theme="light"]`), with `:root[data-theme="dark"]`, or inside an element with the `.dark` class.

### Feedback presets and settings

`feedbackPreset` picks the look of handles and drop feedback. `GridEngine` writes it as `data-feedback-preset` on `.grid-engine`, so CSS can target it too.

| Preset | Handles | Drop target |
| --- | --- | --- |
| `"marked"` (default) | 24px grip chip, corner marks and edge bars on hover or focus, 2px hover ring | Dashed 2px border with a tint; invalid is solid red with stripes |
| `"subtle"` | Only the corner mark on hover (each handle shows when the pointer is on it), lighter grip chip, no hover ring | Tint without a border; invalid keeps the stripes |
| `"expressive"` | Round handles on corners and edges, solid round grip chip, full-strength hover ring | Solid border with a halo; invalid uses the danger color |

All three read the same tokens. `feedbackStyle` sets the handle and drop tokens on the grid element:

```tsx
<GridEngine
  feedbackPreset="expressive"
  feedbackStyle={{
    handle: { color: "#f59e0b", opacity: 1, thickness: 6 }, // --grid-engine-handle-*
    drop: { color: "rgb(16 185 129)", opacity: 0.3, thickness: "0.25rem" }, // --grid-engine-drop-*
  }}
  /* … */
/>
```

A number `thickness` is in px. A set field applies in light and dark; an unset field keeps the stylesheet value. A `--grid-engine-*` declaration in `style` wins over `feedbackStyle`. The `"subtle"` drop target has no border, so `drop.thickness` does not change it. The halo behind a handle uses `--grid-engine-handle-contrast`; set it in CSS when a custom handle color needs a different halo.

### Drag motion

Each preset also brings its drag motion. `MOTION_PRESETS` (root export) holds the values, and the `motion` prop overrides any field:

| Preset | Lift (`liftScale`) | Tilt (`tilt`) | Drop glide (`settleDuration`, `settleEasing`) |
| --- | --- | --- | --- |
| `"subtle"` | `1`: shadow only | `0` | `180` ms, `"ease-out"` (`--grid-engine-ease-out`) |
| `"marked"` (default) | `1.02` with the shadow | `0` | `300` ms, `"spring"` (`--grid-engine-ease-spring`, 1.2 % overshoot) |
| `"expressive"` | `1.03` with the shadow | up to `3`° from the pointer velocity | `300` ms, `"spring"` |

```tsx
<GridEngine feedbackPreset="subtle" motion={{ liftScale: 1.01, settleDuration: 220 }} /* … */ />
```

The lift grows over `--grid-engine-duration-lift` (100 ms, ease-out). When a swap changes tile size, the grab point stays at the same fraction of its width and height. Lift and tilt pivot on the grab point, and on drop they settle back with the glide. No preset has momentum: inertia fights aiming at a cell. Under reduced motion (with `respectReducedMotion`) there is no lift scale and no tilt, and the tile jumps to its cell; the shadow still fades. An invalid field (not a finite number, or a negative one) keeps the preset value.

## Animation

WAAPI and CSS adapters ship in the core package. Give each grid an instance runtime. GSAP is optional:

```ts
import { createAnimationRuntime, GridEngine } from "the-grid-engine";
import { GSAPAdapter } from "the-grid-engine/gsap";

const runtime = createAnimationRuntime();
runtime.register(GSAPAdapter);

<GridEngine animationRuntime={runtime} animationEngine="gsap" layout={layout} width={1200}>
  {children}
</GridEngine>
```

Install `gsap` in the consumer before using `the-grid-engine/gsap`. `registerAdapter` remains a debug/global helper; do not use it to isolate two grids.

`the-grid-engine/gsap` also exports `resolveGsapTweenConfig({ duration, easing, stiffness, damping, mass })`, the timing the adapter gives each tween: `durationSec` (`duration` in ms ÷ 1000, default 300 ms) and `ease`. `ease` is a GSAP ease name for named easings, or a function for `"spring"` (the same baked curve as WAAPI and CSS; the spring keeps the caller's duration). Use it to run your own GSAP tween with the grid's timing.

## Constraints

`layoutConstraints` on `GridEngine` and `applyLayoutConstraints` in core share one pipeline: bounds, aspect ratio, snap, region, then global `custom`, then per-item `itemConstraints`. After a custom transform the same rules are checked again. A custom callback cannot change item ids or move a `static` tile. Aspect ratio applies to resize, drop, transfer, and programmatic updates.

Palette insertion passes `drop` and cross-grid transfer passes `transfer` to custom constraints throughout collision resolution, including the default `push` policy and displaced neighbors. Direct `resolveGridDrag` consumers can set `config.operation` for the initiating operation; it defaults to `drag`.

Resize previews use a bounded collision budget. Finishing the gesture resolves the last received target even when that preview exceeded its budget. An impossible final target preserves the last valid preview; cancellation restores the starting layout.

## Static grid

```ts
import { generateGridCss } from "the-grid-engine/static-grid";

const css = generateGridCss({ layouts });
```

This subpath exports `DEFAULT_BREAKPOINTS`, `generateGridCss`, `resolveStaticGridItemMetrics`, and their public types.

## Timeline

`the-grid-engine/timeline` describes a grid animation as data, compiles it to keyframe tracks, plays it in the DOM, and exports it as standalone HTML or an ES module. No React; only the player touches the DOM.

```ts
import { compileTimeline, validateTimeline, type TimelineDocument } from "the-grid-engine/timeline";

const doc: TimelineDocument = {
  format: "the-grid-engine/timeline",
  version: 1,
  geometry: { cols: 12, rowHeight: 60, margin: [12, 12] },
  tiles: [{ id: "a", label: "Revenue" }, { id: "b", label: "Users" }],
  steps: [
    { id: "s0", layout: [{ i: "a", x: 0, y: 0, w: 4, h: 2 }], hold: 400 },
    {
      id: "s1",
      layout: [{ i: "a", x: 6, y: 0, w: 4, h: 2 }, { i: "b", x: 0, y: 0, w: 6, h: 2 }],
      easing: { type: "spring", stiffness: 170, damping: 12 }, // a spring sets its own duration
      overrides: { b: { delay: 150 } },
    },
  ],
};

const { valid, diagnostics } = validateTimeline(doc); // each diagnostic has path, message, fix
const compiled = compileTimeline(doc); // duration, steps (start, reached, end), one track per tile
```

- Each step stores the full layout reached at its end. The first step only holds. A later step lasts as long as its slowest changing tile, then holds for `hold` ms.
- A tile missing from a step's layout is hidden. It enters and exits in place (`enter`/`exit`: `"fade"` default, `"scale"`, `"none"`), at its nearest visible box.
- Per tile: `delay` = `overrides[id].delay`, else `stagger` × its index among the tiles that change. Duration = the override, else a spring's settle time, else the step `duration` (default 300 ms). Easing defaults to `--grid-engine-ease-in-out`.
- `poster` names the still step (default the last). `loop` defaults to false.
- Tile and step ids use letters, digits, `_` and `-`. Tile colors cannot contain `;`, braces, quotes, or angle brackets.
- Keys with the same time in a track are a jump: the state before, then the state after.
- Run `migrateTimeline` on stored JSON, then `validateTimeline`. `compileTimeline` checks only format, version, easings, and that every tile appears; it throws `TimelineError`.
- `bakeSpring(params)` returns the CSS `linear()` easing of a spring and its settle time in ms.

#### Breakpoints

A timeline can set its layout per breakpoint, like `ResponsiveGridEngine`. Both fields are optional and stay in model version 1.

```ts
const responsive: TimelineDocument = {
  ...doc,
  breakpoints: { lg: { minWidth: 900 }, sm: { minWidth: 0, cols: 4 } }, // cols defaults to geometry.cols
  steps: [
    { id: "s0", layout: [{ i: "a", x: 0, y: 0, w: 4, h: 2 }], layouts: { sm: [{ i: "a", x: 0, y: 0, w: 4, h: 2 }] }, hold: 400 },
    {
      id: "s1",
      layout: [{ i: "a", x: 6, y: 0, w: 4, h: 2 }, { i: "b", x: 0, y: 0, w: 6, h: 2 }],
      layouts: { sm: [{ i: "b", x: 0, y: 0, w: 4, h: 2 }, { i: "a", x: 0, y: 2, w: 4, h: 2 }] },
    },
  ],
};
```

- The stage width picks the breakpoint with the engine's resolver: the widest breakpoint whose `minWidth` fits; the narrowest one also applies below its `minWidth`.
- In each step, a breakpoint shows its own `layouts[name]`, else the closest larger breakpoint's, else `layout`. Each step is a full snapshot, so give `layouts[name]` in every step where the breakpoint needs its own layout.
- Timing is shared: a tile that changes at any breakpoint takes its stagger slot and its time at all of them, so every breakpoint has the same step times and duration.
- `validateTimeline` checks names, widths (no two equal), `cols`, unknown names in `layouts`, each `layouts[name]` against that breakpoint's columns, and layouts a breakpoint inherits that do not fit its columns (`steps[2].layouts.md`, with the fix).
- `compileTimeline` keeps `tracks` for `layout` and adds `breakpoints`: one `{ name, minWidth, geometry, height, tracks }` per breakpoint, widest first. Without `breakpoints` it is empty and the rest of the result is unchanged.

### Player

When `reducedMotion` is omitted, a running timeline pauses in place if the system switches to reduced motion. Call `play()` to resume and `destroy()` when the stage unmounts.

```ts
import { createTimelinePlayer, renderTimelineTile } from "the-grid-engine/timeline";

const player = createTimelinePlayer(doc, stageElement, { units: "px", autoplay: true });
player.seekStep(1); // the moment step 1 reaches its layout
player.pause();
player.seek(800);
player.setRate(0.5);
const off = player.on("step", (index) => console.log("step", index));
player.destroy(); // removes the tiles and restores the stage style
```

- The player adds one `div.tl-tile[data-tile]` per tile (absolute position, `box-sizing: border-box`) and sets the stage height to the tallest step. Style the tiles with your own CSS; `style.background` and `style.color` of each tile are applied inline.
- Every track runs on one clock: one animation per tile, all with the full duration. `pause`, `seek`, `loop`, and `rate` act on all of them.
- `units: "px"` (default) animates `transform` and px sizes and rebuilds the keyframes when the stage resizes. `units: "linear"` animates `left`/`width` as `calc(% + px)`, the same keyframes as the exports, and rebuilds them only when the breakpoint changes.
- With breakpoints, the stage width picks the breakpoint (`player.breakpoint` names it). A resize across one swaps every track's keyframes and the stage height, and keeps the time and the play state.
- Under `prefers-reduced-motion: reduce`, the player shows the poster step and does not autoplay; `play()` still plays.
- Default tile content: the label in `<strong>`, then the text in `<span>` or the image. HTML content is left out to keep the sanitizer out of the runtime bundle; pass `renderTile: renderTimelineTile` to render it sanitized, or your own `renderTile(tile, element)`.
- `driver` defaults to `waapiDriver` (Web Animations). A driver implements `createTrack(element, keyframes, { duration, loop, rate })` and returns a paused track with `play`, `pause`, `seek`, `currentTime`, `setKeyframes`, `setTiming`, `finished`, and `cancel`. `timelineKeyframes(compiled, keys, units, width)` builds the keyframes for a custom driver.
- Where the browser cannot parse `linear()` (before Chrome 113, Firefox 112, Safari 17.2), `waapiDriver` plays springs with `cubic-bezier(0.22, 1, 0.36, 1)`.
- The runtime path (`compileTimeline` + `createTimelinePlayer` + `waapiDriver`) is about 5.4 KB gzip, breakpoint support included (about 0.6 KB of it).

#### GSAP driver

`the-grid-engine/timeline/gsap` exports `gsapDriver`, which plays the same tracks with GSAP. Install `gsap` first; `the-grid-engine/timeline` itself never imports it.

```ts
import { createTimelinePlayer } from "the-grid-engine/timeline";
import { gsapDriver } from "the-grid-engine/timeline/gsap";

const player = createTimelinePlayer(doc, stage, { driver: gsapDriver });
```

- Each track is a paused `gsap.timeline` with one tween per keyframe segment, on GSAP's ticker (`gsap.globalTimeline` controls reach it). The player API, reduced motion, and resize handling are the same as with `waapiDriver`.
- Every segment uses its exact CSS curve: the baked spring `linear()`, `cubic-bezier()`, the CSS keywords, and `steps()`. In the browser it draws the same frames as `waapiDriver` within 0.1 px. It does not need `linear()` support, so springs keep their overshoot in every browser.
- The driver adds about 2.1 KB gzip on top of the runtime, plus GSAP.

### Export

```ts
import { exportTimelineHtml, exportTimelineModule } from "the-grid-engine/timeline";

const html = exportTimelineHtml(doc, { title: "Q3 layout", controls: true });
const moduleSource = exportTimelineModule(doc); // `export const timeline` + `mount(stage, options)`
```

- `exportTimelineHtml` returns one HTML page with no dependencies. It animates with CSS `@keyframes` only, so it opens from `file://` and works without its script. Widths are `calc(% + px)` and follow the page; heights are fixed px, like `/static-grid`.
- `controls` (default true) adds Play/Pause, a scrub bar, and the time with the current step id, driven by a small inline script. `#t=1234` in the URL pauses the page at 1234 ms, on load and on every hash change, so plain links can jump to a moment.
- Under `prefers-reduced-motion: reduce` the page shows the poster step until the user presses Play.
- `linear()` springs get a `cubic-bezier(0.22, 1, 0.36, 1)` declaration before them; a browser without `linear()` keeps that one.
- `exportTimelineModule` returns an ES module with no imports: `timeline` (the document) and `mount(stage, { autoplay, reducedMotion })`, which adds the tiles and plays them with the Web Animations API in `% + px` units. It returns `{ animations, play, pause, seek, destroy }`.
- With breakpoints, the HTML page makes the stage a size container: the narrowest breakpoint's rules apply by default, each wider one overrides them in `@container (min-width: …)` with its own `@keyframes` and stage height. Crossing a breakpoint restarts the CSS animations; the controls script puts them back at their time and play state. The module embeds the frames of each breakpoint and the engine's resolver, and swaps the keyframes on resize, keeping the time.
- User content is safe in both: text, labels, ids and the title are escaped; HTML content goes through `sanitizeHtml`; image URLs with `javascript:`, `vbscript:` or non-image `data:` are left out; a CSS value that could leave its declaration throws `TimelineError`; embedded JSON escapes `<`.
- `sanitizeHtml(html)` keeps simple text tags (`b`, `strong`, `i`, `em`, `p`, `br`, `span`, `div`, lists, headings, `code`, `pre`, `blockquote`, …) with only `class` and `title`. It removes comments and every other tag, and removes `script`, `style`, `svg`, `iframe` and similar with their content. It closes open tags.

### Agent tools: build, validate, describe, review, export

`the-grid-engine/timeline/tools` helps an agent make an animation with a person, without a visual editor. It is a separate subpath, so a player bundle never includes it.

```ts
import { compileTimeline, exportTimelineHtml, exportTimelineModule, validateTimeline } from "the-grid-engine/timeline";
import { describeTimeline, renderTimelineReview } from "the-grid-engine/timeline/tools";

// 1. Build: write the JSON (here the 5-tile demo from the spike: move, spring resize, staggered reorder, one tile entering).
const doc = JSON.parse(source);

// 2. Validate: each diagnostic has a path, a message and a fix. Fix the errors, then validate again.
const { valid, diagnostics } = validateTimeline(doc);

// 3. Describe: plain text to explain the animation without rendering it.
describeTimeline(doc);
// 5 tiles, 4 steps, 4346 ms, loops. Grid: 12 columns, rows 60 px, gaps 12×12 px. Poster: s3.
// Tiles: a "A · Revenue", b "B · Users", c "C · Latency", d "D · Errors", e "E · New".
// s2 "Resize B (spring)": 1400–2326 ms, then holds 300 ms
//   - b moves (4,0)→(0,0) and resizes 4×2→8×2: +0 ms, 926 ms, spring (stiffness 170, damping 12)
// s3 "Reorder C/D, E enters": 2626–3746 ms, then holds 600 ms
//   - e enters (fade) at (6,4) 6×1: +320 ms, 800 ms, cubic-bezier(0.65, 0, 0.35, 1)

// 4. Review: one HTML page to show the person; publish it wherever you show pages.
const page = renderTimelineReview(doc, { title: "Timeline review: dashboard intro" });

// 5. Export the reviewed document.
const json = JSON.stringify(doc, null, 2);
const html = exportTimelineHtml(doc, { title: "Dashboard intro" });
const moduleSource = exportTimelineModule(doc);
```

- Name tiles and steps by id. The description and the review page use ids as stable tags, so feedback like "at s2, b enters earlier" maps straight to `steps[id="s2"].overrides.b.delay`.
- `describeTimeline` lists, per step, each tile that changes (enters, exits, moves, resizes, changes layer) with its delay from the step start, its duration, and its easing. `summarizeTimeline` returns the same as data. With breakpoints, the overview lists them, each step starts with the layout each breakpoint shows (`breakpoints: lg → layout, sm → layouts.sm`), and lines start with `[lg, md]` when breakpoints differ.
- The review page has the preview (play, pause, scrub, and one link per step: `#t=<ms>` pauses at the moment that step reaches its layout), a still frame per step drawn with CSS only (changed tiles outlined, leaving tiles dashed), the tiles with their colors, and the text summary. With breakpoints, each step has one frame per breakpoint, captioned with its name, columns and the layout it shows. It follows the light or dark system theme and, under reduced motion, shows the poster step until Play.
- The review page escapes and sanitizes user content like the HTML export. `meta` adds `<meta>` tags for the host that shows the page (escaped).

## Debug surface

```tsx
import { GridDebugProvider, GridDebugOverlay } from "the-grid-engine/debug";
```

These helpers are for development tooling. See [debug.md](https://github.com/gvastethecreator/the-grid-engine/blob/main/docs/debug.md).

## Export inventory

Name and one line for every runtime export, by subpath. Types are listed in each entry's `.d.ts`.

### `the-grid-engine` (root)

- `GridEngine`: controlled grid component.
- `ResponsiveGridEngine`: grid that measures its container and picks a layout by breakpoint.
- `DEFAULT_BREAKPOINTS`, `DEFAULT_COLS`, `DEFAULT_ROW_HEIGHT`: layout defaults.
- `MOTION_PRESETS`: drag motion of each feedback preset.
- `createAnimationRuntime`: per-grid animation adapter registry.
- `registerAdapter`: global adapter registry (debug helper).
- `autoLayout`, `findOptimalStrategy`: rearrange a layout with a strategy; score the strategies.
- `generateGridCss`, `resolveStaticGridItemMetrics`: static CSS for a grid and the box of one item.
- `calcGridColWidth`: width of one column in px.
- Types: the public props, layout, feedback, and motion types (`GridEngineProps`, `Layout`, `FeedbackPreset`, `MotionSettings`, …).

### `the-grid-engine/core` (no React)

- Layout edits: `cloneLayout`, `cloneLayoutItem`, `getLayoutItem`, `insertLayoutItem`, `removeLayoutItem`, `setItemLayer`.
- Collision and compaction: `collides`, `collectChangedIds`, `collectOverlappingIds`, `compact`, `compactForCollisionPolicy`, `compactTypeForCollisionPolicy`, `correctBounds`, `moveElement`, `resolveMoveElement`, `resolveResizeOperation`, `evaluateLayoutCandidate`.
- Diagnostics: `diagnoseLayoutSnapshot`, `diagnoseLayoutStructure`.
- Operations: `resolveLayoutOperation` (one operation under a `LayoutPolicy`), `applyLayoutConstraints` (constraint pipeline for one item).
- Gestures: `createDragSession`, `resolveGridDrag`, `resolveDragSwapCandidateId`, `resolveGridResize`.
- Palette and transfer: `proposePaletteInsert`, `proposeGridTransfer`.
- Geometry: `createGridGeometry`, `resolveGridPadding`.
- Scroll and breakpoints: `resolveEdgeAutoScroll`, `resolveResponsiveProjection`.
- Auto layout: `autoLayout`, `findOptimalStrategy`.

### `the-grid-engine/hooks`

- `useGridLayout`: layout, drag, and resize state under the collision policy.
- `useContainerWidth`: measured container width.
- `useResponsiveBreakpoint`: active breakpoint and `cols` for a width.
- `useLayoutManager`: add, remove, update, and layer items (wraps the core edits).
- `useGridTransfer`: pointer coordinator for a transfer between two grids.
- `layoutItemsAreEqual`, `layoutsAreEqual`: layout equality.

### `the-grid-engine/timeline` (no React)

- `validateTimeline`: diagnostics with path, message, and fix.
- `migrateTimeline`: bring stored JSON to the current model.
- `compileTimeline`: keyframe track per tile.
- `bakeSpring`: CSS `linear()` easing and settle time of a spring.
- `createTimelinePlayer`, `waapiDriver`, `timelineKeyframes`: play in the DOM; the default driver; keyframes for a custom driver.
- `exportTimelineHtml`, `exportTimelineModule`: standalone page and dependency-free ES module.
- `sanitizeHtml`, `renderTimelineTile`: safe HTML content for tiles.
- `TIMELINE_FORMAT`, `TIMELINE_VERSION`, `TIMELINE_PRESENCE_SCALE`, `TimelineError`: format constants and the error type.

### `the-grid-engine/timeline/tools`

- `describeTimeline`, `summarizeTimeline`: the animation as text, or as data.
- `renderTimelineReview`: one HTML page to review the animation with a person.

### Other subpaths

- `the-grid-engine/static-grid`: `DEFAULT_BREAKPOINTS`, `generateGridCss`, `resolveStaticGridItemMetrics`.
- `the-grid-engine/gsap`: `GSAPAdapter`, `resolveGsapTweenConfig`.
- `the-grid-engine/timeline/gsap`: `gsapDriver`, a GSAP driver for `createTimelinePlayer` (needs `gsap`).
- `the-grid-engine/debug`: `GridDebugProvider`, `GridDebugOverlay` and their props (development only).
- `the-grid-engine/styles.css`: grid and feedback styles.

Internal hooks, components, and utility modules are not package subpaths unless listed above.
