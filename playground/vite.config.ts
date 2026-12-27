import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const playgroundRoot = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(playgroundRoot, "..");

/** Package names to source files, longest first. Vitest uses the same map. */
export const engineAliases = {
  "the-grid-engine/styles.css": path.resolve(packageRoot, "src/styles.css"),
  "the-grid-engine/static-grid": path.resolve(packageRoot, "src/static-grid.ts"),
  "the-grid-engine/timeline": path.resolve(packageRoot, "src/timeline/index.ts"),
  "the-grid-engine/gsap": path.resolve(packageRoot, "src/animation/gsap-adapter.ts"),
  "the-grid-engine/core": path.resolve(packageRoot, "src/core.ts"),
  "the-grid-engine/hooks": path.resolve(packageRoot, "src/hooks.ts"),
  "the-grid-engine": path.resolve(packageRoot, "src/index.ts"),
};

export default defineConfig({
  root: playgroundRoot,
  plugins: [react()],
  resolve: {
    alias: {
      "react-dom/client": path.resolve(packageRoot, "node_modules/react-dom/profiling.js"),
      ...engineAliases,
    },
  },
  server: {
    host: "127.0.0.1",
    port: 13666,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 13667,
    strictPort: true,
  },
  build: {
    outDir: path.resolve(packageRoot, "dist-playground"),
    emptyOutDir: true,
  },
});
