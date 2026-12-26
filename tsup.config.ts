import { defineConfig } from "tsup";

export default defineConfig({
  entry: [
    "src/index.ts",
    "src/core.ts",
    "src/hooks.ts",
    "src/debug/index.ts",
    "src/static-grid.ts",
    "src/timeline/index.ts",
    "src/timeline/tools.ts",
    "src/timeline/gsap.ts",
    "src/animation/gsap-adapter.ts",
    "src/styles.css",
  ],
  format: ["esm", "cjs"],
  // tsup 9 still generates declarations through the TypeScript compiler API.
  // TypeScript 7 does not ship that API, so `build` emits `.d.ts` with `tsc`.
  dts: false,
  splitting: true,
  sourcemap: false,
  clean: true,
  minify: false,
  external: ["react", "react-dom", "gsap"],
  treeshake: true,
  esbuildOptions(options) {
    options.jsx = "automatic";
    options.jsxImportSource = "react";
  },
  outExtension({ format }) {
    return {
      js: format === "esm" ? ".mjs" : ".cjs",
    };
  },
});
