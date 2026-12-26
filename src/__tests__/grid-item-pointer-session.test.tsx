// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it } from "vitest";

import { useGridItemPointerSession } from "../components/use-grid-item-pointer-session";

describe("grid item pointer session", () => {
  it("owns pending, active, finish and cancel transitions for drag and resize", () => {
    const { result } = renderHook(() => {
      const end = useRef(() => undefined);
      const move = useRef(() => undefined);
      return useGridItemPointerSession({
        dragEnd: end,
        dragMove: move,
        resizeEnd: end,
        resizeMove: move,
      });
    });

    act(() => result.current.beginDrag());
    expect(result.current).toMatchObject({ dragPhase: "pending", dragPointerDown: true });

    act(() => {
      expect(result.current.moveDrag({ deltaX: 2, deltaY: 2, minDistance: 5 })).toEqual({
        phase: "pending",
        started: false,
      });
      expect(result.current.moveDrag({ deltaX: 3, deltaY: 4, minDistance: 5 })).toEqual({
        phase: "active",
        started: true,
      });
    });
    expect(result.current.localDragging).toBe(true);

    let dragCompletion: string | undefined;
    act(() => {
      dragCompletion = result.current.endDrag();
    });
    expect(dragCompletion).toBe("finish");
    expect(result.current.dragPhase).toBe("idle");

    act(() => result.current.beginResize());
    let resizeCompletion: string | undefined;
    act(() => {
      resizeCompletion = result.current.endResize();
    });
    expect(resizeCompletion).toBe("cancel");
    expect(result.current.resizePhase).toBe("idle");
  });

  it("routes drag and resize events through one listener owner without duplicate attachment", () => {
    const calls = { dragEnd: 0, dragMove: 0, resizeEnd: 0, resizeMove: 0 };
    const { result } = renderHook(() => {
      const dragEnd = useRef(() => {
        calls.dragEnd += 1;
      });
      const dragMove = useRef(() => {
        calls.dragMove += 1;
      });
      const resizeEnd = useRef(() => {
        calls.resizeEnd += 1;
      });
      const resizeMove = useRef(() => {
        calls.resizeMove += 1;
      });

      return useGridItemPointerSession({ dragEnd, dragMove, resizeEnd, resizeMove });
    });

    act(() => {
      result.current.beginDrag(1);
      result.current.attachDragListeners();
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1 }));
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));
    });

    expect(calls).toMatchObject({ dragEnd: 1, dragMove: 1 });

    act(() => {
      result.current.detachDragListeners();
      result.current.beginResize(2);
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 2 }));
      window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 2 }));
    });

    expect(calls).toEqual({ dragEnd: 1, dragMove: 1, resizeEnd: 0, resizeMove: 1 });
  });

  it("detaches every active window listener on unmount", () => {
    let moveCount = 0;
    const { result, unmount } = renderHook(() => {
      const end = useRef(() => undefined);
      const move = useRef(() => {
        moveCount += 1;
      });
      return useGridItemPointerSession({
        dragEnd: end,
        dragMove: move,
        resizeEnd: end,
        resizeMove: move,
      });
    });

    act(() => {
      result.current.attachDragListeners();
      result.current.attachResizeListeners();
    });
    unmount();
    window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1 }));

    expect(moveCount).toBe(0);
  });

  it("ignores foreign pointers and does not treat pointercancel as accept", () => {
    const calls = { end: 0, move: 0, cancel: 0 };
    const { result } = renderHook(() => {
      const dragEnd = useRef(() => {
        calls.end += 1;
      });
      const dragMove = useRef(() => {
        calls.move += 1;
      });
      const dragCancel = useRef(() => {
        calls.cancel += 1;
      });
      const idle = useRef(() => undefined);
      return useGridItemPointerSession({
        dragCancel,
        dragEnd,
        dragMove,
        resizeEnd: idle,
        resizeMove: idle,
      });
    });

    act(() => {
      result.current.beginDrag(1);
      window.dispatchEvent(new PointerEvent("pointermove", { pointerId: 999 }));
      window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 999 }));
      window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 1 }));
    });

    expect(calls).toEqual({ end: 0, move: 0, cancel: 1 });
  });

  it("cancels an active pointer session on Escape and does not accept", () => {
    const calls = { end: 0, cancel: 0 };
    const { result } = renderHook(() => {
      const dragEnd = useRef(() => {
        calls.end += 1;
      });
      const dragCancel = useRef(() => {
        calls.cancel += 1;
      });
      const idle = useRef(() => undefined);
      return useGridItemPointerSession({
        dragCancel,
        dragEnd,
        dragMove: idle,
        resizeEnd: idle,
        resizeMove: idle,
      });
    });

    act(() => {
      result.current.beginDrag(1);
      result.current.moveDrag({ deltaX: 20, deltaY: 0, minDistance: 5 });
    });
    expect(result.current.localDragging).toBe(true);

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });

    expect(calls).toEqual({ end: 0, cancel: 1 });
    expect(result.current.dragPhase).toBe("idle");
  });

  it("takes and releases pointer capture on every terminal path", () => {
    const element = document.createElement("div");
    const ops: string[] = [];
    let holding = false;
    element.setPointerCapture = ((id: number) => {
      ops.push(`set:${id}`);
      holding = true;
    }) as HTMLElement["setPointerCapture"];
    element.releasePointerCapture = ((id: number) => {
      ops.push(`release:${id}`);
      holding = false;
    }) as HTMLElement["releasePointerCapture"];
    element.hasPointerCapture = (() => holding) as HTMLElement["hasPointerCapture"];

    const { result, unmount } = renderHook(() => {
      const idle = useRef(() => undefined);
      return useGridItemPointerSession({
        dragCancel: idle,
        dragEnd: idle,
        dragMove: idle,
        resizeEnd: idle,
        resizeMove: idle,
      });
    });

    act(() => {
      result.current.beginDrag(4, element);
    });
    expect(ops).toEqual(["set:4"]);

    act(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 4 }));
    });
    expect(ops).toEqual(["set:4", "release:4"]);

    act(() => {
      result.current.beginDrag(5, element);
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(ops).toEqual(["set:4", "release:4", "set:5", "release:5"]);

    act(() => {
      result.current.beginDrag(6, element);
    });
    unmount();
    expect(ops.at(-1)).toBe("release:6");
  });

  it("cancels when pointer capture is lost", () => {
    const element = document.createElement("div");
    element.setPointerCapture = (() => undefined) as HTMLElement["setPointerCapture"];
    element.releasePointerCapture = (() => undefined) as HTMLElement["releasePointerCapture"];
    element.hasPointerCapture = (() => false) as HTMLElement["hasPointerCapture"];
    const calls = { cancel: 0 };
    const { result } = renderHook(() => {
      const dragCancel = useRef(() => {
        calls.cancel += 1;
      });
      const idle = useRef(() => undefined);
      return useGridItemPointerSession({
        dragCancel,
        dragEnd: idle,
        dragMove: idle,
        resizeEnd: idle,
        resizeMove: idle,
      });
    });

    act(() => {
      result.current.beginDrag(9, element);
      element.dispatchEvent(new PointerEvent("lostpointercapture", { pointerId: 9, bubbles: true }));
    });

    expect(calls.cancel).toBe(1);
    expect(result.current.dragPhase).toBe("idle");
  });
});
