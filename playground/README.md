# Playground

```bash
pnpm run playground         # http://127.0.0.1:13666
pnpm run playground:build   # static files in dist-playground/
```

It is not part of the package. It uses only the public package names, which `vite.config.ts` points to `src/` (`engineAliases`, shared with Vitest).

| URL | What it is |
| --- | --- |
| `/?scene=push` | One board. Also `swap`, `fluid`, `blocking`, `overlap`, `shrink`, `screens`, `timeline`, `yours` |
| `/?page=acceptance` | Integration fixtures |
| `/?page=perf` | 100-tile performance fixture (`&n=`, `&density=`) |

| File | What it holds |
| --- | --- |
| `playground-presets.ts` | Every board: tiles, rules and texts |
| `scene-tiles.tsx` | The drawing inside each tile |
| `layout-code.ts` | The code people copy: the layout and every prop that differs from the engine defaults. Its test compiles it for every board |
| `engine-playground.tsx`, `playground.css` | The page |

Typeface: Anybody, SIL Open Font License (`fonts/OFL.txt`).
