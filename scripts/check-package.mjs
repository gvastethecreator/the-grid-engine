// Built-package check, run by `verify` after `build`.
// Resolves every `exports` entry by package name (Node self-reference) in ESM and CJS,
// and confirms the packed tarball ships every exported file plus the consumer docs.
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const require = createRequire(import.meta.url);
const failures = [];
const fail = (message) => failures.push(message);

const shippedFiles = new Set(["package.json", "README.md", "LICENSE", "docs/api.md", "docs/integration.md", "docs/agent-guide.md"]);

for (const [subpath, target] of Object.entries(pkg.exports)) {
  const id = subpath === "." ? pkg.name : `${pkg.name}/${subpath.slice(2)}`;
  for (const format of ["import", "require"]) {
    for (const file of Object.values(target[format])) {
      shippedFiles.add(file.slice(2));
      if (!existsSync(new URL("../" + file, import.meta.url))) fail(id + ": missing " + file);
    }
  }
  if (subpath.endsWith(".css")) {
    if (!require.resolve(id).endsWith(".css") || !import.meta.resolve(id).endsWith(".css")) {
      fail(id + ": stylesheet does not resolve");
    }
    continue;
  }
  try {
    const esm = await import(id);
    if (Object.keys(esm).filter((k) => k !== "default").length === 0) fail(`${id}: ESM has no named exports`);
  } catch (error) {
    fail(`${id}: ESM import failed: ${error.message}`);
  }
  try {
    const cjs = require(id);
    if (Object.keys(cjs).length === 0) fail(`${id}: CJS has no exports`);
  } catch (error) {
    fail(`${id}: CJS require failed: ${error.message}`);
  }
}

// One behavioral smoke per format on the pure core.
const layout = [{ i: "a", x: 0, y: 3, w: 1, h: 1 }];
for (const [format, core] of [
  ["esm", await import(`${pkg.name}/core`)],
  ["cjs", require(`${pkg.name}/core`)],
]) {
  const y = core.compact(layout, "vertical", 6)[0]?.y;
  if (y !== 0) fail(`${format}: core.compact returned y=${y}, expected 0`);
}

// One behavioral smoke per format on the timeline subpath (no React).
const timelineDoc = {
  format: "the-grid-engine/timeline",
  version: 1,
  geometry: { cols: 4, rowHeight: 40, margin: [8, 8] },
  tiles: [{ id: "a" }],
  steps: [
    { id: "s0", layout: [{ i: "a", x: 0, y: 0, w: 1, h: 1 }] },
    { id: "s1", layout: [{ i: "a", x: 2, y: 0, w: 1, h: 1 }], duration: 200 },
  ],
};
for (const [format, timeline] of [
  ["esm", await import(`${pkg.name}/timeline`)],
  ["cjs", require(`${pkg.name}/timeline`)],
]) {
  const duration = timeline.compileTimeline(timelineDoc).duration;
  if (duration !== 200) fail(`${format}: timeline.compileTimeline returned duration=${duration}, expected 200`);
}
for (const [format, tools] of [
  ["esm", await import(`${pkg.name}/timeline/tools`)],
  ["cjs", require(`${pkg.name}/timeline/tools`)],
]) {
  const text = tools.describeTimeline(timelineDoc);
  if (!text.includes("a moves (0,0)→(2,0)")) fail(`${format}: timeline/tools.describeTimeline returned ${JSON.stringify(text)}`);
}

// The timeline runtime never loads the optional `gsap` peer; only `timeline/gsap` does.
const importsOf = (file, seen = new Set()) => {
  if (seen.has(file)) return seen;
  seen.add(file);
  const code = readFileSync(new URL(`../dist/${file}`, import.meta.url), "utf8");
  for (const [, spec] of code.matchAll(/(?:from|import)\s*["']([^"']+)["']/g)) {
    if (spec.startsWith(".")) importsOf(new URL(spec, `file:///${file}`).pathname.slice(1), seen);
    else seen.add(spec);
  }
  return seen;
};
for (const [entry, wantsGsap] of [["timeline/index.mjs", false], ["timeline/tools.mjs", false], ["timeline/gsap.mjs", true]]) {
  if (importsOf(entry).has("gsap") !== wantsGsap) fail(`${entry}: ${wantsGsap ? "does not import" : "imports"} gsap`);
}
for (const [format, timelineGsap] of [
  ["esm", await import(`${pkg.name}/timeline/gsap`)],
  ["cjs", require(`${pkg.name}/timeline/gsap`)],
]) {
  if (typeof timelineGsap.gsapDriver?.createTrack !== "function") fail(`${format}: timeline/gsap has no gsapDriver.createTrack`);
}

const packed = JSON.parse(execSync("pnpm pack --dry-run --json", { encoding: "utf8" }));
const tarball = new Set((Array.isArray(packed) ? packed[0] : packed).files.map((file) => file.path));
for (const file of tarball) {
  if (/playground|__tests__|\.scratch|\.map$/i.test(file)) fail("tarball: unexpected " + file);
}
for (const file of shippedFiles) {
  if (!tarball.has(file)) fail(`tarball: missing ${file}`);
}

if (failures.length > 0) {
  console.error(`check-package: ${failures.length} failure(s)\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(`check-package: ${Object.keys(pkg.exports).length} exports resolve in ESM/CJS; tarball has ${tarball.size} files including the consumer docs.`);
