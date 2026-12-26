import { afterEach, describe, expect, it, vi } from "vitest";
import {
  compileTimeline,
  createTimelinePlayer,
  renderTimelineTile,
  timelineKeyframes,
  type TimelineDriver,
  type TimelineTrack,
  type TimelineTrackTiming,
} from "../timeline";
import { breakpointTimeline, demoTimeline } from "./timeline-fixture";

interface FakeTrack extends TimelineTrack {
  keyframes: Keyframe[];
  timing: TimelineTrackTiming;
  time: number;
  running: boolean;
  cancelled: boolean;
}

/** jsdom has no Web Animations: a driver that only records what the player asks for. */
function fakeDriver() {
  const tracks: FakeTrack[] = [];
  const driver: TimelineDriver = {
    createTrack(_element, keyframes, timing) {
      const track: FakeTrack = {
        keyframes,
        timing: { ...timing },
        time: 0,
        running: false,
        cancelled: false,
        play: () => void (track.running = true),
        pause: () => void (track.running = false),
        get currentTime() {
          return track.time;
        },
        seek: (time) => void (track.time = time),
        setKeyframes: (frames) => void (track.keyframes = frames),
        setTiming: (next) => void (track.timing = { ...next }),
        finished: Promise.resolve(),
        cancel: () => void (track.cancelled = true),
      };
      tracks.push(track);
      return track;
    },
  };
  return { driver, tracks };
}

function makeStage(width = 1200) {
  const stage = document.createElement("div");
  stage.style.cssText = "margin: 4px";
  Object.defineProperty(stage, "clientWidth", { configurable: true, get: () => width });
  document.body.append(stage);
  return { stage, resize: (next: number) => (width = next) };
}

const compiled = compileTimeline(demoTimeline);

afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("createTimelinePlayer", () => {
  it("adds one tile per cast member and plays every track on one clock", () => {
    const { driver, tracks } = fakeDriver();
    const { stage } = makeStage();
    const player = createTimelinePlayer(demoTimeline, stage, { driver, reducedMotion: false });

    expect(stage.style.height).toBe(`${compiled.height}px`);
    expect(stage.style.position).toBe("relative");
    expect(player.elements.map((el) => el.dataset.tile)).toEqual(["a", "b", "c", "d", "e"]);
    expect(player.elements[0].innerHTML).toBe("<strong>A · Revenue</strong><span>move</span>");
    expect(tracks.map((track) => track.timing)).toEqual(
      Array(5).fill({ duration: compiled.duration, loop: true, rate: 1 }),
    );
    expect(tracks.every((track) => track.running)).toBe(true);
    expect(player.playing).toBe(true);
    expect(player.breakpoint).toBeUndefined();
    // px units: a sits at padding 12 and spans 4 of 12 columns of a 1200 px stage.
    expect(tracks[0].keyframes[0]).toMatchObject({
      offset: 0,
      transform: "translate(12px, 12px) scale(1)",
      width: `${Math.round(4 * ((1200 - 24 - 11 * 12) / 12) + 3 * 12)}px`,
      opacity: 1,
    });
  });

  it("seeks, jumps to steps and reports the step, the time and the loop", () => {
    const { driver, tracks } = fakeDriver();
    const player = createTimelinePlayer(compiled, makeStage().stage, { driver, reducedMotion: false, autoplay: false });
    const seen: number[] = [];
    player.on("step", (step) => seen.push(step));

    expect(tracks.some((track) => track.running)).toBe(false);
    player.seekStep(2);
    expect(tracks.map((track) => track.time)).toEqual(Array(5).fill(compiled.steps[2].reached));
    expect(player.step).toBe(2);
    // Clamped to the end, which a looping clock shows as the start.
    player.seek(compiled.duration + 500);
    expect(tracks[0].time).toBe(compiled.duration);
    expect(player.currentTime).toBe(0);
    player.seek(compiled.steps[1].start + 1);
    expect(seen).toEqual([2, 0, 1]);

    // Looping: the clock keeps growing, the position wraps. Not looping: it stops at the end.
    tracks.forEach((track) => (track.time = compiled.duration + 100));
    expect(player.currentTime).toBe(100);
    player.setLoop(false);
    player.setRate(0.5);
    expect(tracks[4].timing).toEqual({ duration: compiled.duration, loop: false, rate: 0.5 });
    expect(player.currentTime).toBe(compiled.duration);
    player.play();
    expect(player.playing).toBe(false);
  });

  it("shows the poster step without autoplay under reduced motion", () => {
    const { driver, tracks } = fakeDriver();
    const player = createTimelinePlayer(compiled, makeStage().stage, { driver, reducedMotion: true });
    expect(tracks.some((track) => track.running)).toBe(false);
    expect(player.currentTime).toBe(compiled.steps[compiled.poster].reached);
    player.play();
    expect(player.playing).toBe(true);
  });

  it("pauses in place when the system switches to reduced motion", () => {
    const query = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal("matchMedia", () => query);
    const { driver } = fakeDriver();
    const player = createTimelinePlayer(compiled, makeStage().stage, { driver });
    player.seek(100);
    expect(player.playing).toBe(true);
    query.matches = true;
    query.dispatchEvent(new Event("change"));
    expect(player.playing).toBe(false);
    expect(player.currentTime).toBe(100);
    player.destroy();
  });

  it("rebuilds px keyframes when the stage resizes; linear units need no rebuild", () => {
    let onResize = () => {};
    const observe = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          onResize = callback;
        }
        observe = observe;
        disconnect() {}
      },
    );
    const { driver, tracks } = fakeDriver();
    const { stage, resize } = makeStage(1200);
    createTimelinePlayer(compiled, stage, { driver, reducedMotion: false });
    const before = tracks[0].keyframes;
    resize(600);
    onResize();
    expect(tracks[0].keyframes).not.toBe(before);
    expect(tracks[0].keyframes[0].width).toBe(`${Math.round(4 * ((600 - 24 - 11 * 12) / 12) + 3 * 12)}px`);

    observe.mockClear();
    const linear = fakeDriver();
    createTimelinePlayer(compiled, makeStage().stage, { driver: linear.driver, units: "linear", reducedMotion: false });
    expect(observe).not.toHaveBeenCalled();
    expect(linear.tracks[0].keyframes[0]).toMatchObject({ left: "12px", width: "calc(33.333% - 16px)", top: "12px", transform: "scale(1)" });
  });

  it("picks the breakpoint from the stage width and swaps keyframes across one, keeping the time", () => {
    let onResize = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          onResize = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    const bp = compileTimeline(breakpointTimeline);
    const framesAt = (view: number, tile: number) =>
      timelineKeyframes({ ...bp, ...bp.breakpoints[view] }, bp.breakpoints[view].tracks[tile].keys, "linear");
    const { driver, tracks } = fakeDriver();
    const { stage, resize } = makeStage(1000);
    const player = createTimelinePlayer(bp, stage, { driver, units: "linear", reducedMotion: false, autoplay: false });
    expect([player.breakpoint, stage.style.height]).toEqual(["lg", "104px"]);
    expect(tracks[2].keyframes).toEqual(framesAt(0, 2));
    player.seek(900);

    // Linear units fit any width: a resize inside lg rebuilds nothing.
    const lg = tracks[2].keyframes;
    resize(950);
    onResize();
    expect(tracks[2].keyframes).toBe(lg);

    resize(700);
    onResize();
    expect([player.breakpoint, stage.style.height]).toEqual(["md", "152px"]);
    expect(tracks[2].keyframes).toEqual(framesAt(1, 2));
    expect(player.currentTime).toBe(900);

    resize(320);
    onResize();
    expect([player.breakpoint, stage.style.height]).toEqual(["sm", "248px"]);
    expect(tracks[2].keyframes).toEqual(framesAt(2, 2));
    expect(player.currentTime).toBe(900);
  });

  it("renders tiles safely and cleans up on destroy", () => {
    const { driver, tracks } = fakeDriver();
    const { stage } = makeStage();
    const doc = {
      ...demoTimeline,
      tiles: [
        { id: "a", label: "<b>A</b>", content: { kind: "html" as const, html: "<em>hi</em><img src=x onerror=alert(1)>" } },
        { id: "b", content: { kind: "image" as const, src: "javascript:alert(1)", alt: "x" } },
        ...demoTimeline.tiles.slice(2),
      ],
    };
    const player = createTimelinePlayer(doc, stage, { driver, reducedMotion: false });
    // Default: text only, no HTML content, no unsafe image.
    expect(player.elements[0].innerHTML).toBe("<strong>&lt;b&gt;A&lt;/b&gt;</strong>");
    expect(player.elements[1].innerHTML).toBe("<strong>b</strong>");
    player.destroy();
    expect(tracks.every((track) => track.cancelled)).toBe(true);
    expect(stage.children).toHaveLength(0);
    expect(stage.style.cssText).toBe("margin: 4px;");

    const sanitized = createTimelinePlayer(doc, stage, { driver, reducedMotion: false, renderTile: renderTimelineTile });
    expect(sanitized.elements[0].innerHTML).toBe("<strong>&lt;b&gt;A&lt;/b&gt;</strong><div><em>hi</em></div>");
  });
});

describe("waapiDriver", () => {
  it("creates a paused track at 0 and swaps linear() for a cubic-bezier where unsupported", async () => {
    vi.resetModules();
    vi.stubGlobal("CSS", { supports: () => false });
    const { waapiDriver } = await import("../timeline/player");
    const animation = { currentTime: 5, playbackRate: 1, pause: vi.fn(), effect: { updateTiming: vi.fn() } };
    const element = document.createElement("div");
    const animate = vi.fn(() => animation);
    Object.assign(element, { animate });

    const track = waapiDriver.createTrack(
      element,
      [{ offset: 0, easing: "linear(0, 1.2 50%, 1)" }, { offset: 1, easing: "linear" }],
      { duration: 900, loop: true, rate: 2 },
    );
    expect(animate).toHaveBeenCalledWith(
      [{ offset: 0, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }, { offset: 1, easing: "linear" }],
      { duration: 900, iterations: Infinity, fill: "both" },
    );
    expect(animation.pause).toHaveBeenCalled();
    expect(track.currentTime).toBe(0);
    expect(animation.playbackRate).toBe(2);
    track.setTiming({ duration: 900, loop: false, rate: 1 });
    expect(animation.effect.updateTiming).toHaveBeenCalledWith({ duration: 900, iterations: 1 });
  });
});
