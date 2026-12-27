import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  createAnimationRuntime,
  GridEngine,
  ResponsiveGridEngine,
  type GridEngineProps,
  type Layout,
  type LayoutItem,
  type ResponsiveLayouts,
} from "the-grid-engine";
import { collectChangedIds, insertLayoutItem, resolveLayoutOperation, type LayoutPolicy } from "the-grid-engine/core";
import { GSAPAdapter } from "the-grid-engine/gsap";
import { compileTimeline, createTimelinePlayer, type TimelinePlayer } from "the-grid-engine/timeline";
import { boardCode, screensCode, timelineCode } from "./layout-code";
import { SceneGlyph } from "./playground-icons";
import {
  BRICK_COUNTS,
  brickWall,
  carIsOut,
  EDGES,
  ENGINE_DEFAULTS,
  PARKING_BEST,
  pictureSolved,
  SCENES,
  SCREEN_BREAKPOINTS,
  SCREEN_COLS,
  SCREEN_LAYOUTS,
  stayInLane,
  TIMELINE,
  TRAY,
  type BoardSettings,
  type BoardSize,
  type Scene,
  type SceneId,
} from "./playground-presets";
import { PictureDefs, PlayerTile, SceneTile } from "./scene-tiles";
import "./playground.css";

const runtime = createAnimationRuntime();
runtime.register(GSAPAdapter);

const NARROW = "(max-width: 760px)";
/** Past this many tiles the code panel waits for the drop instead of following the drag. */
const LIVE_CODE_LIMIT = 40;

// --- State ------------------------------------------------------------------

type Board = { size: BoardSize; settings: BoardSettings; past: Layout[]; layout: Layout; future: Layout[] };

type BoardAction =
  | { type: "commit"; layout: Layout }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "settings"; change: Partial<BoardSettings> }
  | { type: "load"; board: Board };

const sizeFor = (scene: Scene, narrow: boolean) => (narrow && scene.phone ? scene.phone : scene.wide);

function createBoard(scene: Scene, narrow: boolean, size = sizeFor(scene, narrow)): Board {
  const settings = { ...ENGINE_DEFAULTS, ...scene.settings, cols: size.cols };
  if (settings.maxRows !== null) settings.maxRows = size.rows;
  return { size, settings, past: [], layout: size.layout, future: [] };
}

const policyOf = (settings: BoardSettings): LayoutPolicy => ({
  cols: settings.cols,
  maxRows: settings.maxRows ?? undefined,
  collisionMode: settings.collisionMode,
  compactType: settings.compactType,
  resizeNeighbors: settings.resizeNeighbors,
});

function boardReducer(board: Board, action: BoardAction): Board {
  switch (action.type) {
    case "commit":
      return { ...board, past: [...board.past, board.layout], layout: action.layout, future: [] };
    case "undo": {
      const layout = board.past.at(-1);
      if (!layout) return board;
      return { ...board, past: board.past.slice(0, -1), layout, future: [board.layout, ...board.future] };
    }
    case "redo": {
      const [layout, ...future] = board.future;
      if (!layout) return board;
      return { ...board, past: [...board.past, board.layout], layout, future };
    }
    case "settings": {
      const settings = { ...board.settings, ...action.change };
      // New rules can make the current layout invalid; the engine says what it becomes.
      const { layout } = resolveLayoutOperation(policyOf(settings), board.layout, {
        kind: "external",
        layout: board.layout,
      });
      const moved = collectChangedIds(board.layout, layout).length > 0;
      return moved
        ? { ...board, settings, past: [...board.past, board.layout], layout, future: [] }
        : { ...board, settings };
    }
    case "load":
      return action.board;
  }
}

function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}

function useBox<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const read = () => setBox({ width: element.clientWidth, height: element.clientHeight });
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, ...box };
}

/** Biggest square cell that fits `cols` × `rows` in the box. */
function fitCell(box: { width: number; height: number }, cols: number, rows: number, gap: number): number {
  const across = (box.width - gap * (cols + 1)) / cols;
  const down = (box.height - gap * (rows + 1)) / rows;
  return Math.max(4, Math.floor(Math.min(across, down)));
}

const span = (count: number, cell: number, gap: number) => count * cell + (count + 1) * gap;

// --- Grid scenes ------------------------------------------------------------

type Gesture = { id: string; layout: Layout; moved: string[] };

type StageProps = {
  board: Board;
  scene: Scene;
  gesture: Gesture | null;
  onGesture: (gesture: Gesture | null) => void;
  onCommit: (layout: Layout) => void;
  dropping: { item: LayoutItem; pointerId: number } | null;
  onDropEnd: () => void;
};

const engineProps = (settings: BoardSettings, touch: boolean) =>
  ({
    margin: [settings.gap, settings.gap],
    collisionMode: settings.collisionMode,
    dragHandleConfig: touch ? { enabled: true, size: 28 } : undefined,
    resizeNeighbors: settings.resizeNeighbors,
    compactType: settings.compactType,
    maxRows: settings.maxRows ?? undefined,
    overlapLayering: settings.collisionMode === "overlap" ? "bring-to-front" : undefined,
    isResizable: settings.handles !== "none",
    feedbackPreset: settings.feedbackPreset,
    animationRuntime: runtime,
    animationEngine: settings.animationEngine,
    animationStiffness: settings.stiffness,
    animationDamping: settings.damping,
    dragPhysics: settings.smoothingMs > 0 ? { smoothingMs: settings.smoothingMs } : undefined,
    durationScale: settings.slowMotion ? 4 : 1,
    alwaysShowGrid: settings.alwaysShowGrid,
    reducedMotion: settings.reducedMotion,
  }) satisfies Partial<GridEngineProps>;

function GridStage({ board, dropping, gesture, onCommit, onDropEnd, onGesture, scene }: StageProps) {
  const { layout, settings, size } = board;
  const { gap, cols } = settings;
  const { ref, ...box } = useBox<HTMLDivElement>();
  // The car park draws its walls and the way out around the board.
  const walls = scene.id === "blocking" ? { width: box.width - 72, height: box.height - 18 } : box;
  const cell = fitCell(walls, cols, size.rows, gap);
  const width = span(cols, cell, gap);
  const tiles = useMemo(
    () => (settings.handles === "edges" ? layout.map((item) => ({ ...item, resizeHandles: EDGES })) : layout),
    [layout, settings.handles],
  );
  const startRef = useRef<Layout>(layout);
  const lastCellRef = useRef("");
  const moved = useMemo(() => new Set(gesture?.moved), [gesture]);
  const lowest = (gesture?.layout ?? layout).reduce((row, item) => Math.max(row, item.y + item.h), 0);
  const height = span(settings.maxRows ?? Math.max(size.rows, lowest), cell, gap);

  const touch = useMedia("(pointer: coarse)");
  const props = useMemo(() => engineProps(settings, touch), [settings, touch]);
  const lanes = useMemo(
    () => (scene.id === "blocking" ? { custom: stayInLane(layout) } : undefined),
    [layout, scene.id],
  );

  const start = useCallback<NonNullable<GridEngineProps["onDragStart"]>>(
    (_, item) => {
      startRef.current = layout;
      lastCellRef.current = "";
      onGesture({ id: item.i, layout, moved: [] });
    },
    [layout, onGesture],
  );
  const preview = useCallback<NonNullable<GridEngineProps["onDrag"]>>(
    (next, item) => {
      const now = next.find((entry) => entry.i === item.i);
      if (!now) return;
      // The pointer moves many times inside one cell; only a new cell is news.
      const key = `${now.x},${now.y},${now.w},${now.h}`;
      if (key === lastCellRef.current) return;
      lastCellRef.current = key;
      const others = collectChangedIds(startRef.current, next).filter((id) => id !== item.i);
      onGesture({ id: item.i, layout: next, moved: others });
    },
    [onGesture],
  );
  const stop = useCallback(() => onGesture(null), [onGesture]);

  const controls = scene.id === "yours";
  return (
    <div className="stage-fit" ref={ref}>
      {box.width > 0 ? (
        <div
          className={`board board-${scene.id}`}
          style={
            {
              width,
              height,
              "--board-height": `${height}px`,
              "--cell": `${cell}px`,
              "--gap": `${gap}px`,
            } as CSSProperties
          }
        >
          {scene.id === "blocking" ? <div aria-hidden="true" className="exit" /> : null}
          <GridEngine
            {...props}
            autoSizeBottomBufferRows={0}
            cols={cols}
            controlsConfig={controls ? CONTROLS : undefined}
            droppingItem={dropping?.item ?? null}
            droppingPointerId={dropping?.pointerId ?? null}
            layout={tiles}
            layoutConstraints={lanes}
            onDrag={preview}
            onDragStart={start}
            onDragStop={stop}
            onItemDelete={controls ? (id) => onCommit(layout.filter((item) => item.i !== id)) : undefined}
            onItemLockToggle={
              controls
                ? (id, locked) => onCommit(layout.map((item) => (item.i === id ? { ...item, static: locked } : item)))
                : undefined
            }
            onLayoutChange={onCommit}
            onPaletteDrop={
              controls
                ? (proposal) => {
                    onDropEnd();
                    if (proposal.status === "applied") onCommit(proposal.layout);
                  }
                : undefined
            }
            onResize={preview}
            onResizeStart={start}
            onResizeStop={stop}
            squareCells
            width={width}
          >
            {layout.map((item) => (
              <div className="tile" data-moved={moved.has(item.i) || undefined} key={item.i}>
                <SceneTile item={item} scene={scene.id} />
              </div>
            ))}
          </GridEngine>
        </div>
      ) : null}
    </div>
  );
}

const CONTROLS: GridEngineProps["controlsConfig"] = { lock: { enabled: true }, delete: { enabled: true } };

// --- Screens ----------------------------------------------------------------

const SCREEN_SIZES = [
  { name: "phone", label: "Phone", width: 380 },
  { name: "tablet", label: "Tablet", width: 640 },
  { name: "desktop", label: "Desktop", width: 1000 },
] as const;
const SCREEN_ROW = 74;

type ScreensStageProps = {
  layouts: ResponsiveLayouts;
  onLayouts: (layouts: ResponsiveLayouts) => void;
  settings: BoardSettings;
};

function ScreensStage({ layouts, onLayouts, settings }: ScreensStageProps) {
  const { ref, width: room } = useBox<HTMLDivElement>();
  const [wanted, setWanted] = useState<number>(1000);
  const [breakpoint, setBreakpoint] = useState("desktop");
  const most = Math.max(300, room - 28);
  const width = Math.min(wanted, most);
  const touch = useMedia("(pointer: coarse)");
  const props = useMemo(() => engineProps(settings, touch), [settings, touch]);
  const dragRef = useRef<{ x: number; width: number } | null>(null);

  return (
    <div className="screens" ref={ref}>
      <div className="screens-sizes" role="group" aria-label="Window size">
        {SCREEN_SIZES.map((size) => (
          <button
            aria-pressed={breakpoint === size.name}
            disabled={size.width > most && SCREEN_BREAKPOINTS[size.name] > most}
            key={size.name}
            onClick={() => setWanted(size.width)}
            type="button"
          >
            {size.label}
          </button>
        ))}
        <output>
          {Math.round(width)} px · {SCREEN_COLS[breakpoint as keyof typeof SCREEN_COLS]} columns
        </output>
      </div>
      {room > 0 ? (
        <div className="window" style={{ width }}>
          <div className="window-page">
            <ResponsiveGridEngine
              {...props}
              autoSizeBottomBufferRows={0}
              breakpoints={SCREEN_BREAKPOINTS}
              cols={SCREEN_COLS}
              initialWidth={width}
              layouts={layouts}
              onBreakpointChange={setBreakpoint}
              onLayoutChange={(_, next) => onLayouts(next)}
              rowHeight={SCREEN_ROW}
            >
              {SCREEN_LAYOUTS.desktop!.map((item) => (
                <div className="tile" key={item.i}>
                  <PlayerTile id={item.i} />
                </div>
              ))}
            </ResponsiveGridEngine>
          </div>
          <div
            aria-label="Window width"
            aria-orientation="vertical"
            aria-valuemax={Math.round(most)}
            aria-valuemin={300}
            aria-valuenow={Math.round(width)}
            className="window-edge"
            onKeyDown={(event) => {
              const step = event.key === "ArrowRight" ? 20 : event.key === "ArrowLeft" ? -20 : 0;
              if (!step) return;
              event.preventDefault();
              setWanted(Math.min(most, Math.max(300, width + step)));
            }}
            onPointerCancel={() => (dragRef.current = null)}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              dragRef.current = { x: event.clientX, width };
            }}
            onPointerMove={(event) => {
              const drag = dragRef.current;
              // The window is centred, so each side takes half of the change.
              if (drag) setWanted(Math.min(most, Math.max(300, drag.width + (event.clientX - drag.x) * 2)));
            }}
            onPointerUp={() => (dragRef.current = null)}
            role="separator"
            tabIndex={0}
          />
        </div>
      ) : null}
    </div>
  );
}

// --- Timeline ---------------------------------------------------------------

function TimelineStage({ onStep, step }: { onStep: (step: number) => void; step: number }) {
  const { ref, ...box } = useBox<HTMLDivElement>();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<TimelinePlayer | null>(null);
  const barRef = useRef<HTMLInputElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const { cols, margin = [8, 8] } = TIMELINE.geometry;
  const cell = fitCell(box, cols, 7, margin[0]);
  const ready = box.width > 0;

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !ready) return;
    const doc = { ...TIMELINE, geometry: { ...TIMELINE.geometry, rowHeight: cell } };
    const player = createTimelinePlayer(doc, stage, { renderTile: () => undefined });
    playerRef.current = player;
    setPlaying(player.playing);
    onStep(player.step);
    const off = player.on("step", onStep);
    let frame = requestAnimationFrame(function follow() {
      if (barRef.current) barRef.current.value = String(player.currentTime);
      frame = requestAnimationFrame(follow);
    });
    return () => {
      cancelAnimationFrame(frame);
      off();
      player.destroy();
      playerRef.current = null;
    };
  }, [cell, onStep, ready]);

  const toggle = () => {
    const player = playerRef.current;
    if (!player) return;
    if (player.playing) player.pause();
    else player.play();
    setPlaying(player.playing);
  };
  const pauseAt = (move: (player: TimelinePlayer) => void) => {
    const player = playerRef.current;
    if (!player) return;
    player.pause();
    move(player);
    setPlaying(false);
  };

  return (
    <div className="timeline">
      <div className="stage-fit" ref={ref}>
        {ready ? (
          <div className="board board-timeline" style={{ width: span(cols, cell, margin[0]) }}>
            <div ref={stageRef} />
          </div>
        ) : null}
      </div>
      <div className="transport">
        <button className="solid" onClick={toggle} type="button">
          {playing ? "Pause" : "Play"}
        </button>
        <input
          aria-label="Time"
          defaultValue={0}
          max={TIMELINE_LENGTH}
          min={0}
          onChange={(event) => pauseAt((player) => player.seek(Number(event.target.value)))}
          ref={barRef}
          step={10}
          type="range"
        />
        <div aria-label="Steps" className="transport-steps" role="group">
          {TIMELINE.steps.map((entry, index) => (
            <button
              aria-pressed={index === step}
              key={entry.id}
              onClick={() => pauseAt((player) => player.seekStep(index))}
              type="button"
            >
              {entry.id}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

const TIMELINE_LENGTH = compileTimeline(TIMELINE).duration;

// --- Rules ------------------------------------------------------------------

function Choice<T extends string>({
  label,
  onChange,
  options,
  value,
}: {
  label: string;
  onChange: (value: T) => void;
  options: ReadonlyArray<readonly [value: T, label: string]>;
  value: T;
}) {
  const name = useId();
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      <div>
        {options.map(([option, text]) => (
          <label key={option}>
            <input checked={option === value} name={name} onChange={() => onChange(option)} type="radio" value={option} />
            <span>{text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Range({
  label,
  max,
  min,
  onChange,
  step = 1,
  unit = "",
  value,
}: {
  label: string;
  max: number;
  min: number;
  onChange: (value: number) => void;
  step?: number;
  unit?: string;
  value: number;
}) {
  const id = useId();
  return (
    <div className="range">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        max={max}
        min={min}
        onChange={(event) => onChange(Number(event.target.value))}
        step={step}
        type="range"
        value={value}
      />
      <output htmlFor={id}>
        {value}
        {unit}
      </output>
    </div>
  );
}

function Switch({ checked, label, onChange }: { checked: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <label className="switch">
      <input checked={checked} onChange={(event) => onChange(event.target.checked)} type="checkbox" />
      <span>{label}</span>
    </label>
  );
}

function Rules({
  onChange,
  scene,
  settings,
}: {
  onChange: (change: Partial<BoardSettings>) => void;
  scene: Scene;
  settings: BoardSettings;
}) {
  // The picture and the car park only make sense on their own grid.
  const fixedGrid = scene.id === "swap" || scene.id === "blocking" || scene.id === "screens";
  return (
    <section aria-label="Rules" className="rules">
      <Choice
        label="When two tiles meet"
        onChange={(collisionMode) => onChange({ collisionMode })}
        options={[
          ["push", "Push"],
          ["swap", "Swap"],
          ["fluid", "Fluid"],
          ["blocking", "Block"],
          ["overlap", "Overlap"],
          ["none", "Ignore"],
        ]}
        value={settings.collisionMode}
      />
      <div className="rules-pair">
        <Choice
          label="When one grows"
          onChange={(resizeNeighbors) => onChange({ resizeNeighbors })}
          options={[
            ["push", "Push away"],
            ["shrink", "Give way"],
          ]}
          value={settings.resizeNeighbors}
        />
        <Choice
          label="Gravity"
          onChange={(value) => onChange({ compactType: value === "off" ? null : value })}
          options={[
            ["off", "None"],
            ["vertical", "Up"],
            ["horizontal", "Left"],
          ]}
          value={settings.compactType ?? "off"}
        />
      </div>
      <Choice
        label="How it feels"
        onChange={(feedbackPreset) => onChange({ feedbackPreset })}
        options={[
          ["subtle", "Subtle"],
          ["marked", "Marked"],
          ["expressive", "Expressive"],
        ]}
        value={settings.feedbackPreset}
      />
      {fixedGrid ? null : (
        <Range label="Columns" max={scene.id === "fluid" ? 48 : 24} min={4} onChange={(cols) => onChange({ cols })} value={settings.cols} />
      )}
      <Range label="Gap" max={24} min={0} onChange={(gap) => onChange({ gap })} unit=" px" value={settings.gap} />
      <details>
        <summary>Motion and more</summary>
        <Choice
          label="Animated by"
          onChange={(animationEngine) => onChange({ animationEngine })}
          options={[
            ["waapi", "WAAPI"],
            ["css", "CSS"],
            ["gsap", "GSAP"],
            ["none", "Nothing"],
          ]}
          value={settings.animationEngine}
        />
        <Range label="Stiffness" max={1200} min={60} onChange={(stiffness) => onChange({ stiffness })} step={20} value={settings.stiffness} />
        <Range label="Damping" max={80} min={8} onChange={(damping) => onChange({ damping })} value={settings.damping} />
        <Range label="Drag lag" max={120} min={0} onChange={(smoothingMs) => onChange({ smoothingMs })} step={10} unit=" ms" value={settings.smoothingMs} />
        <Choice
          label="Reduced motion"
          onChange={(reducedMotion) => onChange({ reducedMotion })}
          options={[
            ["system", "As the system"],
            ["always", "Always"],
            ["never", "Never"],
          ]}
          value={settings.reducedMotion}
        />
        <Choice
          label="Resize from"
          onChange={(handles) => onChange({ handles })}
          options={[
            ["corner", "The corner"],
            ["edges", "Any edge"],
            ["none", "Nowhere"],
          ]}
          value={settings.handles}
        />
        <div className="switches">
          <Switch checked={settings.alwaysShowGrid} label="Always show the cells" onChange={(alwaysShowGrid) => onChange({ alwaysShowGrid })} />
          <Switch checked={settings.slowMotion} label="Four times slower" onChange={(slowMotion) => onChange({ slowMotion })} />
        </div>
      </details>
    </section>
  );
}

// --- Code -------------------------------------------------------------------

const TOKENS = /(\/\/.*$)|("(?:[^"\\]|\\.)*")|\b(import|from|const|export|function|return|type|while|if|break|let)\b|(-?\b\d+(?:\.\d+)?\b)/g;

function paint(line: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const match of line.matchAll(TOKENS)) {
    if (match.index > at) parts.push(line.slice(at, match.index));
    const kind = match[1] ? "note" : match[2] ? "text" : match[3] ? "word" : "number";
    parts.push(
      <span className={`code-${kind}`} key={match.index}>
        {match[0]}
      </span>,
    );
    at = match.index + match[0].length;
  }
  parts.push(line.slice(at));
  return parts;
}

/** One line. When its text changes it lights up, so the eye finds what the last move wrote. */
const CodeLine = memo(function CodeLine({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const before = useRef(text);
  useEffect(() => {
    if (before.current === text) return;
    before.current = text;
    ref.current?.animate([{ backgroundColor: "rgb(255 157 28 / 0.34)" }, { backgroundColor: "rgb(255 157 28 / 0)" }], {
      duration: 900,
      easing: "ease-out",
    });
  }, [text]);
  return (
    <span className="code-line" ref={ref}>
      {paint(text)}
      {"\n"}
    </span>
  );
});

function CodePanel({ active, code, sceneId }: { active: string | null; code: string; sceneId: SceneId }) {
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const scrollRef = useRef<HTMLPreElement | null>(null);
  const lines = code.replace(/\n$/, "").split("\n");

  // Keep the line of the tile being moved in view, inside this panel only.
  useEffect(() => {
    const panel = scrollRef.current;
    if (!active || !panel) return;
    const index = lines.findIndex((line) => line.includes(`{ i: "${active}",`));
    const line = panel.querySelectorAll<HTMLElement>(".code-line")[index];
    if (!line) return;
    const top = line.offsetTop - panel.clientHeight / 2;
    if (line.offsetTop < panel.scrollTop + 24 || line.offsetTop > panel.scrollTop + panel.clientHeight - 48) {
      panel.scrollTop = top;
    }
    // Only when a gesture starts; following every line change would fight the reader.
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied("idle"), 1800);
  };

  return (
    <section aria-label="Code" className="code">
      <header>
        <h2>The code for this board</h2>
        <button className="solid" onClick={copy} type="button">
          {copied === "copied" ? "Copied" : copied === "failed" ? "Couldn't copy" : "Copy"}
        </button>
      </header>
      {/* Focusable so the keyboard can scroll it. */}
      <pre ref={scrollRef} tabIndex={0}>
        <code>
          {lines.map((line, index) => (
            <CodeLine key={`${sceneId}:${index}`} text={line} />
          ))}
        </code>
      </pre>
    </section>
  );
}

// --- Page -------------------------------------------------------------------

function CopyInstall() {
  const [copied, setCopied] = useState(false);
  const command = "pnpm add the-grid-engine";
  return (
    <button
      className="install"
      onClick={() => {
        navigator.clipboard.writeText(command).then(
          () => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
          },
          () => undefined,
        );
      }}
      type="button"
    >
      <code>{command}</code>
      <span aria-live="polite">{copied ? "copied" : "copy"}</span>
    </button>
  );
}

const Wordmark = () => (
  <h1 aria-label="the-grid-engine" className="wordmark">
    <span aria-hidden="true">the</span>
    {[..."grid"].map((letter, index) => (
      <span aria-hidden="true" key={index}>
        {letter}
      </span>
    ))}
    <span aria-hidden="true">engine</span>
  </h1>
);

/** Frames drawn per second while a tile is held. */
function useDragFps(active: boolean): number | null {
  const [fps, setFps] = useState<number | null>(null);
  useEffect(() => {
    if (!active) return;
    let frames = 0;
    let since = performance.now();
    let frame = requestAnimationFrame(function count(now) {
      frames += 1;
      if (now - since >= 500) {
        setFps(Math.round((frames * 1000) / (now - since)));
        frames = 0;
        since = now;
      }
      frame = requestAnimationFrame(count);
    });
    return () => cancelAnimationFrame(frame);
  }, [active]);
  return fps;
}

const sceneFromUrl = (): SceneId => {
  const wanted = new URLSearchParams(window.location.search).get("scene");
  return SCENES.find((scene) => scene.id === wanted)?.id ?? "push";
};

const nextName = (layout: Layout) => {
  const used = new Set(layout.map((item) => item.i));
  for (let n = 0; ; n += 1) {
    const name = String.fromCharCode(97 + (n % 26)) + (n >= 26 ? Math.floor(n / 26) : "");
    if (!used.has(name)) return name;
  }
};

const listed = (ids: string[]) => (ids.length > 3 ? `${ids.slice(0, 3).join(", ")} and ${ids.length - 3} more` : ids.join(", "));

function describeGesture({ id, layout, moved }: Gesture): string {
  const item = layout.find((entry) => entry.i === id);
  if (!item) return "";
  const where = `${id}  x ${item.x}  y ${item.y}  ${item.w}×${item.h}`;
  return moved.length > 0 ? `${where}  →  moved ${listed(moved)}` : where;
}

export function EnginePlayground() {
  const narrow = useMedia(NARROW);
  const touch = useMedia("(pointer: coarse)");
  const [sceneId, setSceneId] = useState(sceneFromUrl);
  const scene = SCENES.find((entry) => entry.id === sceneId)!;
  const [board, dispatch] = useReducer(boardReducer, null, () => createBoard(scene, narrow));
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [screens, setScreens] = useState(SCREEN_LAYOUTS);
  const [step, setStep] = useState(0);
  const [bricks, setBricks] = useState<number>(narrow ? 40 : 120);
  const [dropping, setDropping] = useState<StageProps["dropping"]>(null);
  const fps = useDragFps(sceneId === "fluid" && gesture !== null);

  const load = useCallback(
    (id: SceneId) => {
      const next = SCENES.find((entry) => entry.id === id)!;
      dispatch({ type: "load", board: createBoard(next, narrow) });
      setGesture(null);
      setScreens(SCREEN_LAYOUTS);
      setBricks(narrow ? 40 : 120);
      setSceneId(id);
      const url = new URL(window.location.href);
      url.searchParams.set("scene", id);
      window.history.replaceState(null, "", url);
    },
    [narrow],
  );

  // A phone gets its own layouts, so crossing the width starts the scene again.
  const narrowRef = useRef(narrow);
  useEffect(() => {
    if (narrowRef.current === narrow) return;
    narrowRef.current = narrow;
    load(sceneId);
  }, [load, narrow, sceneId]);

  const { layout, past, settings } = board;
  const commit = useCallback((next: Layout) => dispatch({ type: "commit", layout: next }), []);
  const change = useCallback((next: Partial<BoardSettings>) => dispatch({ type: "settings", change: next }), []);

  const useBricks = (count: number) => {
    setBricks(count);
    dispatch({ type: "load", board: createBoard(scene, narrow, brickWall(count, narrow)) });
  };

  const addPiece = (w: number, h: number) => {
    const result = insertLayoutItem(policyOf(settings), layout, { i: nextName(layout), w: Math.min(w, settings.cols), h });
    if (result.status === "applied") commit(result.layout);
  };

  const shown = gesture && layout.length <= LIVE_CODE_LIMIT ? gesture.layout : layout;
  const code = useMemo(() => {
    if (sceneId === "timeline") return timelineCode(TIMELINE);
    if (sceneId === "screens") return screensCode(screens, SCREEN_BREAKPOINTS, SCREEN_COLS, SCREEN_ROW, settings, touch);
    return boardCode(shown, settings, { lanes: sceneId === "blocking", controls: sceneId === "yours", touch });
  }, [sceneId, screens, settings, shown, touch]);

  // The strip of examples scrolls sideways on a phone; keep the current one in it.
  const railRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const rail = railRef.current;
    const current = rail?.querySelector<HTMLElement>("[aria-current]");
    if (rail && current) rail.scrollLeft = current.offsetLeft - (rail.clientWidth - current.offsetWidth) / 2;
  }, [sceneId]);

  const isGrid = sceneId !== "screens" && sceneId !== "timeline";
  const done =
    sceneId === "swap" && past.length > 0 && pictureSolved(layout)
      ? `There it is. ${past.length} ${past.length === 1 ? "swap" : "swaps"}.`
      : sceneId === "blocking" && carIsOut(layout)
        ? `Out in ${past.length} moves. The best is ${PARKING_BEST}.`
        : null;

  const caption = gesture
    ? describeGesture(gesture)
    : sceneId === "fluid"
      ? `${layout.length} bricks${fps ? `  ·  ${fps} frames per second on the last drag` : ""}`
      : isGrid
        ? touch
          ? `Drag the handle to move a tile. Swipe the tile to scroll${settings.handles === "none" ? "" : ". The mark in its corner resizes it"}`
          : "Tab picks a tile, Enter grabs it, arrows move it, R resizes, Esc cancels"
        : sceneId === "screens"
          ? "Tiles move here too, and each size remembers its own layout"
          : "Each step stores a full layout; the engine works out the motion between them";

  return (
    <div className="playground dark">
      <PictureDefs />
      <header className="top">
        <Wordmark />
        <p>A grid you can drag, for React</p>
        <CopyInstall />
        <a href="https://github.com/gvastethecreator/the-grid-engine#readme">Read the docs</a>
      </header>

      <nav aria-label="Examples" className="rail" ref={railRef}>
        {SCENES.map((entry) => (
          <button
            aria-current={entry.id === sceneId ? "true" : undefined}
            key={entry.id}
            onClick={() => load(entry.id)}
            type="button"
          >
            <SceneGlyph id={entry.id} />
            <span>{entry.name}</span>
          </button>
        ))}
      </nav>

      <main className="work">
        <div className="intro">
          <h2>{scene.name}</h2>
          <p>
            <b>{scene.rule}</b> {scene.todo}
          </p>
          {isGrid ? (
            <div className="history">
              <button disabled={past.length === 0} onClick={() => dispatch({ type: "undo" })} type="button">
                Undo
              </button>
              <button disabled={board.future.length === 0} onClick={() => dispatch({ type: "redo" })} type="button">
                Redo
              </button>
              <button onClick={() => load(sceneId)} type="button">
                Start over
              </button>
            </div>
          ) : null}
        </div>

        <div className="stage" data-done={done ? "" : undefined}>
          {sceneId === "timeline" ? (
            <TimelineStage onStep={setStep} step={step} />
          ) : sceneId === "screens" ? (
            <ScreensStage layouts={screens} onLayouts={setScreens} settings={settings} />
          ) : (
            <GridStage
              board={board}
              dropping={dropping}
              gesture={gesture}
              key={sceneId}
              onCommit={commit}
              onDropEnd={() => setDropping(null)}
              onGesture={setGesture}
              scene={scene}
            />
          )}
          {sceneId === "fluid" ? (
            <div aria-label="How many bricks" className="tray" role="group">
              {BRICK_COUNTS.map((count) => (
                <button aria-pressed={count === bricks} key={count} onClick={() => useBricks(count)} type="button">
                  {count} bricks
                </button>
              ))}
            </div>
          ) : null}
          {sceneId === "yours" ? (
            <Tray
              onAdd={addPiece}
              onPick={(piece, pointerId) =>
                setDropping({ item: { i: nextName(layout), x: 0, y: 0, ...piece }, pointerId })
              }
              onRelease={() => setDropping(null)}
            />
          ) : null}
        </div>
        <p className="caption" data-done={done ? "" : undefined} role={done ? "status" : undefined}>
          {done ?? caption}
        </p>
      </main>

      <aside aria-label="Rules and code" className="side">
        {sceneId === "timeline" ? null : <Rules onChange={change} scene={scene} settings={settings} />}
        <CodePanel active={gesture?.id ?? null} code={code} sceneId={sceneId} />
      </aside>
    </div>
  );
}

/** Pieces to add: drag one to the board, or press it to drop it in the first free spot. */
function Tray({
  onAdd,
  onPick,
  onRelease,
}: {
  onAdd: (w: number, h: number) => void;
  onPick: (piece: { w: number; h: number }, pointerId: number) => void;
  onRelease: () => void;
}) {
  const pressRef = useRef<{ x: number; y: number } | null>(null);
  return (
    <div aria-label="Add a piece" className="tray tray-pieces" role="group">
      {TRAY.map((piece) => (
        <button
          aria-label={`Add a ${piece.w} by ${piece.h} tile`}
          key={`${piece.w}x${piece.h}`}
          onClick={(event) => {
            // Keyboard and screen readers click without a pointer; a real press is handled on release.
            if (event.detail === 0) onAdd(piece.w, piece.h);
          }}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            const from = { x: event.clientX, y: event.clientY };
            pressRef.current = from;
            onPick(piece, event.pointerId);
            const { pointerId } = event;
            const end = (up: PointerEvent) => {
              if (up.pointerId !== pointerId) return;
              window.removeEventListener("pointerup", end);
              window.removeEventListener("pointercancel", end);
              const still = Math.hypot(up.clientX - from.x, up.clientY - from.y) < 6;
              // After the engine has read the same release.
              setTimeout(() => {
                onRelease();
                if (still && up.type === "pointerup") onAdd(piece.w, piece.h);
              });
            };
            window.addEventListener("pointerup", end);
            window.addEventListener("pointercancel", end);
          }}
          type="button"
        >
          <i style={{ width: piece.w * 13 + (piece.w - 1) * 2, height: piece.h * 13 + (piece.h - 1) * 2 }} />
        </button>
      ))}
    </div>
  );
}
