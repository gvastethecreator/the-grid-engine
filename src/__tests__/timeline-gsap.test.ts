import gsap from "gsap";
import { afterEach, describe, expect, it } from "vitest";
import { parseLinearEasing } from "../animation/easing-model";
import { compileTimeline, createTimelinePlayer, timelineKeyframes } from "../timeline";
import { gsapDriver } from "../timeline/gsap";
import { demoTimeline } from "./timeline-fixture";

const compiled = compileTimeline(demoTimeline);
const frames = compiled.tracks.map((track) => timelineKeyframes(compiled, track.keys, "px", 1200));
const px = (value: unknown) => Number.parseFloat(String(value));

function makeStage() {
  const stage = document.createElement("div");
  Object.defineProperty(stage, "clientWidth", { configurable: true, get: () => 1200 });
  document.body.append(stage);
  return stage;
}

/** What GSAP drew on a tile: [x, y, width, height, opacity]. */
const drawn = (element: HTMLElement) =>
  ["x", "y", "width", "height", "opacity"].map((key) => Number(gsap.getProperty(element, key)));

/** The WAAPI keyframe of track `index` that holds at `time` (a step's rest). */
const keyframeAt = (index: number, time: number) => {
  const frame = frames[index].filter((f) => (f.offset as number) * compiled.duration <= time).pop()!;
  const [x, y] = String(frame.transform).match(/-?[\d.]+(?=px)/g)!.map(Number);
  return [x, y, px(frame.width), px(frame.height), Number(frame.opacity)];
};

afterEach(() => {
  document.body.innerHTML = "";
});

describe("gsapDriver", () => {
  it("draws the WAAPI frames: every step at rest, the baked spring mid-way, a loop lap as the start", () => {
    const player = createTimelinePlayer(compiled, makeStage(), { driver: gsapDriver, reducedMotion: false, autoplay: false });
    for (const time of [0, ...compiled.steps.map((step) => step.reached)]) {
      player.seek(time);
      player.elements.forEach((element, index) => {
        drawn(element).forEach((value, field) => expect(value).toBeCloseTo(keyframeAt(index, time)[field], 1));
      });
    }

    // B's width springs from 1400 to 2326 ms along the baked linear() curve.
    const [from, to] = [frames[1][1], frames[1][2]];
    const ease = parseLinearEasing(String(from.easing))!;
    player.seek(1700);
    const expected = px(from.width) + (px(to.width) - px(from.width)) * ease(300 / 926);
    expect(Math.abs(drawn(player.elements[1])[2] - expected)).toBeLessThan(0.5);

    // A whole lap shows the start, like WAAPI (E is hidden again).
    player.seek(compiled.duration);
    expect(player.currentTime).toBeLessThan(1);
    expect(drawn(player.elements[4])[4]).toBe(0);
    player.destroy();
  });

  it("plays, pauses, seeks, sets rate and loop, finishes and cancels like waapiDriver", async () => {
    const element = document.createElement("div");
    const jump: Keyframe[] = [
      { offset: 0, opacity: 0, easing: "linear" },
      { offset: 0.5, opacity: 0.5 },
      { offset: 0.5, opacity: 1 },
      { offset: 1, opacity: 1 },
    ];
    const track = gsapDriver.createTrack(element, jump, { duration: 1000, loop: false, rate: 1 });
    expect([track.currentTime, element.style.opacity]).toEqual([0, "0"]);
    track.seek(250);
    expect(element.style.opacity).toBe("0.25");
    // Back onto a jump: the later key, from either side.
    track.seek(900);
    track.seek(500);
    expect(element.style.opacity).toBe("1");

    // A paused seek to the end does not finish; a running one does.
    track.seek(1000);
    track.play();
    expect(track.currentTime).toBe(0);
    track.seek(1000);
    await expect(track.finished).resolves.toBeUndefined();
    track.pause();

    // Rate 2 on GSAP's root clock, advanced by hand (off the ticker): the clock grows past a lap.
    gsap.ticker.remove(gsap.updateRoot);
    try {
      const root = gsap.globalTimeline.time();
      track.setTiming({ duration: 1000, loop: true, rate: 2 });
      track.seek(0);
      track.play();
      gsap.updateRoot(root + 0.25);
      expect(track.currentTime).toBeCloseTo(500, 6);
      gsap.updateRoot(root + 0.75);
      expect(track.currentTime).toBeCloseTo(1500, 6);
      expect(element.style.opacity).toBe("1");
      track.pause();
      gsap.updateRoot(root + 1);
      expect(track.currentTime).toBeCloseTo(1500, 6);
    } finally {
      gsap.ticker.add(gsap.updateRoot);
    }

    const pending = track.finished;
    track.cancel();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(element.style.opacity).toBe("");
  });

  it("shows the poster step under reduced motion", () => {
    const player = createTimelinePlayer(compiled, makeStage(), { driver: gsapDriver, reducedMotion: true });
    const poster = compiled.steps[compiled.poster].reached;
    expect(player.playing).toBe(false);
    expect(player.currentTime).toBe(poster);
    player.elements.forEach((element, index) => {
      drawn(element).forEach((value, field) => expect(value).toBeCloseTo(keyframeAt(index, poster)[field], 1));
    });
    player.destroy();
  });
});
