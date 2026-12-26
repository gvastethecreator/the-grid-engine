import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import {
  resolveGridItemPointerCompletion,
  resolveGridItemPointerMove,
  type GridItemPointerCompletion,
  type GridItemPointerPhase,
} from "./grid-item-interaction-runtime";

type PointerMoveHandler = (event: PointerEvent) => void;
type PointerEndHandler = (event?: Event | null) => void;

interface GridItemPointerHandlerRefs {
  dragEnd: RefObject<PointerEndHandler | null>;
  dragMove: RefObject<PointerMoveHandler | null>;
  dragCancel?: RefObject<PointerEndHandler | null>;
  resizeEnd: RefObject<PointerEndHandler | null>;
  resizeMove: RefObject<PointerMoveHandler | null>;
  resizeCancel?: RefObject<PointerEndHandler | null>;
}

interface PointerListenerBundle {
  pointerMove: (event: PointerEvent) => void;
  pointerUp: (event: PointerEvent) => void;
  pointerCancel: (event: PointerEvent) => void;
  keyDown: (event: KeyboardEvent) => void;
}

const addPointerListeners = (bundle: PointerListenerBundle) => {
  window.addEventListener("pointermove", bundle.pointerMove);
  window.addEventListener("pointerup", bundle.pointerUp);
  window.addEventListener("pointercancel", bundle.pointerCancel);
  window.addEventListener("keydown", bundle.keyDown);
};

const removePointerListeners = (bundle: PointerListenerBundle) => {
  window.removeEventListener("pointermove", bundle.pointerMove);
  window.removeEventListener("pointerup", bundle.pointerUp);
  window.removeEventListener("pointercancel", bundle.pointerCancel);
  window.removeEventListener("keydown", bundle.keyDown);
};

export const useGridItemPointerSession = (handlers: GridItemPointerHandlerRefs) => {
  const dragListenersRef = useRef<PointerListenerBundle | null>(null);
  const resizeListenersRef = useRef<PointerListenerBundle | null>(null);
  const dragPhaseRef = useRef<GridItemPointerPhase>("idle");
  const resizePhaseRef = useRef<GridItemPointerPhase>("idle");
  const activePointerIdRef = useRef<number | null>(null);
  const captureRef = useRef<{
    element: HTMLElement;
    pointerId: number;
    onLost: (event: PointerEvent) => void;
  } | null>(null);
  const resetDragRef = useRef<() => void>(() => undefined);
  const resetResizeRef = useRef<() => void>(() => undefined);

  const releaseCapture = useCallback(() => {
    const captured = captureRef.current;
    captureRef.current = null;
    if (!captured) return;
    captured.element.removeEventListener("lostpointercapture", captured.onLost);
    try {
      if (captured.element.hasPointerCapture?.(captured.pointerId)) {
        captured.element.releasePointerCapture(captured.pointerId);
      }
    } catch {
      // jsdom and detached nodes may not implement capture.
    }
  }, []);

  const takeCapture = useCallback(
    (element: HTMLElement | null | undefined, pointerId: number) => {
      releaseCapture();
      if (!element?.setPointerCapture) return;
      const onLost = (event: PointerEvent) => {
        if (event.pointerId !== pointerId) return;
        if (!captureRef.current) return;
        captureRef.current = null;
        element.removeEventListener("lostpointercapture", onLost);
        if (dragPhaseRef.current !== "idle") {
          handlers.dragCancel?.current?.(event);
          resetDragRef.current();
        } else if (resizePhaseRef.current !== "idle") {
          handlers.resizeCancel?.current?.(event);
          resetResizeRef.current();
        }
      };
      try {
        element.setPointerCapture(pointerId);
        element.addEventListener("lostpointercapture", onLost);
        captureRef.current = { element, onLost, pointerId };
      } catch {
        // jsdom and detached nodes may not implement capture.
      }
    },
    [handlers.dragCancel, handlers.resizeCancel, releaseCapture],
  );
  const [dragPhase, setDragPhase] = useState<GridItemPointerPhase>("idle");
  const [resizePhase, setResizePhase] = useState<GridItemPointerPhase>("idle");

  const commitDragPhase = useCallback((phase: GridItemPointerPhase) => {
    dragPhaseRef.current = phase;
    setDragPhase(phase);
  }, []);

  const commitResizePhase = useCallback((phase: GridItemPointerPhase) => {
    resizePhaseRef.current = phase;
    setResizePhase(phase);
  }, []);

  const detachDragListeners = useCallback(() => {
    if (!dragListenersRef.current) return;
    removePointerListeners(dragListenersRef.current);
    dragListenersRef.current = null;
  }, []);

  const detachResizeListeners = useCallback(() => {
    if (!resizeListenersRef.current) return;
    removePointerListeners(resizeListenersRef.current);
    resizeListenersRef.current = null;
  }, []);

  const resetDrag = useCallback(() => {
    releaseCapture();
    detachDragListeners();
    activePointerIdRef.current = null;
    commitDragPhase("idle");
  }, [commitDragPhase, detachDragListeners, releaseCapture]);
  resetDragRef.current = resetDrag;

  const resetResize = useCallback(() => {
    releaseCapture();
    detachResizeListeners();
    activePointerIdRef.current = null;
    commitResizePhase("idle");
  }, [commitResizePhase, detachResizeListeners, releaseCapture]);
  resetResizeRef.current = resetResize;

  const attachDragListeners = useCallback(() => {
    if (dragListenersRef.current || typeof window === "undefined") return;

    const isActivePointer = (event: PointerEvent) =>
      activePointerIdRef.current !== null && event.pointerId === activePointerIdRef.current;

    let lastMove: PointerEvent | undefined;
    const bundle: PointerListenerBundle = {
      pointerMove: (event) => {
        if (!isActivePointer(event)) return;
        lastMove = event;
        handlers.dragMove.current?.(event);
      },
      pointerUp: (event) => {
        if (!isActivePointer(event)) return;
        // A quick release can carry a position the browser never sent as a move.
        // Only finish an active drag here. A pending press must remain a click.
        if (dragPhaseRef.current === "active" && lastMove &&
            (lastMove.clientX !== event.clientX || lastMove.clientY !== event.clientY)) {
          handlers.dragMove.current?.(event);
        }
        activePointerIdRef.current = null;
        handlers.dragEnd.current?.(event);
        releaseCapture();
      },
      pointerCancel: (event) => {
        if (!isActivePointer(event)) return;
        activePointerIdRef.current = null;
        handlers.dragCancel?.current?.(event);
        resetDrag();
      },
      keyDown: (event) => {
        if (event.key !== "Escape") return;
        if (dragPhaseRef.current === "idle") return;
        event.preventDefault();
        handlers.dragCancel?.current?.(null);
        resetDrag();
      },
    };
    dragListenersRef.current = bundle;
    addPointerListeners(bundle);
  }, [handlers.dragCancel, handlers.dragEnd, handlers.dragMove, releaseCapture, resetDrag]);

  const attachResizeListeners = useCallback(() => {
    if (resizeListenersRef.current || typeof window === "undefined") return;

    const isActivePointer = (event: PointerEvent) =>
      activePointerIdRef.current !== null && event.pointerId === activePointerIdRef.current;

    const bundle: PointerListenerBundle = {
      pointerMove: (event) => {
        if (!isActivePointer(event)) return;
        handlers.resizeMove.current?.(event);
      },
      pointerUp: (event) => {
        if (!isActivePointer(event)) return;
        activePointerIdRef.current = null;
        handlers.resizeEnd.current?.(event);
        releaseCapture();
      },
      pointerCancel: (event) => {
        if (!isActivePointer(event)) return;
        activePointerIdRef.current = null;
        handlers.resizeCancel?.current?.(event);
        resetResize();
      },
      keyDown: (event) => {
        if (event.key !== "Escape") return;
        if (resizePhaseRef.current === "idle") return;
        event.preventDefault();
        handlers.resizeCancel?.current?.(null);
        resetResize();
      },
    };
    resizeListenersRef.current = bundle;
    addPointerListeners(bundle);
  }, [handlers.resizeCancel, handlers.resizeEnd, handlers.resizeMove, releaseCapture, resetResize]);

  const beginDrag = useCallback(
    (pointerId?: number, captureTarget?: HTMLElement | null) => {
      if (typeof pointerId === "number") {
        activePointerIdRef.current = pointerId;
        takeCapture(captureTarget, pointerId);
      }
      attachDragListeners();
      commitDragPhase("pending");
    },
    [attachDragListeners, commitDragPhase, takeCapture],
  );

  const beginResize = useCallback(
    (pointerId?: number, captureTarget?: HTMLElement | null) => {
      if (typeof pointerId === "number") {
        activePointerIdRef.current = pointerId;
        takeCapture(captureTarget, pointerId);
      }
      attachResizeListeners();
      commitResizePhase("pending");
    },
    [attachResizeListeners, commitResizePhase, takeCapture],
  );

  const moveDrag = useCallback(
    (input: { deltaX: number; deltaY: number; minDistance: number }) => {
      const transition = resolveGridItemPointerMove({ ...input, phase: dragPhaseRef.current });
      if (transition.phase !== dragPhaseRef.current) commitDragPhase(transition.phase);
      return transition;
    },
    [commitDragPhase],
  );

  const moveResize = useCallback(
    (input: { deltaX: number; deltaY: number; minDistance: number }) => {
      const transition = resolveGridItemPointerMove({ ...input, phase: resizePhaseRef.current });
      if (transition.phase !== resizePhaseRef.current) commitResizePhase(transition.phase);
      return transition;
    },
    [commitResizePhase],
  );

  const endDrag = useCallback((): GridItemPointerCompletion => {
    const completion = resolveGridItemPointerCompletion(dragPhaseRef.current);
    resetDrag();
    return completion;
  }, [resetDrag]);

  const endResize = useCallback((): GridItemPointerCompletion => {
    const completion = resolveGridItemPointerCompletion(resizePhaseRef.current);
    resetResize();
    return completion;
  }, [resetResize]);

  useEffect(
    () => () => {
      releaseCapture();
      detachDragListeners();
      detachResizeListeners();
    },
    [detachDragListeners, detachResizeListeners, releaseCapture],
  );

  return {
    attachDragListeners,
    attachResizeListeners,
    beginDrag,
    beginResize,
    detachDragListeners,
    detachResizeListeners,
    dragPhase,
    dragPointerDown: dragPhase !== "idle",
    endDrag,
    endResize,
    localDragging: dragPhase === "active",
    localResizing: resizePhase === "active",
    moveDrag,
    moveResize,
    resetDrag,
    resetResize,
    resizePhase,
    resizePointerDown: resizePhase !== "idle",
  };
};
