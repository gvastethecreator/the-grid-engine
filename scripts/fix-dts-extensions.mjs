import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const DIST = path.resolve("dist");

async function resolveSpecifier(fromFile, spec) {
  if (/\.(?:js|mjs|cjs|json|d\.ts)$/.test(spec)) return spec;
  const resolved = path.resolve(path.dirname(fromFile), spec);
  try {
    const info = await stat(resolved);
    if (info.isDirectory()) return `${spec.replace(/\/$/, "")}/index.js`;
  } catch {
    // Fall through to a sibling .d.ts file.
  }
  return `${spec}.js`;
}

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(full);
      continue;
    }
    if (!entry.name.endsWith(".d.ts")) continue;
    const original = await readFile(full, "utf8");
    const replacements = [];
    original.replace(
      /(from\s+|import\()(["'])(\.[^"']+)\2/g,
      (match, prefix, quote, spec, offset) => {
        replacements.push({ match, prefix, quote, spec, offset });
        return match;
      },
    );
    let next = original;
    let commonjs = original;
    for (const item of replacements.reverse()) {
      const spec = await resolveSpecifier(full, item.spec);
      const cjsSpec = spec.replace(/\.js$/, ".cjs");
      commonjs =
        commonjs.slice(0, item.offset) +
        item.prefix + item.quote + cjsSpec + item.quote +
        commonjs.slice(item.offset + item.match.length);
      next =
        next.slice(0, item.offset) +
        `${item.prefix}${item.quote}${spec}${item.quote}` +
        next.slice(item.offset + item.match.length);
    }
    await writeFile(full.replace(/\.d\.ts$/, ".d.cts"), commonjs);
    if (next !== original) {
      await writeFile(full, next);
    }
  }
}

// CSS is a side-effect import with no named exports.
await writeFile(path.join(DIST, "styles.css.d.ts"), "export {};\n");
await walk(DIST);
