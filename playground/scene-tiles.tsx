import { memo, type CSSProperties, type ReactNode } from "react";
import type { LayoutItem } from "the-grid-engine";
import { PICTURE, pieceHome, type SceneId } from "./playground-presets";

/**
 * What each tile looks like. All of it is CSS and inline SVG. The engine only sees boxes,
 * so every drawing stretches or repeats to fill the box it is given.
 */

const times = (count: number) => Array.from({ length: count }, (_, index) => index);

// --- Push: a rack of sound modules ------------------------------------------

const Module = ({ children, className = "", name }: { children: ReactNode; className?: string; name: string }) => (
  <div className={`t t-module ${className}`}>
    <span className="t-module-name">{name}</span>
    <div className="t-module-body">{children}</div>
  </div>
);

const KNOB_ANGLES = [-40, 65, 10, -110, 120, -75, 30, 95, -20, 140, -130, 50];

const Knobs = ({ count }: { count: number }) => (
  <div className="t-knobs">
    {times(count).map((index) => (
      <i key={index} style={{ rotate: `${KNOB_ANGLES[index % KNOB_ANGLES.length]}deg` }} />
    ))}
  </div>
);

const FADER_LEVELS = [30, 62, 18, 75, 44, 56, 25, 68];

function RackTile({ item }: { item: LayoutItem }) {
  switch (item.i) {
    case "osc":
      return (
        <Module className="t-hero" name="Oscillator">
          <svg aria-hidden="true" className="t-wave" preserveAspectRatio="none" viewBox="0 0 400 100">
            <path d="M0 50 C25 -10 25 -10 50 50 S75 110 100 50 S125 -10 150 50 S175 110 200 50 S225 -10 250 50 S275 110 300 50 S325 -10 350 50 S375 110 400 50 S425 -10 450 50 S475 110 500 50" />
          </svg>
        </Module>
      );
    case "knobs":
      return (
        <Module name="Filter">
          <Knobs count={Math.max(1, item.w * item.h)} />
        </Module>
      );
    case "tape":
      return (
        <Module name="Tape">
          <div className="t-tape">
            <i />
            <b />
            <i />
          </div>
        </Module>
      );
    case "speaker":
      return (
        <Module name="Speaker">
          <div className="t-grille" />
        </Module>
      );
    case "faders":
      return (
        <Module name="Mixer">
          <div className="t-faders">
            {times(Math.max(2, item.w * 2)).map((index) => (
              <i key={index} style={{ "--level": `${FADER_LEVELS[index % FADER_LEVELS.length]}%` } as CSSProperties} />
            ))}
          </div>
        </Module>
      );
    case "steps":
      return (
        <Module name="Sequence">
          <div className="t-steps">
            {times(16).map((index) => (
              <i data-on={[0, 3, 6, 10, 12].includes(index) || undefined} key={index} style={{ "--n": index } as CSSProperties} />
            ))}
          </div>
        </Module>
      );
    case "jacks":
      return (
        <Module name="Patch">
          <div className="t-jacks" />
        </Module>
      );
    case "meter":
      return (
        <Module name="Level">
          <div className="t-meter">
            <i />
            <i />
          </div>
        </Module>
      );
    case "keys":
      return (
        <Module name="Keys">
          <div className="t-keys">
            {times(Math.max(4, item.w * 2)).map((index) => (
              <i data-sharp={[0, 1, 3, 4, 5].includes(index % 7) || undefined} key={index} />
            ))}
          </div>
        </Module>
      );
    default:
      return (
        <Module name="Pads">
          <div className="t-pads" style={{ gridTemplateColumns: `repeat(${item.w * 2}, 1fr)` }}>
            {times(item.w * item.h * 4).map((index) => (
              <i key={index} />
            ))}
          </div>
        </Module>
      );
  }
}

// --- Swap: a picture in pieces ----------------------------------------------

/** The whole picture, drawn once; each piece shows its own part of it. */
export const PictureDefs = () => (
  <svg aria-hidden="true" height="0" style={{ position: "absolute" }} width="0">
    <symbol id="night" viewBox="0 0 400 300">
      <rect fill="#262626" height="300" width="400" />
      {times(38).map((n) => (
        <circle cx={(n * 97) % 400} cy={(n * 53) % 170} fill="#9a9a9a" key={n} r={n % 5 === 0 ? 1.5 : 0.8} />
      ))}
      <circle cx="252" cy="118" fill="#ff9d1c" r="86" />
      <g fill="#ef8a0c">
        <circle cx="222" cy="84" r="15" />
        <circle cx="296" cy="96" r="22" />
        <circle cx="206" cy="132" r="8" />
        <circle cx="262" cy="60" r="7" />
      </g>
      {/* far roofs */}
      <path d="M0 196 h46 v-34 h38 v20 h30 v-56 h44 v72 h40 v-22 h60 v30 h34 v-62 h50 v40 h58 v116 H0z" fill="#3b3b3b" />
      <g fill="#8d8d8d">
        {[
          [54, 172],
          [66, 172],
          [122, 138],
          [138, 138],
          [122, 156],
          [300, 146],
          [316, 146],
          [316, 164],
          [360, 184],
        ].map(([x, y]) => (
          <rect height="9" key={`${x}-${y}`} width="8" x={x} y={y} />
        ))}
      </g>
      {/* near roof */}
      <path d="M0 262 L96 214 L332 214 L400 246 V300 H0z" fill="#141414" />
      <path d="M96 214 H332" stroke="#5e5e5e" strokeWidth="3" />
      <g stroke="#2b2b2b" strokeWidth="2">
        <path d="M74 226 H352 M50 238 H378 M26 250 H400 M2 262 H400 M0 276 H400 M0 290 H400" />
      </g>
      <path d="M116 214 v-40 h30 v40z M110 168 h42 v8 h-42z" fill="#0e0e0e" />
      <g fill="none" stroke="#777" strokeLinecap="round" strokeWidth="5">
        <path d="M130 158 c-14 -14 12 -22 0 -38 s10 -22 0 -34" opacity=".55" />
      </g>
      <g fill="none" stroke="#0e0e0e" strokeWidth="3">
        <path d="M344 220 V120 M322 132 H366 M328 146 H360 M334 160 H354" />
      </g>
      {/* the cat */}
      <g fill="#0b0b0b">
        <path d="M222 216 c-4 -36 6 -62 28 -70 c-8 -8 -10 -20 -7 -38 l15 13 c6 -2 14 -2 20 0 l15 -13 c3 18 1 30 -7 39 c16 12 22 40 18 69z" />
        <path d="M296 212 c34 6 48 -8 40 -30 c-4 -10 -18 -8 -15 2 c4 12 -8 18 -26 12z" />
      </g>
      <g fill="#f0f0f0">
        <ellipse cx="259" cy="134" rx="4.6" ry="5.6" />
        <ellipse cx="277" cy="134" rx="4.6" ry="5.6" />
      </g>
      <g fill="#0b0b0b">
        <ellipse cx="260" cy="134" rx="1.5" ry="4.6" />
        <ellipse cx="278" cy="134" rx="1.5" ry="4.6" />
      </g>
    </symbol>
  </svg>
);

function PictureTile({ item }: { item: LayoutItem }) {
  const home = pieceHome(item.i);
  return (
    <div className="t t-piece">
      <svg aria-hidden="true" preserveAspectRatio="none" viewBox={`${home.x * 100} ${home.y * 100} 100 100`}>
        <use height={PICTURE.rows * 100} href="#night" width={PICTURE.cols * 100} />
      </svg>
    </div>
  );
}

// --- Fluid: bricks ----------------------------------------------------------

const BRICK_SHADES = ["#8f8f8f", "#6b6b6b", "#525252", "#3f3f3f", "#b4b4b4"];

const BrickTile = ({ item }: { item: LayoutItem }) => (
  <div
    className="t t-brick"
    style={{
      background: item.i === "hero" ? "var(--orange)" : BRICK_SHADES[(item.i.charCodeAt(item.i.length - 1) + item.w) % BRICK_SHADES.length],
      backgroundSize: `${100 / item.w}% ${100 / item.h}%`,
    }}
  />
);

// --- Blocking: cars from above ----------------------------------------------

const CAR_PAINT: Record<string, string> = {
  you: "#ff9d1c",
  van: "#d0d0d0",
  taxi: "#7a7a7a",
  bus: "#a3a3a3",
  truck: "#5a5a5a",
  mini: "#e6e6e6",
  coupe: "#494949",
  wagon: "#8c8c8c",
  hearse: "#2f2f2f",
};

function CarTile({ item }: { item: LayoutItem }) {
  const long = Math.max(item.w, item.h) * 100;
  const upright = item.h > item.w;
  const paint = CAR_PAINT[item.i] ?? "#777";
  const nose = long - 8;
  return (
    <div className="t t-car">
      <svg aria-hidden="true" preserveAspectRatio="none" viewBox={upright ? `0 0 100 ${long}` : `0 0 ${long} 100`}>
        <g transform={upright ? `translate(100 0) rotate(90)` : undefined}>
          <g fill="#050505">
            <rect height="8" rx="3" width="26" x={long * 0.16} y="7" />
            <rect height="8" rx="3" width="26" x={long * 0.72} y="7" />
            <rect height="8" rx="3" width="26" x={long * 0.16} y="85" />
            <rect height="8" rx="3" width="26" x={long * 0.72} y="85" />
          </g>
          <rect fill={paint} height="78" rx="20" width={long - 12} x="6" y="11" />
          <path d={`M${nose - 34} 14 q26 4 26 36 t-26 36z`} fill="#fff" opacity=".12" />
          {long > 200 ? (
            <>
              <rect fill="#000" height="62" opacity=".22" rx="6" width={long * 0.56} x="16" y="19" />
              {times(5).map((n) => (
                <path d={`M${34 + n * 30} 24 V76`} key={n} opacity=".25" stroke="#000" strokeWidth="3" />
              ))}
              <path d={`M${nose - 78} 22 q14 28 0 56 h26 q12 -28 0 -56z`} fill="#161616" />
            </>
          ) : (
            <>
              <path d="M34 24 q-10 26 0 52 h14 q-7 -26 0 -52z" fill="#161616" />
              <rect fill="#000" height="50" opacity=".16" rx="8" width="60" x="54" y="25" />
              <path d="M124 22 q14 28 0 56 h24 q12 -28 0 -56z" fill="#161616" />
            </>
          )}
          {item.i === "taxi" ? <path d="M70 32 h28 v36 h-28z M84 32 v36 M70 50 h28" fill="#efefef" stroke="#333" strokeWidth="3" /> : null}
          {item.i === "you" ? <path d="M12 44 H190 M12 56 H190" opacity=".75" stroke="#111" strokeWidth="5" /> : null}
          <g fill="#fff">
            <rect height="14" rx="4" width="7" x={nose - 7} y="20" />
            <rect height="14" rx="4" width="7" x={nose - 7} y="66" />
          </g>
          <g fill="#9b2c1a">
            <rect height="12" rx="3" width="5" x="8" y="21" />
            <rect height="12" rx="3" width="5" x="8" y="67" />
          </g>
        </g>
      </svg>
    </div>
  );
}

// --- Overlap: things on a desk ----------------------------------------------

function DeskTile({ item }: { item: LayoutItem }) {
  switch (item.i) {
    case "note":
      return (
        <div className="t t-note">
          <p>
            feed the cat
            <br />
            call the plumber
            <br />
            <s>write a grid</s>
          </p>
        </div>
      );
    case "letter":
      return (
        <div className="t t-letter">
          <b>Dear neighbour,</b>
          <p>
            Your sofa has crossed into my living room again. I moved it back twice. The third time it moved my bookshelf.
          </p>
          <p>Please ask it to respect the wall, or at least to push from the other side.</p>
          <p>The bookshelf says hello.</p>
          <em>Apt. 4B</em>
        </div>
      );
    case "photo":
      return (
        <div className="t t-photo">
          <svg aria-hidden="true" preserveAspectRatio="xMidYMid slice" viewBox="0 0 200 160">
            <rect fill="#cfcfcf" height="160" width="200" />
            <circle cx="150" cy="44" fill="#f4f4f4" r="20" />
            <path d="M0 120 L52 62 L88 100 L122 52 L200 128 V160 H0z" fill="#6f6f6f" />
            <path d="M122 52 L140 70 L128 76 L116 68 L106 74z M52 62 L64 75 L54 80 L42 73z" fill="#f4f4f4" />
            <path d="M0 132 Q60 116 110 134 T200 128 V160 H0z" fill="#333" />
            <path d="M28 142 l14 -16 l14 16z" fill="#efefef" />
          </svg>
          <span>the good summer</span>
        </div>
      );
    case "ticket":
      return (
        <div className="t t-ticket">
          <b>ADMIT ONE</b>
          <span>Row 7 · Seat 3 · No swapping</span>
        </div>
      );
    case "cassette":
      return (
        <div className="t t-cassette">
          <div>
            <span>side B: songs for moving house</span>
            <p>
              <i />
              <i />
            </p>
          </div>
        </div>
      );
    case "coin":
      return <div className="t t-coin">1</div>;
    default:
      return (
        <div className="t t-key">
          <svg aria-hidden="true" viewBox="0 0 120 80">
            <path
              d="M28 14 a26 26 0 1 0 24 34 h10 v10 h12 v-10 h8 v14 h12 v-14 h14 v-16 H52 A26 26 0 0 0 28 14z M28 30 a10 10 0 1 1 0 20 a10 10 0 0 1 0 -20z"
              fill="#a8a8a8"
              fillRule="evenodd"
            />
          </svg>
        </div>
      );
  }
}

// --- Give way: a front page -------------------------------------------------

function PaperTile({ item }: { item: LayoutItem }) {
  switch (item.i) {
    case "masthead":
      return (
        <div className="t t-masthead">
          <span>No. 1</span>
          <b>The Daily Grid</b>
          <span>Free</span>
        </div>
      );
    case "photo":
      return (
        <div className="t t-press">
          <svg aria-hidden="true" preserveAspectRatio="xMidYMid slice" viewBox="0 0 320 200">
            <rect fill="#ff9d1c" height="200" width="320" />
            <g fill="#111">
              <path d="M0 168 H320 V200 H0z" />
              <rect height="70" rx="12" width="190" x="66" y="92" />
              <rect height="64" rx="12" width="34" x="48" y="106" />
              <rect height="64" rx="12" width="34" x="240" y="106" />
              <rect height="12" width="10" x="62" y="166" />
              <rect height="12" width="10" x="250" y="166" />
            </g>
            <g fill="#ff9d1c">
              <rect height="3" width="150" x="86" y="128" />
              <rect height="34" width="3" x="160" y="96" />
            </g>
            <path d="M16 60 h26 M10 76 h22 M18 92 h16" stroke="#111" strokeLinecap="round" strokeWidth="6" />
          </svg>
          <span>The sofa, minutes before it reached the kitchen.</span>
        </div>
      );
    case "lead":
      return (
        <div className="t t-story t-lead">
          <h3>Sofa grows. Bookshelf gives way.</h3>
          <p>
            Residents of a small flat watched a sofa take two more columns on Tuesday. Nobody was pushed out. “It asked for
            space and I had some,” said the bookshelf, now a narrower bookshelf.
          </p>
          <p>
            Experts say this is normal. A tile gives the side that costs it the fewest cells and stops at its minimum size.
            After that, the sofa stops too. The door did not comment. It is static.
          </p>
          <p>Neighbours get their space back if the sofa changes its mind before letting go.</p>
        </div>
      );
    case "weather":
      return (
        <div className="t t-story t-weather">
          <h3>Weather</h3>
          <b>19°</b>
          <p>Light gaps in the morning, closed by noon.</p>
        </div>
      );
    case "opinion":
      return (
        <div className="t t-story">
          <h3>Opinion: I liked my old width</h3>
          <p>
            I had three columns and a view of the window. Now I have two and a view of the sofa. People ask if I am angry. I
            am a paragraph. I wrap. That is the whole job, and on a good day nobody notices I did it.
          </p>
          <p>Still, once in a while, it would be nice to be asked first.</p>
        </div>
      );
    default:
      return (
        <div className="t t-story t-wanted">
          <h3>Wanted</h3>
          <b>One tile, 2×1</b>
          <p>Quiet. Keeps to its cells. No pushing. Apply at the top left corner.</p>
        </div>
      );
  }
}

// --- Screens: a player ------------------------------------------------------

export function PlayerTile({ id }: { id: string }) {
  switch (id) {
    case "cover":
      return (
        <div className="t t-cover">
          <svg aria-hidden="true" preserveAspectRatio="xMidYMid slice" viewBox="0 0 200 200">
            <rect fill="#ff9d1c" height="200" width="200" />
            {times(9).map((n) => (
              <rect fill="#111" height={8 + n * 3.4} key={n} width="200" y={12 + n * 21 - n * 1.2} />
            ))}
            <circle cx="100" cy="100" fill="#ff9d1c" r="46" />
            <circle cx="100" cy="100" fill="#111" r="12" />
          </svg>
        </div>
      );
    case "title":
      return (
        <div className="t t-now">
          <b>Moving Day</b>
          <span>The Loose Tiles</span>
        </div>
      );
    case "queue":
      return (
        <div className="t t-queue">
          {["Moving Day", "Boxes", "Which Way Up", "The Sofa", "Fits", "Doesn't", "Key Under the Mat"].map((song, n) => (
            <span data-now={n === 0 || undefined} key={song}>
              {song}
            </span>
          ))}
        </div>
      );
    case "lyrics":
      return (
        <div className="t t-lyrics">
          <p>Put it by the window</p>
          <p>No, the other side</p>
          <p>If it doesn't fit there</p>
          <p>Something has to slide</p>
        </div>
      );
    case "controls":
      return (
        <div className="t t-controls">
          <svg aria-hidden="true" viewBox="0 0 90 24">
            <path d="M6 4 v16 M22 4 L9 12 L22 20z M38 3 v18 h5 v-18z M47 3 v18 h5 v-18z M68 4 L81 12 L68 20z M84 4 v16" />
          </svg>
          <i />
        </div>
      );
    default:
      return (
        <div className="t t-volume">
          <i />
        </div>
      );
  }
}

// --- Yours: plain tiles -----------------------------------------------------

const PLAIN_SHADES = ["#ff9d1c", "#5e5e5e", "#8b8b8b", "#474747", "#bdbdbd"];

function PlainTile({ item }: { item: LayoutItem }) {
  const shade = [...item.i].reduce((sum, char) => sum + char.charCodeAt(0), 0) - 97;
  return (
    <div className="t t-plain" style={{ background: PLAIN_SHADES[Math.abs(shade) % PLAIN_SHADES.length] }}>
      <b>{item.i}</b>
      <span>
        {item.w}×{item.h}
      </span>
    </div>
  );
}

const ART: Partial<Record<SceneId, (props: { item: LayoutItem }) => ReactNode>> = {
  push: RackTile,
  swap: PictureTile,
  fluid: BrickTile,
  blocking: CarTile,
  overlap: DeskTile,
  shrink: PaperTile,
  yours: PlainTile,
};

/** A tile's drawing. It redraws only when its size in cells changes, never while it is dragged. */
export const SceneTile = memo(
  function SceneTile({ item, scene }: { item: LayoutItem; scene: SceneId }) {
    const Art = ART[scene] ?? PlainTile;
    return <Art item={item} />;
  },
  (before, after) =>
    before.scene === after.scene &&
    before.item.i === after.item.i &&
    before.item.w === after.item.w &&
    before.item.h === after.item.h,
);
