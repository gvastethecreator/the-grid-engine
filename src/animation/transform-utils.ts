/**
 * Utilities to read current translate values in a robust way across animation engines.
 */

function toNumber(value: string | undefined): number {
  if (!value) return 0;
  const parsed = Number.parseFloat(value.trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

function fromMatrix(transform: string): { x: number; y: number } | null {
  const matrixMatch = transform.match(/^matrix\((.+)\)$/);
  if (matrixMatch) {
    const values = matrixMatch[1].split(",").map((token) => toNumber(token));
    if (values.length >= 6) {
      return { x: values[4] ?? 0, y: values[5] ?? 0 };
    }
  }

  const matrix3dMatch = transform.match(/^matrix3d\((.+)\)$/);
  if (matrix3dMatch) {
    const values = matrix3dMatch[1].split(",").map((token) => toNumber(token));
    if (values.length >= 16) {
      return { x: values[12] ?? 0, y: values[13] ?? 0 };
    }
  }

  return null;
}

function fromTranslateFunctions(transform: string): { x: number; y: number } | null {
  const translate3dMatch = transform.match(/translate3d\(([^,]+),\s*([^,]+),\s*([^)]+)\)/);
  if (translate3dMatch) {
    return {
      x: toNumber(translate3dMatch[1]),
      y: toNumber(translate3dMatch[2]),
    };
  }

  const translateMatch = transform.match(/translate\(([^,]+)(?:,\s*([^)]+))?\)/);
  if (translateMatch) {
    return {
      x: toNumber(translateMatch[1]),
      y: toNumber(translateMatch[2]),
    };
  }

  const translateXMatch = transform.match(/translateX\(([^)]+)\)/);
  const translateYMatch = transform.match(/translateY\(([^)]+)\)/);
  if (translateXMatch || translateYMatch) {
    return {
      x: toNumber(translateXMatch?.[1]),
      y: toNumber(translateYMatch?.[1]),
    };
  }

  return null;
}

function parseTranslate(transform: string): { x: number; y: number } {
  if (!transform || transform === "none") return { x: 0, y: 0 };
  return fromMatrix(transform) ?? fromTranslateFunctions(transform) ?? { x: 0, y: 0 };
}

/**
 * Translate the element shows on screen right now. Unlike
 * {@link getCurrentTranslate} it reads the computed style first, so a running
 * WAAPI animation or CSS transition reports its in-flight value.
 */
export function getVisualTranslate(element: HTMLElement): { x: number; y: number } {
  if (typeof window === "undefined") return parseTranslate(element.style.transform);
  return parseTranslate(window.getComputedStyle(element).transform);
}

export function getCurrentTranslate(element: HTMLElement): { x: number; y: number } {
  const inlineTransform = element.style.transform;
  const computedTransform =
    typeof window !== "undefined" ? window.getComputedStyle(element).transform : "";

  const candidate =
    inlineTransform && inlineTransform !== "none"
      ? inlineTransform
      : computedTransform && computedTransform !== "none"
        ? computedTransform
        : "";

  return parseTranslate(candidate);
}
