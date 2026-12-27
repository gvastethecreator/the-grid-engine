import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { boardCode, screensCode, timelineCode } from "./layout-code";
import {
  ENGINE_DEFAULTS,
  SCENES,
  SCREEN_BREAKPOINTS,
  SCREEN_COLS,
  SCREEN_LAYOUTS,
  TIMELINE,
  type BoardSettings,
} from "./playground-presets";

/** Every setting away from its default, so each printed prop is checked once. */
const EVERYTHING: BoardSettings = {
  ...ENGINE_DEFAULTS,
  collisionMode: "swap",
  resizeNeighbors: "shrink",
  compactType: "horizontal",
  maxRows: 9,
  gap: 4,
  handles: "edges",
  feedbackPreset: "expressive",
  animationEngine: "gsap",
  stiffness: 300,
  damping: 20,
  smoothingMs: 40,
  slowMotion: true,
  alwaysShowGrid: true,
  reducedMotion: "always",
};

describe("copied code", () => {
  it("type-checks for every scene as pasted", () => {
    const files: Record<string, string> = {
      "all.tsx": boardCode(SCENES[0]!.wide.layout, EVERYTHING, { controls: true, lanes: true }),
      "screens.tsx": screensCode(SCREEN_LAYOUTS, SCREEN_BREAKPOINTS, SCREEN_COLS, 74, EVERYTHING),
      "timeline.ts": timelineCode(TIMELINE),
    };
    for (const scene of SCENES) {
      if (scene.wide.layout.length === 0) continue;
      const settings = { ...ENGINE_DEFAULTS, ...scene.settings, cols: scene.wide.cols };
      files[`${scene.id}.tsx`] = boardCode(scene.wide.layout, settings, {
        lanes: scene.id === "blocking",
        controls: scene.id === "yours",
      });
    }
    const folder = mkdtempSync(path.join(import.meta.dirname, ".copied-"));
    try {
      for (const [name, code] of Object.entries(files)) writeFileSync(path.join(folder, name), code);
      writeFileSync(
        path.join(folder, "tsconfig.json"),
        JSON.stringify({ extends: "../tsconfig.json", compilerOptions: { paths: pathsFrom("../../src"), types: ["vite/client", "node"] }, include: ["./*"] }),
      );
      const tsc = path.resolve(import.meta.dirname, "../node_modules/typescript/bin/tsc");
      const result = spawnSync(process.execPath, [tsc, "-p", folder], { encoding: "utf8" });
      expect(result.stdout + result.stderr).toBe("");
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }, 60_000);

  it("prints only what differs from the engine defaults", () => {
    const code = boardCode([{ i: "a", x: 1, y: 2, w: 3, h: 4 }], ENGINE_DEFAULTS);
    expect(code).toContain('{ i: "a", x: 1, y: 2, w: 3, h: 4 },');
    expect(code).not.toMatch(/margin=|feedbackPreset|animationEngine|resizeHandles|maxRows/);
  });
});

const pathsFrom = (src: string) => ({
  "the-grid-engine": [`${src}/index.ts`],
  "the-grid-engine/hooks": [`${src}/hooks.ts`],
  "the-grid-engine/gsap": [`${src}/animation/gsap-adapter.ts`],
  "the-grid-engine/timeline": [`${src}/timeline/index.ts`],
  "the-grid-engine/styles.css": [`${src}/styles.css`],
});
