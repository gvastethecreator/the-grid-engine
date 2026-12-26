/**
 * Safe output of user content: escaping, an allowlist HTML sanitizer, and the URL
 * and CSS checks shared by `validateTimeline`, the player and the exporters.
 * String based, so it runs without a DOM (Node, workers, SSR).
 */

import type { TimelineTile } from "./types";

/** CSS values end up inside style rules: no way out of the declaration. */
export const SAFE_CSS = /^[^;{}<>"'`\\\n\r]*$/;

/**
 * True for a script URL or a non-image data URL. Browsers drop tabs, newlines and
 * leading control characters from URLs, so they are removed before the check.
 */
export const isUnsafeUrl = (url: string) =>
  /^(javascript|vbscript|data(?!:image\/)):/i.test(String(url).replace(/[\0-\x20]/g, ""));

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Escape text for HTML content and quoted attribute values. */
export const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (char) => ESCAPES[char]);

/**
 * Markup inside a tile, the same for the player and the exports: the label in
 * `<strong>`, then text in `<span>`, an `<img>` (unsafe URLs are left out), or
 * sanitized HTML in a `<div>`.
 */
export function tileHtml(tile: TimelineTile): string {
  const content = tile.content;
  const body =
    content?.kind === "text"
      ? `<span>${escapeHtml(content.text)}</span>`
      : content?.kind === "image"
        ? isUnsafeUrl(content.src)
          ? ""
          : `<img src="${escapeHtml(content.src)}" alt="${escapeHtml(content.alt)}">`
        : content?.kind === "html"
          ? `<div>${sanitizeHtml(String(content.html ?? ""))}</div>`
          : "";
  return `<strong>${escapeHtml(tile.label ?? tile.id)}</strong>${body}`;
}

// Kept with their text. Every other tag is dropped and keeps its text, except DROP_ALL.
const TAGS = /* @__PURE__ */ new Set(
  /* @__PURE__ */ "b strong i em u s small mark sub sup code kbd pre p br span div ul ol li h1 h2 h3 h4 h5 h6 blockquote".split(" "),
);
const VOID = /* @__PURE__ */ new Set(["br"]);
// Dropped with everything inside them.
const DROP_ALL = /* @__PURE__ */ new Set(
  /* @__PURE__ */ "script style template iframe object embed noscript noembed noframes textarea title xmp svg math select".split(" "),
);
const ATTRS = /* @__PURE__ */ new Set(["class", "title"]);
const TOKEN = /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|&(?:#\d{1,7}|#x[\da-f]{1,6}|[a-z][a-z\d]{1,31});|[^<&]+|[<&]/gi;
const ATTR = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

/**
 * Sanitize an HTML fragment with an allowlist: simple text tags only (`b`, `p`, `ul`,
 * `span`, …) with `class` and `title` attributes. Comments and unknown tags are
 * removed; `script`, `style`, `svg` and similar are removed with their content. The
 * output is rebuilt token by token, so anything not on the list comes out escaped.
 * Open tags are closed at the end.
 */
export function sanitizeHtml(html: string): string {
  let out = "";
  let dropping = "";
  const open: string[] = [];
  for (const match of html.matchAll(TOKEN)) {
    const [token, slash, rawName, rawAttrs = ""] = match;
    const name = rawName?.toLowerCase();
    if (dropping) {
      if (slash && name === dropping) dropping = "";
      continue;
    }
    if (token.startsWith("<!--")) continue;
    if (!name) {
      // Text, a valid entity, or a stray `<` / `&`.
      out += token.length === 1 || token[0] !== "&" ? escapeHtml(token) : token;
      continue;
    }
    if (DROP_ALL.has(name)) {
      if (!slash && !rawAttrs.trimEnd().endsWith("/")) dropping = name;
      continue;
    }
    if (!TAGS.has(name)) continue;
    if (slash) {
      const index = open.lastIndexOf(name);
      if (index < 0) continue;
      while (open.length > index) out += `</${open.pop()}>`;
      continue;
    }
    let attrs = "";
    for (const [, attr, ...values] of rawAttrs.matchAll(ATTR)) {
      const key = attr.toLowerCase();
      if (ATTRS.has(key)) attrs += ` ${key}="${escapeHtml(values.find((value) => value !== undefined) ?? "")}"`;
    }
    out += `<${name}${attrs}>`;
    if (!VOID.has(name)) open.push(name);
  }
  while (open.length) out += `</${open.pop()}>`;
  return out;
}

/**
 * Fill a player tile with the same markup as the exports, HTML content included
 * (sanitized). Pass it as `renderTile`; the player's default leaves HTML content out
 * to keep the sanitizer out of the runtime bundle.
 */
export const renderTimelineTile = (tile: TimelineTile, element: HTMLElement) => {
  element.innerHTML = tileHtml(tile);
};
