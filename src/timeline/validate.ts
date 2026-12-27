import { parseLinearEasing } from "../animation/easing-model";
import { breakpointNames, CUBIC_BEZIER, isEasingName, sameItem, sourceOf, timelineViews } from "./model";
import { isUnsafeUrl, SAFE_CSS } from "./sanitize";
import {
  TIMELINE_FORMAT,
  TIMELINE_VERSION,
  type TimelineBreakpoint,
  type TimelineDiagnostic,
  type TimelineLayoutItem,
  type TimelineValidation,
} from "./types";

type Json = Record<string, unknown>;

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const PRESENCE = ["fade", "scale", "none"];

const KEYS = {
  root: ["format", "version", "geometry", "breakpoints", "tiles", "steps", "loop", "poster"],
  geometry: ["cols", "rowHeight", "margin", "containerPadding"],
  breakpoint: ["minWidth", "cols"],
  tile: ["id", "label", "content", "style"],
  style: ["background", "color"],
  step: ["id", "label", "layout", "layouts", "duration", "easing", "stagger", "hold", "enter", "exit", "overrides"],
  item: ["i", "x", "y", "w", "h", "z"],
  timing: ["delay", "duration", "easing", "enter", "exit"],
  spring: ["type", "stiffness", "damping", "mass"],
  text: ["kind", "text"],
  image: ["kind", "src", "alt"],
  html: ["kind", "html"],
};

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isInt = (value: unknown, min: number): value is number =>
  Number.isInteger(value) && (value as number) >= min;
const isNum = (value: unknown, min: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min;
const isSpring = (easing: unknown) =>
  easing === "spring" || (isObject(easing) && easing.type === "spring");

/**
 * Check an unknown value against timeline model v1, breakpoints included (names,
 * widths, `layouts` per breakpoint, and inherited layouts that do not fit a
 * breakpoint's columns). Each diagnostic has a path
 * (`steps[1].layout[0].w`), a message and a suggested fix, so an agent can repair
 * the document. Errors make the document unusable; warnings flag fields that have
 * no effect or likely mistakes. Run `migrateTimeline` first for older versions.
 */
export function validateTimeline(input: unknown): TimelineValidation {
  const diagnostics: TimelineDiagnostic[] = [];
  const add = (severity: "error" | "warning", code: string, path: string, message: string, fix: string) =>
    diagnostics.push({ severity, code, path, message, fix });
  const error = (code: string, path: string, message: string, fix: string) => add("error", code, path, message, fix);
  const warn = (code: string, path: string, message: string, fix: string) => add("warning", code, path, message, fix);

  const keys = (value: Json, allowed: string[], path: string) => {
    for (const key of Object.keys(value)) {
      if (!allowed.includes(key)) {
        warn("unknown-field", `${path ? `${path}.` : ""}${key}`, `Unknown field "${key}" is ignored`, `Use one of: ${allowed.join(", ")}`);
      }
    }
  };
  const object = (value: unknown, path: string, allowed: string[]): value is Json => {
    if (isObject(value)) {
      keys(value, allowed, path);
      return true;
    }
    error("type", path, "Must be an object", `Set ${path} to an object`);
    return false;
  };
  const number = (value: unknown, path: string, min: number, int = false, optional = true) => {
    if (value === undefined && optional) return;
    if (!(int ? isInt(value, min) : isNum(value, min))) {
      error("range", path, `Must be ${int ? "an integer" : "a number"} >= ${min}`, `Set ${path} to ${int ? "an integer" : "a number"} >= ${min}`);
    }
  };
  const pair = (value: unknown, path: string) => {
    if (value === undefined) return;
    if (!Array.isArray(value) || value.length !== 2 || !value.every((n) => isNum(n, 0))) {
      error("range", path, "Must be [x, y] with numbers >= 0", `Set ${path} to a pair like [12, 12]`);
    }
  };
  const id = (value: unknown, path: string, seen: Set<string>) => {
    if (typeof value !== "string" || !ID.test(value)) {
      error("invalid-id", path, "Id must be 1-64 letters, digits, _ or -", `Set ${path} to an id like "a" or "s1"`);
    } else if (seen.has(value)) {
      error("duplicate-id", path, `Id "${value}" is used twice`, "Give each one a unique id");
    }
    if (typeof value === "string") seen.add(value);
  };
  const text = (value: unknown, path: string, optional = true) => {
    if ((value !== undefined || !optional) && typeof value !== "string") {
      error("type", path, "Must be a string", `Set ${path} to a string`);
    }
  };
  const presence = (value: unknown, path: string) => {
    if (value !== undefined && !PRESENCE.includes(value as string)) {
      error("invalid-presence", path, `Unknown presence ${JSON.stringify(value)}`, 'Use "fade", "scale" or "none"');
    }
  };
  const easing = (value: unknown, path: string) => {
    if (value === undefined) return;
    if (typeof value === "string") {
      if (!isEasingName(value) || (value.startsWith("linear(") && !parseLinearEasing(value))) {
        error("invalid-easing", path, `Unknown easing "${value}"`, 'Use "ease-in-out", "cubic-bezier(x1, y1, x2, y2)", "linear(…)" or { "type": "spring" }');
      } else if (value.startsWith("cubic-bezier")) {
        const [x1, , x2] = (value.match(CUBIC_BEZIER) as RegExpMatchArray).slice(1).map(Number);
        if (x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) {
          error("invalid-easing", path, "cubic-bezier x values must be in [0, 1]", "Keep the 1st and 3rd numbers between 0 and 1");
        }
      }
      return;
    }
    if (!isObject(value) || value.type !== "spring") {
      error("invalid-easing", path, "Easing must be a string or a spring", 'Use a CSS easing or { "type": "spring", "stiffness": 170, "damping": 12 }');
      return;
    }
    keys(value, KEYS.spring, path);
    for (const param of ["stiffness", "damping", "mass"]) {
      const v = value[param];
      if (v !== undefined && !(isNum(v, 0) && v > 0)) {
        error("range", `${path}.${param}`, "Must be a number > 0", `Set ${param} to a positive number or remove it`);
      }
    }
  };

  if (!isObject(input)) {
    error("type", "", "Timeline must be a JSON object", `Start from { "format": "${TIMELINE_FORMAT}", "version": ${TIMELINE_VERSION}, … }`);
    return { valid: false, diagnostics };
  }
  keys(input, KEYS.root, "");
  if (input.format !== TIMELINE_FORMAT) {
    error("format", "format", "Not a the-grid-engine timeline", `Set format to "${TIMELINE_FORMAT}"`);
  }
  const { version } = input;
  if (version !== TIMELINE_VERSION) {
    const future = typeof version === "number" && version > TIMELINE_VERSION;
    error(
      "version",
      "version",
      future ? `Version ${version} is newer than this package (${TIMELINE_VERSION})` : `Unsupported version ${JSON.stringify(version)}`,
      future ? "Upgrade the-grid-engine" : `Run migrateTimeline, or set version to ${TIMELINE_VERSION}`,
    );
  }

  let cols = 0;
  if (object(input.geometry, "geometry", KEYS.geometry)) {
    const g = input.geometry;
    number(g.cols, "geometry.cols", 1, true, false);
    number(g.rowHeight, "geometry.rowHeight", 1, false, false);
    if (g.margin === undefined) error("range", "geometry.margin", "Missing margin", "Set geometry.margin to [x, y], like [12, 12]");
    pair(g.margin, "geometry.margin");
    pair(g.containerPadding, "geometry.containerPadding");
    if (isInt(g.cols, 1)) cols = g.cols;
  }
  if (input.loop !== undefined && typeof input.loop !== "boolean") {
    error("type", "loop", "Must be true or false", "Set loop to true or false");
  }

  // Breakpoints: the valid ones, by name, with their columns resolved.
  const breakpoints: Record<string, Required<TimelineBreakpoint>> = {};
  if (input.breakpoints !== undefined && !isObject(input.breakpoints)) {
    error("type", "breakpoints", "Must be an object keyed by breakpoint name", 'Set breakpoints to { "sm": { "minWidth": 0, "cols": 4 }, "lg": { "minWidth": 900 } }');
  } else if (input.breakpoints !== undefined) {
    const entries = Object.entries(input.breakpoints as Json);
    if (!entries.length) warn("ignored", "breakpoints", "No breakpoints", "Add a breakpoint, or remove breakpoints");
    for (const [name, value] of entries) {
      const path = `breakpoints.${name}`;
      if (!ID.test(name)) error("invalid-id", path, "Breakpoint name must be 1-64 letters, digits, _ or -", 'Rename it, like "sm" or "lg"');
      if (!object(value, path, KEYS.breakpoint)) continue;
      const before = diagnostics.length;
      number(value.minWidth, `${path}.minWidth`, 0, false, false);
      number(value.cols, `${path}.cols`, 1, true);
      const same = Object.entries(breakpoints).find(([, other]) => other.minWidth === value.minWidth);
      if (same) {
        error("duplicate-width", `${path}.minWidth`, `Breakpoint "${name}" has the same minWidth as "${same[0]}"`, "Give each breakpoint a different minWidth");
      }
      if (ID.test(name) && diagnostics.length === before) {
        breakpoints[name] = { minWidth: value.minWidth as number, cols: (value.cols as number | undefined) ?? cols };
      }
    }
  }
  const names = breakpointNames(breakpoints);

  // Tiles
  const tileIds = new Set<string>();
  const tiles = Array.isArray(input.tiles) ? input.tiles : [];
  if (!Array.isArray(input.tiles) || tiles.length === 0) {
    error("empty", "tiles", "Needs at least one tile", 'Add tiles like { "id": "a", "label": "A" }');
  }
  tiles.forEach((tile, index) => {
    const path = `tiles[${index}]`;
    if (!object(tile, path, KEYS.tile)) return;
    id(tile.id, `${path}.id`, tileIds);
    text(tile.label, `${path}.label`);
    const { content, style } = tile;
    if (content !== undefined && isObject(content)) {
      const allowed = KEYS[content.kind as "text" | "image" | "html"];
      if (!["text", "image", "html"].includes(content.kind as string)) {
        error("invalid-content", `${path}.content.kind`, "Unknown content kind", 'Use "text", "image" or "html"');
      } else {
        keys(content, allowed, `${path}.content`);
        for (const field of allowed.slice(1)) text(content[field], `${path}.content.${field}`, false);
        if (typeof content.src === "string" && isUnsafeUrl(content.src)) {
          error("unsafe-url", `${path}.content.src`, "Script and non-image data URLs are not allowed", "Use an http(s), relative or data:image/ URL");
        }
      }
    } else if (content !== undefined) {
      error("type", `${path}.content`, "Must be an object", 'Use { "kind": "text", "text": "…" }');
    }
    if (style !== undefined && object(style, `${path}.style`, KEYS.style)) {
      for (const field of KEYS.style) {
        const value = style[field];
        text(value, `${path}.style.${field}`);
        if (typeof value === "string" && !SAFE_CSS.test(value)) {
          error("unsafe-css", `${path}.style.${field}`, "Contains ; { } < > quotes or backslash", "Use a plain CSS color like #3b6fd8 or rgb(59 111 216)");
        }
      }
    }
  });
  const tileList = [...tileIds].join(", ");

  // Steps
  const stepIds = new Set<string>();
  const steps = Array.isArray(input.steps) ? input.steps : [];
  if (!Array.isArray(input.steps) || steps.length === 0) {
    error("empty", "steps", "Needs at least one step", 'Add a step like { "id": "s0", "layout": [...] }');
  }
  const shown = new Set<string>();
  /** Check one layout for `max` columns; returns its valid items. */
  const checkLayout = (layout: unknown[], path: string, max: number) => {
    const valid: TimelineLayoutItem[] = [];
    const seen = new Set<string>();
    layout.forEach((item, itemIndex) => {
      const itemPath = `${path}[${itemIndex}]`;
      if (!object(item, itemPath, KEYS.item)) return;
      const before = diagnostics.length;
      if (typeof item.i !== "string" || !tileIds.has(item.i)) {
        error("unknown-tile", `${itemPath}.i`, `No tile with id ${JSON.stringify(item.i)}`, `Add it to tiles, or use one of: ${tileList}`);
      } else if (seen.has(item.i)) {
        error("duplicate-id", `${itemPath}.i`, `Tile "${item.i}" is listed twice`, "Keep one entry per tile in a step");
      }
      seen.add(item.i as string);
      number(item.x, `${itemPath}.x`, 0, true, false);
      number(item.y, `${itemPath}.y`, 0, true, false);
      number(item.w, `${itemPath}.w`, 1, true, false);
      number(item.h, `${itemPath}.h`, 1, true, false);
      if (item.z !== undefined && !Number.isInteger(item.z)) {
        error("range", `${itemPath}.z`, "Must be an integer", "Set z to an integer or remove it");
      }
      if (diagnostics.slice(before).some((d) => d.severity === "error")) return;
      const box = item as unknown as TimelineLayoutItem;
      if (max > 0 && box.x + box.w > max) {
        error("out-of-bounds", itemPath, `x + w = ${box.x + box.w} is past cols (${max})`, `Set x to at most ${Math.max(0, max - box.w)} or w to at most ${Math.max(1, max - box.x)}`);
      }
      for (const other of valid) {
        if (
          (other.z ?? 0) === (box.z ?? 0) &&
          box.x < other.x + other.w &&
          other.x < box.x + box.w &&
          box.y < other.y + other.h &&
          other.y < box.y + box.h
        ) {
          warn("overlap", itemPath, `"${box.i}" overlaps "${other.i}" at the same z`, "Move one of them, or give them different z values");
        }
      }
      valid.push(box);
      shown.add(box.i);
    });
    return valid;
  };
  let previous: Map<string, TimelineLayoutItem>[] | null = null;
  steps.forEach((step, index) => {
    const path = `steps[${index}]`;
    if (!object(step, path, KEYS.step)) return;
    id(step.id, `${path}.id`, stepIds);
    text(step.label, `${path}.label`);
    number(step.duration, `${path}.duration`, 0);
    number(step.stagger, `${path}.stagger`, 0);
    number(step.hold, `${path}.hold`, 0);
    easing(step.easing, `${path}.easing`);
    presence(step.enter, `${path}.enter`);
    presence(step.exit, `${path}.exit`);
    if (index === 0) {
      for (const field of ["duration", "easing", "stagger", "enter", "exit", "overrides"]) {
        if (step[field] !== undefined) {
          warn("ignored", `${path}.${field}`, "The first step has no transition", `Remove ${field}; use hold to wait on the first layout`);
        }
      }
    } else if (
      step.duration !== undefined &&
      isSpring(step.easing) &&
      // A tile whose override easing is not a spring still uses the step duration.
      !Object.values(isObject(step.overrides) ? step.overrides : {}).some(
        (timing) => isObject(timing) && timing.easing !== undefined && !isSpring(timing.easing),
      )
    ) {
      warn("ignored", `${path}.duration`, "A spring sets its own duration", "Remove duration, or set it per tile in overrides");
    }

    if (!Array.isArray(step.layout)) error("type", `${path}.layout`, "Must be an array", `Set ${path}.layout to a list of { i, x, y, w, h }`);
    const base = checkLayout(Array.isArray(step.layout) ? step.layout : [], `${path}.layout`, cols);
    const own: Record<string, TimelineLayoutItem[]> = {};
    if (step.layouts !== undefined && !isObject(step.layouts)) {
      error("type", `${path}.layouts`, "Must be an object keyed by breakpoint name", `Set ${path}.layouts to { "sm": [{ "i": "a", "x": 0, "y": 0, "w": 4, "h": 2 }] }`);
    } else if (step.layouts !== undefined) {
      for (const [name, layout] of Object.entries(step.layouts as Json)) {
        const layoutPath = `${path}.layouts.${name}`;
        if (!Object.hasOwn(breakpoints, name)) {
          const known = names.length ? `Use one of: ${names.join(", ")}, or add` : "Add";
          error("unknown-breakpoint", layoutPath, `No breakpoint named ${JSON.stringify(name)}`, `${known} "${name}" to breakpoints`);
        } else if (!Array.isArray(layout)) {
          error("type", layoutPath, "Must be an array", `Set ${layoutPath} to a list of { i, x, y, w, h }`);
        } else {
          own[name] = checkLayout(layout, layoutPath, breakpoints[name].cols);
        }
      }
    }
    const views = timelineViews({ steps: [{ layout: base, layouts: own }], breakpoints });
    views.forEach(({ name, keys: [key], lists: [list] }) => {
      if (!name || key === name) return;
      const max = Math.max(0, ...list.map((item) => item.x + item.w));
      if (max > breakpoints[name].cols) {
        error(
          "out-of-bounds",
          `${path}.layouts.${name}`,
          `Breakpoint "${name}" (${breakpoints[name].cols} columns) shows ${path}.${sourceOf(key)}, which needs ${max} columns`,
          `Add ${path}.layouts.${name} for ${breakpoints[name].cols} columns, or set breakpoints.${name}.cols to at least ${max}`,
        );
      }
    });

    const current = views.map(({ layouts: [items] }) => items);
    const changed = new Set<string>();
    if (previous) {
      for (const tileId of tileIds) {
        if (current.some((items, view) => !sameItem(previous![view].get(tileId), items.get(tileId)))) changed.add(tileId);
      }
      if (changed.size === 0) {
        warn("no-change", path, "No tile changes in this step", "Change a tile in layout, or add this time to the previous step's hold");
      }
    }
    previous = current;

    if (step.overrides !== undefined && !isObject(step.overrides)) {
      error("type", `${path}.overrides`, "Must be an object keyed by tile id", `Set ${path}.overrides to { "a": { "delay": 100 } }`);
    } else if (step.overrides !== undefined) {
      for (const [tileId, timing] of Object.entries(step.overrides as Json)) {
        const timingPath = `${path}.overrides.${tileId}`;
        if (!tileIds.has(tileId)) {
          warn("unknown-tile", timingPath, `No tile with id "${tileId}"; ignored`, `Use one of: ${tileList}`);
          continue;
        }
        if (!object(timing, timingPath, KEYS.timing)) continue;
        number(timing.delay, `${timingPath}.delay`, 0);
        number(timing.duration, `${timingPath}.duration`, 0);
        easing(timing.easing, `${timingPath}.easing`);
        presence(timing.enter, `${timingPath}.enter`);
        presence(timing.exit, `${timingPath}.exit`);
        if (index > 0 && !changed.has(tileId)) {
          warn("ignored", timingPath, `Tile "${tileId}" does not change in this step`, "Remove this override, or change the tile in layout");
        }
      }
    }
  });

  tiles.forEach((tile, index) => {
    if (isObject(tile) && typeof tile.id === "string" && !shown.has(tile.id)) {
      error("never-shown", `tiles[${index}]`, `Tile "${tile.id}" is in no step layout`, "Add it to a step layout, or remove it from tiles");
    }
  });
  if (input.poster !== undefined && !stepIds.has(input.poster as string)) {
    error("unknown-step", "poster", `No step with id ${JSON.stringify(input.poster)}`, `Use one of: ${[...stepIds].join(", ")}`);
  }

  return { valid: !diagnostics.some((d) => d.severity === "error"), diagnostics };
}
