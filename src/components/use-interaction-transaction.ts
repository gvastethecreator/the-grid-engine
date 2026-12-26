import { useEffect, useMemo, useRef } from "react";
import type { GridEngineProps, InteractionOutcome, Layout, LayoutItem } from "../types";

type EventCallback = NonNullable<GridEngineProps["onDrag"]>;
import type { LayoutResolution } from "../utils/collision";

/** The layout hook steps of one interaction kind (drag or resize). */
export interface InteractionSteps<Target> {
  start(itemId: string): LayoutItem | null;
  move(itemId: string, target: Target): LayoutResolution | undefined;
  stop(itemId: string): LayoutResolution;
  cancel(itemId: string): Layout | null;
}

/** Everything `useInteractionTransaction` reads; it always uses the latest value. */
export interface InteractionTransactionConfig<Target> {
  steps: InteractionSteps<Target>;
  getItem(itemId: string): LayoutItem | undefined;
  getLayout(): Layout;
  /** The item when the gesture started (`dragState.original`, `resizeState.original`). */
  getOriginal(): LayoutItem | null;
  /** The tile element for an event target, reported to callbacks. */
  resolveElement(itemId: string, target: EventTarget | null): HTMLElement | null;
  /** The item a preview reports. */
  previewItem(resolution: LayoutResolution, itemId: string, oldItem: LayoutItem, target: Target): LayoutItem;
  /** The placeholder argument of the start and preview callbacks. */
  placeholder(previewItem: LayoutItem | null): LayoutItem | null;
  onStart?: EventCallback;
  onMove?: EventCallback;
  onStop?: EventCallback;
}

/** Stable handlers for one interaction kind. */
export interface InteractionTransaction<Target> {
  start(itemId: string, event: { nativeEvent?: Event } | Event): void;
  move(itemId: string, target: Target, event?: Event | null): void;
  stop(itemId: string, event?: Event | null): void;
  cancel(itemId: string, event?: Event | null): void;
}

const nativeEventFrom = (event: { nativeEvent?: Event } | Event): Event | null => {
  if (event instanceof Event) return event;
  if ("nativeEvent" in event && event.nativeEvent instanceof Event) return event.nativeEvent;
  return null;
};

const targetOf = (event: Event | null | undefined) =>
  event && "target" in event ? event.target : null;

const outcomeFromStatus = (status: LayoutResolution["status"]): InteractionOutcome => {
  if (status === "rejected") return "rejected";
  if (status === "unchanged") return "no-op";
  return "accepted";
};

/**
 * One drag or resize transaction: start, moves coalesced to one per animation frame,
 * then stop (with its outcome) or cancel. Callbacks get the computed layout and item of
 * each phase, the native event, and the tile element.
 */
export function useInteractionTransaction<Target>(
  config: InteractionTransactionConfig<Target>,
): InteractionTransaction<Target> {
  const configRef = useRef(config);
  configRef.current = config;
  const frameRef = useRef<number | null>(null);
  const pendingRef = useRef<{ itemId: string; target: Target; event: Event | null } | null>(null);
  const contextRef = useRef<{ event: Event | null; element: HTMLElement | null }>({
    event: null,
    element: null,
  });

  const transaction = useMemo<InteractionTransaction<Target>>(() => {
    const capture = (itemId: string, event: Event | null) => {
      contextRef.current = {
        event,
        element: configRef.current.resolveElement(itemId, targetOf(event)),
      };
      return contextRef.current;
    };
    const dropPending = () => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      const pending = pendingRef.current;
      pendingRef.current = null;
      return pending;
    };
    const flush = () => {
      const pending = pendingRef.current;
      pendingRef.current = null;
      if (!pending) return;
      const current = configRef.current;
      const oldItem = current.getItem(pending.itemId);
      if (!oldItem) return;
      const context = capture(pending.itemId, pending.event);
      const resolution = current.steps.move(pending.itemId, pending.target);
      if (!resolution) return;
      const item = current.previewItem(resolution, pending.itemId, oldItem, pending.target);
      current.onMove?.(
        resolution.layout,
        oldItem,
        item,
        current.placeholder(item),
        context.event,
        context.element,
        "preview",
      );
    };

    return {
      start(itemId, event) {
        dropPending();
        const current = configRef.current;
        const item = current.steps.start(itemId);
        if (!item) return;
        const context = capture(itemId, nativeEventFrom(event));
        current.onStart?.(
          current.getLayout(),
          item,
          item,
          current.placeholder(null),
          context.event,
          context.element,
        );
      },
      move(itemId, target, event) {
        pendingRef.current = { itemId, target, event: event ?? null };
        if (frameRef.current !== null) return;
        frameRef.current = requestAnimationFrame(() => {
          frameRef.current = null;
          flush();
        });
      },
      stop(itemId, event) {
        const current = configRef.current;
        // The last move resolves without a preview callback; stop reports the result.
        const pending = dropPending();
        if (pending) current.steps.move(pending.itemId, pending.target);
        const context = capture(itemId, event ?? null);
        const original = current.getOriginal();
        const resolution = current.steps.stop(itemId);
        const item = resolution.layout.find((entry) => entry.i === itemId) ?? original;
        if (!item) return;
        current.onStop?.(
          resolution.layout,
          original ?? item,
          item,
          null,
          context.event,
          context.element,
          outcomeFromStatus(resolution.status),
        );
        contextRef.current = { event: null, element: null };
      },
      cancel(itemId, event) {
        dropPending();
        const current = configRef.current;
        const context = capture(itemId, event ?? null);
        const restored = current.steps.cancel(itemId);
        const item = restored?.find((entry) => entry.i === itemId) ?? current.getItem(itemId);
        if (!restored || !item) return;
        current.onStop?.(restored, item, item, null, context.event, context.element, "cancelled");
        contextRef.current = { event: null, element: null };
      },
    };
  }, []);

  useEffect(
    () => () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      pendingRef.current = null;
      contextRef.current = { event: null, element: null };
    },
    [],
  );

  return transaction;
}
