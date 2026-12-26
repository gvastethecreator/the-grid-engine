import type { GridItemKeyboardMode } from "../types";

export type { GridItemKeyboardMode } from "../types";
export type GridItemPointerPhase = "active" | "idle" | "pending";
export type GridItemPointerCompletion = "cancel" | "finish" | "ignore";

export const resolveGridItemPointerMove = (input: {
  deltaX: number;
  deltaY: number;
  minDistance: number;
  phase: GridItemPointerPhase;
}): { phase: GridItemPointerPhase; started: boolean } => {
  if (input.phase === "idle" || input.phase === "active") {
    return { phase: input.phase, started: false };
  }

  const minDistance = Number.isFinite(input.minDistance) ? Math.max(0, input.minDistance) : 0;
  const traveled = Math.hypot(input.deltaX, input.deltaY);

  return traveled >= minDistance
    ? { phase: "active", started: true }
    : { phase: "pending", started: false };
};

export const resolveGridItemPointerCompletion = (
  phase: GridItemPointerPhase,
): GridItemPointerCompletion => {
  if (phase === "active") return "finish";
  if (phase === "pending") return "cancel";
  return "ignore";
};

export type GridItemKeyboardAction =
  | { kind: "cancel"; mode: GridItemKeyboardMode }
  | { kind: "finish"; mode: GridItemKeyboardMode }
  | { dx: number; dy: number; kind: "nudge"; mode: GridItemKeyboardMode }
  | { dx: number; dy: number; kind: "navigate" }
  | { kind: "start-drag" }
  | { kind: "start-resize" }
  | { kind: "none" };

export const resolveGridItemKeyboardAction = (input: {
  canResize: boolean;
  key: string;
  mode: GridItemKeyboardMode | null;
}): GridItemKeyboardAction => {
  if (input.key === " " || input.key === "Enter") {
    if (!input.mode) return { kind: "start-drag" };
    return { kind: "finish", mode: input.mode };
  }

  if ((input.key === "r" || input.key === "R") && input.canResize && !input.mode) {
    return { kind: "start-resize" };
  }

  if (input.key === "Escape" && input.mode) {
    return { kind: "cancel", mode: input.mode };
  }

  if (input.key.startsWith("Arrow") && !input.mode) {
    if (input.key === "ArrowLeft") return { kind: "navigate", dx: -1, dy: 0 };
    if (input.key === "ArrowRight") return { kind: "navigate", dx: 1, dy: 0 };
    if (input.key === "ArrowUp") return { kind: "navigate", dx: 0, dy: -1 };
    if (input.key === "ArrowDown") return { kind: "navigate", dx: 0, dy: 1 };
    return { kind: "none" };
  }

  if (!input.mode || !input.key.startsWith("Arrow")) {
    return { kind: "none" };
  }

  if (input.key === "ArrowLeft") return { kind: "nudge", mode: input.mode, dx: -1, dy: 0 };
  if (input.key === "ArrowRight") return { kind: "nudge", mode: input.mode, dx: 1, dy: 0 };
  if (input.key === "ArrowUp") return { kind: "nudge", mode: input.mode, dx: 0, dy: -1 };
  if (input.key === "ArrowDown") return { kind: "nudge", mode: input.mode, dx: 0, dy: 1 };

  return { kind: "none" };
};
