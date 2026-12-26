import { useEffect, useMemo, useRef } from "react";
import { createEdgeAutoScrollSession } from "../utils/edge-auto-scroll-session";
import type { GridPoint } from "../utils/grid-geometry";

/** Which window event a session is asked to claim. */
export type ExternalDropPhase = "move" | "up" | "cancel" | "escape";

/** Everything `useExternalDropSession` reads; it always uses the latest value. */
export interface ExternalDropSessionConfig {
  /** Window listeners exist only while this is true. */
  enabled: boolean;
  /** The grid that receives the drop. */
  getContainer(): HTMLElement | null;
  /** The element whose scroll ancestor edge auto-scroll moves (default: the container). */
  getScrollOrigin?(): HTMLElement | null;
  /**
   * Whether this event belongs to the running session (pointer ownership, activation
   * threshold). Events it does not claim are ignored.
   */
  claim(event: PointerEvent | KeyboardEvent, phase: ExternalDropPhase): boolean;
  /** The grid cell under a client point, given the container rect read for that event. */
  toCell(point: { x: number; y: number }, rect: DOMRect, container: HTMLElement): GridPoint | null;
  /** A new cell under the pointer, or null when the pointer left the grid. */
  onPreview(cell: GridPoint | null): void;
  /** The release: the cell under the pointer, or null when it was released outside. */
  onDrop(cell: GridPoint | null, event: PointerEvent): void;
  /** `pointercancel` or Escape. */
  onCancel(event: PointerEvent | KeyboardEvent): void;
}

/** Control of a running external drop session. */
export interface ExternalDropSession {
  /** Forgets the last previewed cell, so the next move previews again. */
  reset(): void;
  /** Stops edge auto-scroll and any pending preview (the caller ends its own session). */
  stop(): void;
}

const NOT_REPORTED = undefined;

/**
 * A pointer session on `window` for a drop that starts outside the grid (a palette item,
 * a tile from another grid). Each move reads the container rect once; previews run at
 * most once per animation frame and only when the cell changes; edge auto-scroll follows
 * the pointer. The release resolves right away from its own event.
 */
export function useExternalDropSession(config: ExternalDropSessionConfig): ExternalDropSession {
  const configRef = useRef(config);
  configRef.current = config;
  const lastCellRef = useRef<GridPoint | null | undefined>(NOT_REPORTED);
  const stopRef = useRef<() => void>(() => undefined);

  const session = useMemo<ExternalDropSession>(
    () => ({
      reset() {
        lastCellRef.current = NOT_REPORTED;
      },
      stop() {
        stopRef.current();
        lastCellRef.current = NOT_REPORTED;
      },
    }),
    [],
  );

  const { enabled } = config;
  useEffect(() => {
    if (!enabled) return;
    lastCellRef.current = NOT_REPORTED;
    let frame: number | null = null;
    let pending: GridPoint | null = null;

    const report = (cell: GridPoint | null) => {
      const last = lastCellRef.current;
      if (cell === null ? last === null : last?.x === cell.x && last.y === cell.y) return;
      lastCellRef.current = cell;
      configRef.current.onPreview(cell);
    };

    const cellAt = (point: { x: number; y: number }): GridPoint | null | "outside" => {
      const current = configRef.current;
      const container = current.getContainer();
      if (!container) return "outside";
      const rect = container.getBoundingClientRect();
      if (
        rect.width <= 0 ||
        rect.height <= 0 ||
        point.x < rect.left ||
        point.x > rect.right ||
        point.y < rect.top ||
        point.y > rect.bottom
      ) {
        return "outside";
      }
      return current.toCell(point, rect, container);
    };

    const scroll = createEdgeAutoScrollSession({
      getOrigin: () => {
        const current = configRef.current;
        return current.getScrollOrigin?.() ?? current.getContainer();
      },
      // A scroll moves the grid under a still pointer: preview the new cell now.
      onScrolled: (pointer) => {
        const cell = cellAt(pointer);
        if (cell === "outside") leave();
        else if (cell) report(cell);
      },
    });

    const leave = () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      pending = null;
      scroll.stop();
      report(null);
    };

    // A new cell previews right away, then at most once per frame with the latest cell.
    const schedule = (cell: GridPoint) => {
      if (frame !== null) {
        pending = cell;
        return;
      }
      const last = lastCellRef.current;
      if (last && last.x === cell.x && last.y === cell.y) return;
      report(cell);
      frame = requestAnimationFrame(() => {
        frame = null;
        const next = pending;
        pending = null;
        if (next) schedule(next);
      });
    };

    const stopFrames = () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      pending = null;
      scroll.stop();
    };

    stopRef.current = stopFrames;

    const onMove = (event: PointerEvent) => {
      if (!configRef.current.claim(event, "move")) return;
      const point = { x: event.clientX, y: event.clientY };
      const cell = cellAt(point);
      if (cell === "outside") {
        leave();
        return;
      }
      scroll.tick(point);
      if (cell) schedule(cell);
    };
    const onUp = (event: PointerEvent) => {
      const current = configRef.current;
      if (!current.claim(event, "up")) return;
      stopFrames();
      const cell = cellAt({ x: event.clientX, y: event.clientY });
      lastCellRef.current = NOT_REPORTED;
      current.onDrop(cell === "outside" ? null : cell, event);
    };
    const onCancel = (event: PointerEvent) => {
      const current = configRef.current;
      if (!current.claim(event, "cancel")) return;
      stopFrames();
      lastCellRef.current = NOT_REPORTED;
      current.onCancel(event);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const current = configRef.current;
      if (!current.claim(event, "escape")) return;
      stopFrames();
      lastCellRef.current = NOT_REPORTED;
      current.onCancel(event);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    return () => {
      stopFrames();
      stopRef.current = () => undefined;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
    };
  }, [enabled]);

  return session;
}
