# Working on the-grid-engine

Use Node 26 and pnpm 12.30.1. Run `pnpm install --frozen-lockfile --ignore-scripts` and `pnpm run verify` for a full check. For one change use `pnpm exec vitest run collision` or another filename in `src/__tests__`. Render interaction and motion changes in a browser with keyboard, pointer and reduced motion.

## Integrating the package

Start with the [consumer agent guide](docs/agent-guide.md). Read [integration](docs/integration.md) and [API](docs/api.md). Import by package name using the entries in package.json. Match every React child key to its layout id, keep snapshots immutable and commit changes in the parent. For server output use a known width or `the-grid-engine/static-grid`. For layout math use `the-grid-engine/core`. Validate external input before applying it. Keep debug tools out of production views.

## Editing the engine

- Keep geometry and collision in the pure core. Hooks manage sessions. Components own DOM events, focus and rendering. Test behavior at the smallest public entry that observes it.
- Support React 18 and 19. Keep GSAP imports in the two optional GSAP entries. Preserve keyboard controls, visible focus, touch targets and reduced motion.
- Keep package.json exports, tsup.config.ts and docs/api.md aligned. Update CHANGELOG.md for changes to the public API. The build generates dist, including separate ESM and CommonJS declarations.
- Review the tarball before release. See [setup](docs/setup.md). Never put credentials or personal information in fixtures or reports.
- `playground/` is the demo site, not part of the package. See [its README](playground/README.md).
