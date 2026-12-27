import {
  Profiler,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ProfilerOnRenderCallback,
} from "react";
import {
  GridEngine,
  type Layout,
  type LayoutItem,
} from "the-grid-engine";
import { compact, resolveGridDrag, type DragResolutionConfig } from "the-grid-engine/core";
import "the-grid-engine/styles.css";
import "./fixtures.css";

declare global {
  interface Window {
    __gridEnginePerf?: PerfReport;
    __gridEngineDragWork?: number[];
  }
}

type Density = "dense" | "sparse";
/** `drag` moves t0, `resize` pulls t0's se handle, `palette` drops a 2x2 item from outside. */
type Mode = "drag" | "resize" | "palette";

interface SampleStats {
  n: number;
  median: number | null;
  p95: number | null;
  max: number | null;
  over16_7: number;
  over50: number;
  samples: number[];
}

interface MountTiming {
  /** Profiler `actualDuration` of the first commit of the grid subtree. */
  render: number | null;
  /** Grid render start → layout effects of the grid subtree done (commit included). */
  toLayoutEffects: number | null;
  /** Grid render start → passive effects of the grid subtree done. */
  toPassiveEffects: number | null;
  /** Grid render start → second animation frame after the first commit. */
  toPaint: number | null;
}

interface PerfReport {
  mode: Mode;
  fixture: {
    count: number;
    density: Density;
    cols: 12;
    compactType: "vertical" | null;
    collisionMode: "push";
    renderedY?: number[];
  };
  viewport: { width: number; height: number };
  mount: MountTiming;
  /** `change` listeners added on `matchMedia` lists while the page lives. */
  mediaListeners: { added: number; removed: number; live: number };
  resolution: {
    compact: SampleStats;
    resolveGridDrag: SampleStats;
    warmups: number;
    measured: number;
    percentile: string;
  };
  interaction: {
    rAF: SampleStats;
    reactCommit: SampleStats;
    inputToPaint: SampleStats;
    scheduledResolver: SampleStats;
    /** Whole `pointermove` dispatch on window: first capture listener → last bubble listener. */
    pointerMoveHandler: SampleStats;
    dragCallbacks?: number;
    resizeCallbacks?: number;
    paletteDrops?: number;
    /** Row nodes React inserted (moved) inside the grid during the gesture. */
    domRowMoves: number;
    longTasks: { n: number; max: number | null; over50: number; entries: Array<{ start: number; duration: number }> };
    overruns: Array<{
      kind: "rAF" | "reactCommit" | "inputToPaint" | "scheduledResolver" | "longTask";
      ms: number;
      at: number;
    }>;
  };
  /** Filled 600 ms after pointerup. */
  release?: {
    /** `pointerup` dispatch on window, capture → bubble. */
    pointerUpHandler: number | null;
    /** Profiler commits in the 600 ms after pointerup. */
    commits: SampleStats;
    /** Longest gap between two animation frames in the 600 ms after pointerup. */
    maxFrameGap: number | null;
    /** pointerup → first animation frame. */
    firstFrame: number | null;
    longTasks: Array<{ start: number; duration: number }>;
    domRowMoves: number;
  };
}

const params = new URLSearchParams(window.location.search);
const isPerfPage = params.get("page") === "perf";

// Count `matchMedia` change listeners before any grid mounts (module scope runs first).
const mediaListenerCount = { added: 0, removed: 0 };
if (isPerfPage && typeof window.matchMedia === "function") {
  const original = window.matchMedia.bind(window);
  window.matchMedia = (query: string) => {
    const list = original(query);
    const add = list.addEventListener.bind(list);
    const remove = list.removeEventListener.bind(list);
    list.addEventListener = ((type: string, ...rest: [EventListenerOrEventListenerObject, unknown?]) => {
      if (type === "change") mediaListenerCount.added += 1;
      return add(type as "change", ...(rest as [EventListener]));
    }) as MediaQueryList["addEventListener"];
    list.removeEventListener = ((type: string, ...rest: [EventListenerOrEventListenerObject, unknown?]) => {
      if (type === "change") mediaListenerCount.removed += 1;
      return remove(type as "change", ...(rest as [EventListener]));
    }) as MediaQueryList["removeEventListener"];
    return list;
  };
}

const DRAG_CONFIG: DragResolutionConfig = {
  adaptiveSwap: true,
  allowOverlap: false,
  collisionMaxIterations: 50,
  collisionMaxPushItems: 50,
  collisionMode: "push",
  cols: 12,
  compactType: "vertical",
  preventCollision: false,
};

const PALETTE_ITEM: LayoutItem = { i: "palette-new", x: 0, y: 0, w: 2, h: 2 };

function makeLayout(count: number, density: Density): Layout {
  return Array.from({ length: count }, (_, index) => ({
    h: 1,
    i: `t${index}`,
    w: 1,
    x: index % 12,
    y: density === "sparse" ? index * 4 : Math.floor(index / 12),
  }));
}

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].toSorted((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[idx] ?? null;
}

function toStats(samples: number[]): SampleStats {
  return {
    max: samples.length === 0 ? null : Math.max(...samples),
    median: percentile(samples, 0.5),
    n: samples.length,
    over16_7: samples.filter((value) => value > 16.7).length,
    over50: samples.filter((value) => value > 50).length,
    p95: percentile(samples, 0.95),
    samples,
  };
}

function sampleWork(fn: () => void, warmups: number, measured: number): number[] {
  for (let i = 0; i < warmups; i++) fn();
  const times: number[] = [];
  for (let i = 0; i < measured; i++) {
    const start = performance.now();
    fn();
    times.push(performance.now() - start);
  }
  return times;
}

const mountTiming: MountTiming & { start: number | null } = {
  render: null,
  start: null,
  toLayoutEffects: null,
  toPassiveEffects: null,
  toPaint: null,
};

/** Rendered right before the grid: its render marks the start of the grid's first render. */
function MountStart() {
  mountTiming.start ??= performance.now();
  return null;
}

/** Rendered right after the grid: its effects run after the grid subtree's effects. */
function MountEnd() {
  useLayoutEffect(() => {
    if (mountTiming.start === null || mountTiming.toLayoutEffects !== null) return;
    mountTiming.toLayoutEffects = performance.now() - mountTiming.start;
  }, []);
  useEffect(() => {
    if (mountTiming.start === null || mountTiming.toPassiveEffects !== null) return;
    const start = mountTiming.start;
    mountTiming.toPassiveEffects = performance.now() - start;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        mountTiming.toPaint ??= performance.now() - start;
      }),
    );
  }, []);
  return null;
}

export function PerfHarness() {
  const count = Number(params.get("n") ?? "100");
  const density: Density = params.get("density") === "sparse" ? "sparse" : "dense";
  const modeParam = params.get("mode");
  const mode: Mode = modeParam === "resize" || modeParam === "palette" ? modeParam : "drag";
  // `anim=waapi` turns on the default layout animations (release and reflow cost).
  const animated = params.get("anim") === "waapi";
  // `physics=1` adds the velocity skew; `smoothing=<ms>` the follow smoothing. Without
  // either, the preset's motion applies (`preset=expressive` leans with the velocity).
  const smoothingMs = Number(params.get("smoothing") ?? "0");
  const dragPhysics = useMemo(
    () =>
      params.get("physics") === "1" || smoothingMs > 0
        ? { maxSkewDeg: params.get("physics") === "1" ? 4.5 : 0, smoothingMs }
        : undefined,
    [smoothingMs],
  );
  const presetParam = params.get("preset");
  const feedbackPreset =
    presetParam === "subtle" || presetParam === "expressive" ? presetParam : "marked";
  const initial = useMemo(() => makeLayout(count, density), [count, density]);
  const [layout, setLayout] = useState<Layout>(initial);
  const [droppingItem, setDroppingItem] = useState<LayoutItem | null>(null);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const gridRef = useRef<HTMLDivElement>(null);
  const reactCommits = useRef<number[]>([]);
  const releaseCommits = useRef<number[]>([]);
  const inputToPaint = useRef<number[]>([]);
  const rafSamples = useRef<number[]>([]);
  const moveHandler = useRef<number[]>([]);
  const longTasks = useRef<Array<{ start: number; duration: number }>>([]);
  const samplingRef = useRef(false);
  const releaseAtRef = useRef<number | null>(null);
  const sampleStartedAt = useRef(0);
  const lastInputAtRef = useRef(0);
  const dragCallbacks = useRef(0);
  const resizeCallbacks = useRef(0);
  const paletteDrops = useRef(0);

  const onRender: ProfilerOnRenderCallback = (_id, phase, actualDuration) => {
    if (phase === "mount" && mountTiming.render === null) mountTiming.render = actualDuration;
    if (samplingRef.current) reactCommits.current.push(actualDuration);
    else if (releaseAtRef.current !== null) releaseCommits.current.push(actualDuration);
  };

  useEffect(() => {
    window.__gridEngineDragWork = [];
    const compactTimes = sampleWork(() => {
      compact(initial, "vertical", 12);
    }, 5, 30);
    const resolveTimes = sampleWork(() => {
      resolveGridDrag({
        activeCandidateId: null,
        candidate: { kind: "compute" },
        config: DRAG_CONFIG,
        deferSwapReaction: false,
        itemId: "t0",
        originalLayout: initial,
        phase: "frame",
        target: { x: 1, y: density === "sparse" ? 2 : 1 },
      });
    }, 5, 30);

    const longTaskObserver =
      typeof PerformanceObserver === "function"
        ? new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (!samplingRef.current && releaseAtRef.current === null) continue;
              if (entry.startTime < sampleStartedAt.current) continue;
              longTasks.current.push({ duration: entry.duration, start: entry.startTime });
            }
          })
        : null;
    try {
      longTaskObserver?.observe({ type: "longtask", buffered: false } as PerformanceObserverInit);
    } catch {
      longTaskObserver?.disconnect();
    }

    // Row moves: React re-inserts an existing row node when the order changes.
    let gestureRowMoves = 0;
    let releaseRowMoves = 0;
    const container = gridRef.current?.querySelector(".grid-engine");
    const mutationObserver = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!(node instanceof HTMLElement) || node.getAttribute("role") !== "row") continue;
          if (samplingRef.current) gestureRowMoves += 1;
          else if (releaseAtRef.current !== null) releaseRowMoves += 1;
        }
      }
    });
    if (container) mutationObserver.observe(container, { childList: true });

    let rafId = 0;
    let last = performance.now();
    let releaseFrames: number[] = [];
    let firstReleaseFrame: number | null = null;
    const onRaf = (now: number) => {
      if (samplingRef.current) rafSamples.current.push(now - last);
      else if (releaseAtRef.current !== null) {
        firstReleaseFrame ??= now - releaseAtRef.current;
        releaseFrames.push(now - last);
      }
      last = now;
      rafId = requestAnimationFrame(onRaf);
    };
    rafId = requestAnimationFrame(onRaf);

    const buildReport = (): PerfReport => {
      const scheduled = window.__gridEngineDragWork ?? [];
      const overruns: PerfReport["interaction"]["overruns"] = [];
      const pushOver = (kind: PerfReport["interaction"]["overruns"][number]["kind"], values: number[]) => {
        for (const ms of values) {
          if (ms > 16.7) overruns.push({ at: performance.now(), kind, ms });
        }
      };
      pushOver("rAF", rafSamples.current);
      pushOver("reactCommit", reactCommits.current);
      pushOver("inputToPaint", inputToPaint.current);
      pushOver("scheduledResolver", scheduled);
      const gestureLongTasks = longTasks.current.filter(
        (entry) => releaseAtRef.current === null || entry.start < releaseAtRef.current,
      );
      for (const entry of gestureLongTasks) {
        if (entry.duration > 50) {
          overruns.push({ at: entry.start, kind: "longTask", ms: entry.duration });
        }
      }
      return {
        mode,
        fixture: {
          collisionMode: "push",
          cols: 12,
          compactType: density === "sparse" ? null : "vertical",
          count,
          density,
          renderedY: layoutRef.current.map((item) => item.y),
        },
        interaction: {
          longTasks: {
            entries: gestureLongTasks,
            max: gestureLongTasks.length === 0 ? null : Math.max(...gestureLongTasks.map((entry) => entry.duration)),
            n: gestureLongTasks.length,
            over50: gestureLongTasks.filter((entry) => entry.duration > 50).length,
          },
          overruns,
          rAF: toStats(rafSamples.current),
          reactCommit: toStats(reactCommits.current),
          inputToPaint: toStats(inputToPaint.current),
          scheduledResolver: toStats(scheduled),
          pointerMoveHandler: toStats(moveHandler.current),
          dragCallbacks: dragCallbacks.current,
          resizeCallbacks: resizeCallbacks.current,
          paletteDrops: paletteDrops.current,
          domRowMoves: gestureRowMoves,
        },
        mediaListeners: {
          ...mediaListenerCount,
          live: mediaListenerCount.added - mediaListenerCount.removed,
        },
        mount: {
          render: mountTiming.render,
          toLayoutEffects: mountTiming.toLayoutEffects,
          toPassiveEffects: mountTiming.toPassiveEffects,
          toPaint: mountTiming.toPaint,
        },
        resolution: {
          compact: toStats(compactTimes),
          measured: 30,
          percentile: "nearest-rank ceil(p*n)-1",
          resolveGridDrag: toStats(resolveTimes),
          warmups: 5,
        },
        viewport: { height: window.innerHeight, width: window.innerWidth },
      };
    };
    const publish = () => {
      window.__gridEnginePerf = buildReport();
    };

    // Dispatch timing: the capture listener on window runs first; a bubble listener on
    // window added after the tile's and the drop session's own listeners runs last.
    let dispatchStart = 0;
    let pointerUpHandler: number | null = null;
    let endListenerAdded = false;
    const onMoveEnd = () => {
      if (samplingRef.current) moveHandler.current.push(performance.now() - dispatchStart);
    };
    const onUpEnd = () => {
      pointerUpHandler = performance.now() - dispatchStart;
    };

    const onPointerDown = () => {
      samplingRef.current = true;
      releaseAtRef.current = null;
      sampleStartedAt.current = performance.now();
      lastInputAtRef.current = performance.now();
      rafSamples.current = [];
      reactCommits.current = [];
      releaseCommits.current = [];
      inputToPaint.current = [];
      moveHandler.current = [];
      longTasks.current = [];
      dragCallbacks.current = 0;
      resizeCallbacks.current = 0;
      paletteDrops.current = 0;
      gestureRowMoves = 0;
      releaseRowMoves = 0;
      releaseFrames = [];
      firstReleaseFrame = null;
      pointerUpHandler = null;
      window.__gridEngineDragWork = [];
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!samplingRef.current) return;
      dispatchStart = performance.now();
      if (!endListenerAdded) {
        endListenerAdded = true;
        window.addEventListener("pointermove", onMoveEnd);
        window.addEventListener("pointerup", onUpEnd);
      }
      lastInputAtRef.current = performance.now();
      const started = event.timeStamp || performance.now();
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (!samplingRef.current && inputToPaint.current.length === 0) {
            inputToPaint.current.push(performance.now() - started);
            return;
          }
          if (samplingRef.current) inputToPaint.current.push(performance.now() - started);
        });
      });
    };
    const onPointerUp = () => {
      if (!samplingRef.current) return;
      dispatchStart = performance.now();
      samplingRef.current = false;
      const releaseAt = performance.now();
      releaseAtRef.current = releaseAt;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          publish();
        });
      });
      window.setTimeout(() => {
        window.removeEventListener("pointermove", onMoveEnd);
        window.removeEventListener("pointerup", onUpEnd);
        endListenerAdded = false;
        const report = buildReport();
        report.release = {
          commits: toStats(releaseCommits.current),
          domRowMoves: releaseRowMoves,
          firstFrame: firstReleaseFrame,
          longTasks: longTasks.current.filter((entry) => entry.start + entry.duration >= releaseAt),
          maxFrameGap: releaseFrames.length === 0 ? null : Math.max(...releaseFrames),
          pointerUpHandler,
        };
        window.__gridEnginePerf = report;
        releaseAtRef.current = null;
      }, 600);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointermove", onPointerMove, true);
    window.addEventListener("pointerup", onPointerUp, true);
    window.addEventListener("pointercancel", onPointerUp, true);
    // Mount timing settles two frames after the first commit.
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(publish)));

    return () => {
      cancelAnimationFrame(rafId);
      longTaskObserver?.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointermove", onPointerMove, true);
      window.removeEventListener("pointerup", onPointerUp, true);
      window.removeEventListener("pointercancel", onPointerUp, true);
      window.removeEventListener("pointermove", onMoveEnd);
      window.removeEventListener("pointerup", onUpEnd);
    };
  }, [count, density, initial, mode]);

  return (
    // Visual only: grid width, columns, row height and margin stay as the perf probes expect.
    <div className="fixture-page fixture-perf" style={{ padding: 8 }}>
      <h1 data-testid="perf-title">
        perf n={count} {density} {mode}{animated ? " waapi" : ""}
      </h1>
      {mode === "palette" ? (
        <button
          data-testid="perf-palette-source"
          onPointerDown={() => setDroppingItem(PALETTE_ITEM)}
          style={{ marginBottom: 8 }}
          type="button"
        >
          palette 2x2
        </button>
      ) : null}
      <Profiler id="perf-grid" onRender={onRender}>
        <div className="fixture-grid" ref={gridRef} style={{ width: 1440 }}>
          <MountStart />
          <GridEngine
            animateLayoutChanges={animated}
            animationEngine={animated ? "waapi" : "none"}
            collisionMode="push"
            cols={12}
            compactType={density === "sparse" ? null : "vertical"}
            dragPhysics={dragPhysics}
            feedbackPreset={feedbackPreset}
            droppingItem={mode === "palette" ? droppingItem : undefined}
            layout={layout}
            margin={[2, 2]}
            onDrag={() => {
              if (!samplingRef.current) return;
              dragCallbacks.current += 1;
            }}
            onLayoutChange={setLayout}
            onPaletteDrop={
              mode === "palette"
                ? (proposal) => {
                    paletteDrops.current += 1;
                    setDroppingItem(null);
                    if (proposal.status === "applied") setLayout(proposal.layout);
                  }
                : undefined
            }
            onResize={() => {
              if (!samplingRef.current) return;
              resizeCallbacks.current += 1;
            }}
            rowHeight={24}
            width={1440}
          >
            {layout.map((item) => (
              <div key={item.i}>{item.i}</div>
            ))}
          </GridEngine>
          <MountEnd />
        </div>
      </Profiler>
    </div>
  );
}
