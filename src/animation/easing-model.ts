/**
 * Easing names shared by the WAAPI, CSS and GSAP adapters.
 *
 * `"spring"` is one damped-spring curve for every engine: it is baked into a
 * CSS `linear()` string (WAAPI and CSS) and GSAP reads the same stops back as an
 * ease function, so a tile moves the same way whichever engine runs it.
 */

export interface SpringParams {
  stiffness?: number;
  damping?: number;
  mass?: number;
}

export type EaseFunction = (progress: number) => number;

/** Spring behind the `--grid-engine-ease-spring` token: ζ ≈ 0.82, about 1.2 % overshoot. */
export const DEFAULT_SPRING = { stiffness: 600, damping: 40, mass: 1 } as const;

/** Used only where the browser cannot parse `linear()`. */
const SPRING_CUBIC_BEZIER_FALLBACK = "cubic-bezier(0.22, 1, 0.36, 1)";

const SPRING_SEGMENTS = 24;
const SPRING_SETTLE_TOLERANCE = 0.003;
const SPRING_MAX_SECONDS = 10;
const SPRING_STEP_SECONDS = 0.001;

// Penner curves as CSS beziers (power1 = quad … power4 = quint).
const GSAP_POWER_BEZIERS: Record<string, string> = {
  "power1.in": "cubic-bezier(0.11, 0, 0.5, 0)",
  "power1.out": "cubic-bezier(0.5, 1, 0.89, 1)",
  "power1.inOut": "cubic-bezier(0.45, 0, 0.55, 1)",
  "power2.in": "cubic-bezier(0.32, 0, 0.67, 0)",
  "power2.out": "cubic-bezier(0.33, 1, 0.68, 1)",
  "power2.inOut": "cubic-bezier(0.65, 0, 0.35, 1)",
  "power3.in": "cubic-bezier(0.5, 0, 0.75, 0)",
  "power3.out": "cubic-bezier(0.25, 1, 0.5, 1)",
  "power3.inOut": "cubic-bezier(0.76, 0, 0.24, 1)",
  "power4.in": "cubic-bezier(0.64, 0, 0.78, 0)",
  "power4.out": "cubic-bezier(0.22, 1, 0.36, 1)",
  "power4.inOut": "cubic-bezier(0.83, 0, 0.17, 1)",
};

function resolveSpringParams(params: SpringParams = {}): {
  stiffness: number;
  damping: number;
  mass: number;
} {
  const stiffness = params.stiffness ?? DEFAULT_SPRING.stiffness;
  const damping = params.damping ?? DEFAULT_SPRING.damping;
  const mass = params.mass ?? DEFAULT_SPRING.mass;
  const valid =
    Number.isFinite(stiffness) &&
    Number.isFinite(damping) &&
    Number.isFinite(mass) &&
    stiffness > 0 &&
    damping > 0 &&
    mass > 0;
  return valid ? { stiffness, damping, mass } : { ...DEFAULT_SPRING };
}

/** Position of a unit step response (0 → 1, zero start velocity) at `t` seconds. */
function springPosition(stiffness: number, damping: number, mass: number, t: number): number {
  const omega = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));

  if (zeta < 1) {
    const omegaD = omega * Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-zeta * omega * t);
    return 1 - decay * (Math.cos(omegaD * t) + ((zeta * omega) / omegaD) * Math.sin(omegaD * t));
  }

  if (zeta === 1) {
    return 1 - Math.exp(-omega * t) * (1 + omega * t);
  }

  const root = Math.sqrt(zeta * zeta - 1);
  const r1 = -omega * (zeta - root);
  const r2 = -omega * (zeta + root);
  return 1 - (r2 * Math.exp(r1 * t) - r1 * Math.exp(r2 * t)) / (r2 - r1);
}

function formatNumber(value: number, digits: number): string {
  const rounded = Number(value.toFixed(digits));
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

/** A spring baked into a CSS `linear()` easing plus the time it needs to settle. */
export interface BakedSpring {
  /** CSS `linear()` easing: the spring's shape over its settle time. */
  easing: string;
  /** Settle time in ms (whole ms): play `easing` over this duration to keep the spring's real speed. */
  duration: number;
}

const springCache = new Map<string, BakedSpring>();

/**
 * Bake a damped spring into a CSS `linear()` easing. The curve covers the time
 * the spring needs to settle; the adapter plays it over the caller's duration.
 * Invalid params fall back to {@link DEFAULT_SPRING}.
 */
export function springToLinearEasing(params?: SpringParams): string {
  return bakeSpring(params).easing;
}

/**
 * Bake a damped spring into a CSS `linear()` easing and its settle time, so one
 * curve drives WAAPI, CSS and GSAP. Invalid params fall back to {@link DEFAULT_SPRING}.
 */
export function bakeSpring(params?: SpringParams): BakedSpring {
  const { stiffness, damping, mass } = resolveSpringParams(params);
  const key = `${stiffness}|${damping}|${mass}`;
  const cached = springCache.get(key);
  if (cached) return cached;

  let settleSeconds = SPRING_STEP_SECONDS;
  for (let t = 0; t <= SPRING_MAX_SECONDS; t += SPRING_STEP_SECONDS) {
    if (Math.abs(1 - springPosition(stiffness, damping, mass, t)) >= SPRING_SETTLE_TOLERANCE) {
      settleSeconds = t + SPRING_STEP_SECONDS;
    }
  }

  const stops = ["0"];
  for (let index = 1; index < SPRING_SEGMENTS; index += 1) {
    const fraction = index / SPRING_SEGMENTS;
    const value = springPosition(stiffness, damping, mass, fraction * settleSeconds);
    stops.push(`${formatNumber(value, 4)} ${formatNumber(fraction * 100, 2)}%`);
  }
  stops.push("1");

  // Frozen: the cache hands the same object to every caller.
  const baked: BakedSpring = Object.freeze({
    easing: `linear(${stops.join(", ")})`,
    duration: Math.round(settleSeconds * 1000),
  });
  springCache.set(key, baked);
  return baked;
}

/**
 * Read a CSS `linear()` easing into an ease function with the same stops.
 * Returns `null` when the string is not a valid `linear()` value.
 */
export function parseLinearEasing(value: string): EaseFunction | null {
  const match = value.trim().match(/^linear\((.*)\)$/s);
  if (!match) return null;

  const points: { value: number; position: number | null }[] = [];
  for (const entry of match[1].split(",")) {
    const tokens = entry.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0 || tokens.length > 3) return null;
    const output = Number(tokens[0]);
    if (!Number.isFinite(output)) return null;
    const positions: number[] = [];
    for (const token of tokens.slice(1)) {
      if (!token.endsWith("%")) return null;
      const position = Number(token.slice(0, -1)) / 100;
      if (!Number.isFinite(position)) return null;
      positions.push(position);
    }
    if (positions.length === 0) {
      points.push({ value: output, position: null });
    } else {
      for (const position of positions) points.push({ value: output, position });
    }
  }

  if (points.length < 2) return null;

  // CSS Easing 2 §linear(): pin the ends, keep positions increasing, spread the gaps evenly.
  if (points[0].position === null) points[0].position = 0;
  const last = points[points.length - 1];
  if (last.position === null) last.position = 1;
  let highest = points[0].position as number;
  for (const point of points) {
    if (point.position !== null) {
      point.position = Math.max(point.position, highest);
      highest = point.position;
    }
  }
  for (let index = 1; index < points.length; index += 1) {
    if (points[index].position !== null) continue;
    let end = index;
    while (points[end].position === null) end += 1;
    const start = points[index - 1].position as number;
    const stop = points[end].position as number;
    const gap = end - index + 1;
    for (let fill = index; fill < end; fill += 1) {
      points[fill].position = start + ((stop - start) * (fill - index + 1)) / gap;
    }
  }

  const stops = points.map((point) => ({ value: point.value, position: point.position as number }));
  const first = stops[0];
  const final = stops[stops.length - 1];

  return (progress: number) => {
    if (progress <= first.position) return first.value;
    if (progress >= final.position) return final.value;
    for (let index = 1; index < stops.length; index += 1) {
      const next = stops[index];
      if (progress > next.position) continue;
      const previous = stops[index - 1];
      const span = next.position - previous.position;
      if (span <= 0) return next.value;
      return previous.value + ((next.value - previous.value) * (progress - previous.position)) / span;
    }
    return final.value;
  };
}

let linearEasingSupport: boolean | null = null;

function supportsLinearEasing(): boolean {
  if (linearEasingSupport !== null) return linearEasingSupport;
  // Without CSS.supports (SSR, jsdom) assume a current browser.
  linearEasingSupport =
    typeof CSS === "undefined" || typeof CSS.supports !== "function"
      ? true
      : CSS.supports("transition-timing-function", "linear(0, 1)");
  return linearEasingSupport;
}

/** Map an easing name to a CSS timing function for the WAAPI and CSS adapters. */
export function mapEasingToCss(easing: string, spring?: SpringParams): string {
  if (
    easing.startsWith("cubic-bezier(") ||
    easing.startsWith("steps(") ||
    easing.startsWith("linear(")
  ) {
    return easing;
  }

  const power = GSAP_POWER_BEZIERS[easing];
  if (power) return power;

  switch (easing) {
    case "linear":
    case "none":
    case "power0":
      return "linear";
    case "ease-in":
      return "ease-in";
    case "ease-out":
      return "ease-out";
    case "ease-in-out":
      return "ease-in-out";
    case "bounce":
      return "cubic-bezier(0.34, 1.56, 0.64, 1)";
    case "spring":
      return supportsLinearEasing() ? springToLinearEasing(spring) : SPRING_CUBIC_BEZIER_FALLBACK;
    case "ease":
    default:
      return "ease";
  }
}

/** Map an easing name to a GSAP ease (a GSAP ease name or an ease function). */
export function mapEasingToGsap(easing: string, spring?: SpringParams): string | EaseFunction {
  if (easing === "spring") {
    return parseLinearEasing(springToLinearEasing(spring)) as EaseFunction;
  }

  if (easing.startsWith("linear(")) {
    return parseLinearEasing(easing) ?? "power2.out";
  }

  if (
    easing.includes(".in") ||
    easing.includes(".out") ||
    easing.includes(".inOut") ||
    easing === "none" ||
    easing === "back" ||
    easing === "bounce" ||
    easing === "elastic"
  ) {
    return easing;
  }

  switch (easing) {
    case "linear":
      return "none";
    case "ease":
    case "ease-out":
      return "power2.out";
    case "ease-in":
      return "power2.in";
    case "ease-in-out":
      return "power2.inOut";
    default:
      return "power2.out";
  }
}
