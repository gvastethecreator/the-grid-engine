import type {
  AnimationAdapter,
  AnimationTarget,
} from "../animation";

export type GridItemMotionChannel =
  | "layout"
  | "drag"
  | "preview"
  | "pickup"
  | "release"
  | "settle"
  | "keyboard-stop";

export interface MotionScheduler {
  requestFrame(task: () => void): number;
  cancelFrame(id: number): void;
  setTimer(task: () => void, delayMs: number): number;
  clearTimer(id: number): void;
}

export const browserMotionScheduler: MotionScheduler = {
  requestFrame: (task) => window.requestAnimationFrame(task),
  cancelFrame: (id) => window.cancelAnimationFrame(id),
  setTimer: (task, delayMs) => window.setTimeout(task, delayMs),
  clearTimer: (id) => window.clearTimeout(id),
};

type AnimationOptions = Parameters<AnimationAdapter["animate"]>[2];

export type GridItemMotionUpdate =
  | {
      kind: "binding";
      adapter: AnimationAdapter;
      element: HTMLElement | null;
    }
  | {
      kind: "animation";
      channel: GridItemMotionChannel;
      target: AnimationTarget;
      animate: boolean;
      options?: AnimationOptions;
    }
  | {
      kind: "frame";
      channel: GridItemMotionChannel;
      run: () => void;
      replace?: boolean;
    };

export type GridItemMotionClose =
  | {
      kind: "timer";
      channel: GridItemMotionChannel;
      delayMs: number;
      commit: () => void;
    }
  | {
      kind: "double-frame";
      channel: GridItemMotionChannel;
      commit: () => void;
    };

export interface GridItemMotion {
  update(command: GridItemMotionUpdate): void;
  close(command: GridItemMotionClose): void;
  cancel(channel?: GridItemMotionChannel): void;
  hasFrame(channel: GridItemMotionChannel): boolean;
  stopAnimations(): void;
  dispose(): void;
}

export function createGridItemMotion(
  scheduler: MotionScheduler = browserMotionScheduler,
): GridItemMotion {
  const frames = new Map<GridItemMotionChannel, number>();
  const timers = new Map<GridItemMotionChannel, number>();
  const generations = new Map<GridItemMotionChannel, number>();
  let adapter: AnimationAdapter | null = null;
  let element: HTMLElement | null = null;
  let disposed = false;

  const generationFor = (channel: GridItemMotionChannel) => generations.get(channel) ?? 0;

  const cancelChannel = (channel: GridItemMotionChannel) => {
    const frame = frames.get(channel);
    if (frame !== undefined) {
      scheduler.cancelFrame(frame);
      frames.delete(channel);
    }
    const timer = timers.get(channel);
    if (timer !== undefined) {
      scheduler.clearTimer(timer);
      timers.delete(channel);
    }
    generations.set(channel, generationFor(channel) + 1);
  };

  const cancel = (channel?: GridItemMotionChannel) => {
    if (channel) {
      cancelChannel(channel);
      return;
    }

    const channels = new Set([...frames.keys(), ...timers.keys(), ...generations.keys()]);
    for (const activeChannel of channels) {
      cancelChannel(activeChannel);
    }
  };

  const stopAnimations = () => {
    if (!element) return;

    adapter?.kill(element);
    if (typeof element.getAnimations === "function") {
      for (const animation of element.getAnimations()) {
        animation.cancel();
      }
    }
    // Cut in-flight CSS transitions, then hand `transition` back to its owner
    // (React's inline style or the stylesheet). Reading computed style flushes
    // the `none` value so the running transitions are cancelled, not resumed.
    const ownerTransition = element.style.transition;
    element.style.transition = "none";
    void getComputedStyle(element).transitionProperty;
    element.style.transition = ownerTransition;
  };

  const scheduleFrame = (
    channel: GridItemMotionChannel,
    run: () => void,
    replace = true,
  ) => {
    if (disposed) return;
    if (frames.has(channel)) {
      if (!replace) return;
      cancelChannel(channel);
    }

    const generation = generationFor(channel);
    const id = scheduler.requestFrame(() => {
      frames.delete(channel);
      if (disposed || generationFor(channel) !== generation) return;
      run();
    });
    frames.set(channel, id);
  };

  const scheduleTimer = (
    channel: GridItemMotionChannel,
    delayMs: number,
    commit: () => void,
  ) => {
    if (disposed) return;
    cancelChannel(channel);
    const generation = generationFor(channel);
    const id = scheduler.setTimer(() => {
      timers.delete(channel);
      if (disposed || generationFor(channel) !== generation) return;
      commit();
    }, Math.max(0, delayMs));
    timers.set(channel, id);
  };

  const update = (command: GridItemMotionUpdate) => {
    if (command.kind === "binding") {
      if (!disposed && adapter === command.adapter && element === command.element) {
        return;
      }
      if (adapter && element) {
        stopAnimations();
      }
      cancel();
      adapter = command.adapter;
      element = command.element;
      disposed = false;
      adapter.init?.();
      return;
    }
    if (disposed) return;

    if (command.kind === "frame") {
      scheduleFrame(command.channel, command.run, command.replace);
      return;
    }

    if (!adapter || !element) return;
    if (command.animate) {
      adapter.animate(element, command.target, command.options);
    } else {
      adapter.set(element, command.target);
    }
  };

  const close = (command: GridItemMotionClose) => {
    if (command.kind === "timer") {
      scheduleTimer(command.channel, command.delayMs, command.commit);
      return;
    }

    cancelChannel(command.channel);
    scheduleFrame(command.channel, () => {
      scheduleFrame(command.channel, command.commit);
    });
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancel();
    stopAnimations();
    adapter = null;
    element = null;
  };

  return {
    update,
    close,
    cancel,
    hasFrame: (channel) => frames.has(channel),
    stopAnimations,
    dispose,
  };
}
