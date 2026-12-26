export function resolveGridItemElement(
  itemId: string,
  target: EventTarget | null,
  container: HTMLDivElement | null,
): HTMLElement | null {
  if (target instanceof Element) {
    const fromTarget = target.closest(".grid-engine-item");
    if (fromTarget instanceof HTMLElement) return fromTarget;
  }

  if (!container) return null;

  const safeId = itemId.replaceAll('"', '\\"');
  const fallback = container.querySelector(`.grid-engine-item[data-grid-id="${safeId}"]`);
  return fallback instanceof HTMLElement ? fallback : null;
}

/** The origin cancels its own preview when the destination takes the drop. */
export function yieldsToTransfer(element: HTMLElement | null, itemId: string): boolean {
  return element?.closest("[data-tiled-engine-transfer]")?.getAttribute("data-tiled-engine-transfer") === itemId;
}
