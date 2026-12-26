import { describe, expect, it, vi } from "vitest";

import type { AnimationAdapter } from "../animation";
import {
  createGridItemMotion,
  type MotionScheduler,
} from "../components/grid-item-motion";

function createScheduler() {
  let nextId = 1;
  const frames = new Map<number, () => void>();
  const timers = new Map<number, () => void>();
  const allFrames = new Map<number, () => void>();

  const scheduler: MotionScheduler = {
    requestFrame(task) {
      const id = nextId++;
      frames.set(id, task);
      allFrames.set(id, task);
      return id;
    },
    cancelFrame(id) {
      frames.delete(id);
    },
    setTimer(task) {
      const id = nextId++;
      timers.set(id, task);
      return id;
    },
    clearTimer(id) {
      timers.delete(id);
    },
  };

  return {
    scheduler,
    frames,
    timers,
    flushNextFrame() {
      const entry = frames.entries().next().value as [number, () => void] | undefined;
      if (!entry) return;
      frames.delete(entry[0]);
      entry[1]();
    },
    runCanceledFrame(id: number) {
      allFrames.get(id)?.();
    },
  };
}

function createAdapter(name: AnimationAdapter["name"] = "waapi") {
  return {
    name,
    init: vi.fn(),
    animate: vi.fn(() => ({ stop: vi.fn(), finished: Promise.resolve() })),
    set: vi.fn(),
    kill: vi.fn(),
  } satisfies AnimationAdapter;
}

describe("grid item motion", () => {
  it("owns adapter replacement and disposal", () => {
    const fake = createScheduler();
    const motion = createGridItemMotion(fake.scheduler);
    const element = document.createElement("div");
    const first = createAdapter("waapi");
    const second = createAdapter("css");

    motion.update({ kind: "binding", adapter: first, element });
    motion.update({
      kind: "animation",
      channel: "layout",
      target: { x: 10, y: 20 },
      animate: true,
    });
    motion.update({ kind: "binding", adapter: second, element });
    motion.dispose();
    motion.dispose();

    expect(first.init).toHaveBeenCalledTimes(1);
    expect(first.animate).toHaveBeenCalledTimes(1);
    expect(first.kill).toHaveBeenCalledTimes(1);
    expect(second.init).toHaveBeenCalledTimes(1);
    expect(second.kill).toHaveBeenCalledTimes(1);
  });

  it("cancels every channel and rejects stale callbacks after disposal", () => {
    const fake = createScheduler();
    const motion = createGridItemMotion(fake.scheduler);
    const adapter = createAdapter();
    const calls: string[] = [];

    motion.update({ kind: "binding", adapter, element: document.createElement("div") });
    motion.update({ kind: "frame", channel: "pickup", run: () => calls.push("pickup") });
    const pickupFrameId = [...fake.frames.keys()][0];
    motion.close({
      kind: "timer",
      channel: "settle",
      delayMs: 96,
      commit: () => calls.push("settle"),
    });
    motion.close({
      kind: "double-frame",
      channel: "keyboard-stop",
      commit: () => calls.push("keyboard"),
    });

    motion.dispose();
    fake.runCanceledFrame(pickupFrameId);
    for (const task of fake.timers.values()) task();
    while (fake.frames.size > 0) fake.flushNextFrame();

    expect(calls).toEqual([]);
    expect(fake.frames.size).toBe(0);
    expect(fake.timers.size).toBe(0);
    expect(adapter.kill).toHaveBeenCalledTimes(1);
  });

  it("coalesces preview frames and preserves the two-frame keyboard close", () => {
    const fake = createScheduler();
    const motion = createGridItemMotion(fake.scheduler);
    const calls: string[] = [];

    motion.update({
      kind: "frame",
      channel: "preview",
      replace: false,
      run: () => calls.push("first"),
    });
    motion.update({
      kind: "frame",
      channel: "preview",
      replace: false,
      run: () => calls.push("second"),
    });
    fake.flushNextFrame();

    motion.close({
      kind: "double-frame",
      channel: "keyboard-stop",
      commit: () => calls.push("keyboard"),
    });
    fake.flushNextFrame();
    expect(calls).toEqual(["first"]);
    fake.flushNextFrame();

    expect(calls).toEqual(["first", "keyboard"]);
  });
});
