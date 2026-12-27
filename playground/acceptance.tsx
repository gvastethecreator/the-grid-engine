import { useMemo, useState } from "react";
import { GridEngine, ResponsiveGridEngine, type Layout, type LayoutItem } from "the-grid-engine";
import { proposeGridTransfer } from "the-grid-engine/core";
import { useGridTransfer } from "the-grid-engine/hooks";
import "the-grid-engine/styles.css";
import "./fixtures.css";

const ORIGIN: Layout = [
  { i: "moving", x: 0, y: 0, w: 2, h: 2 },
  { i: "stay", x: 2, y: 0, w: 2, h: 2 },
];
const DEST: Layout = [{ i: "keep", x: 0, y: 0, w: 2, h: 2 }];
const KEYBOARD_LAYOUT: Layout = [
  { i: "a", x: 0, y: 0, w: 2, h: 2 },
  { i: "b", x: 2, y: 0, w: 2, h: 2 },
];
const SCROLL_LAYOUT: Layout = Array.from({ length: 8 }, (_, index) => ({
  i: `s${index}`,
  x: (index % 2) * 2,
  y: Math.floor(index / 2) * 2,
  w: 2,
  h: 2,
}));

let keyboardTileMounts = 0;

function KeyboardTile() {
  const [count, setCount] = useState(0);
  useState(() => {
    keyboardTileMounts += 1;
    return keyboardTileMounts;
  });
  return (
    <>
      <span data-testid="keyboard-a-mounts">{keyboardTileMounts}</span>
      <button
        data-testid="keyboard-a-counter"
        type="button"
        onClick={() => setCount((value) => value + 1)}
      >
        {count}
      </button>
      <input data-testid="keyboard-a-input" defaultValue="ok" />
      <a data-testid="keyboard-a-link" href="#keyboard-grid">
        link
      </a>
    </>
  );
}

export function AcceptanceHarness() {
  const [origin, setOrigin] = useState<Layout>(ORIGIN);
  const [destination, setDestination] = useState<Layout>(DEST);
  const [transferStatus, setTransferStatus] = useState("idle");
  const [paletteLayout, setPaletteLayout] = useState<Layout>([{ i: "host", x: 0, y: 0, w: 2, h: 2 }]);
  const [droppingItem, setDroppingItem] = useState<LayoutItem | null>(null);
  const [droppingPointerId, setDroppingPointerId] = useState<number | null>(null);
  const [paletteStatus, setPaletteStatus] = useState("idle");
  const [paletteDropCount, setPaletteDropCount] = useState(0);
  const [keyboardLayout, setKeyboardLayout] = useState<Layout>(KEYBOARD_LAYOUT);
  const [scrollLayout, setScrollLayout] = useState<Layout>(SCROLL_LAYOUT);
  const [destCols, setDestCols] = useState(4);
  const [destPadding, setDestPadding] = useState<[number, number]>([0, 0]);
  const originSnapshotId = origin.map((item) => item.i).join(",");
  const destinationSnapshotId = destination.map((item) => item.i).join(",");
  const transfer = useGridTransfer({
    origin,
    destination,
    destinationCols: destCols,
    destinationWidth: destCols === 4 ? 320 : 160,
    destinationRowHeight: 40,
    destinationMargin: [4, 4],
    destinationPadding: destPadding,
    originSnapshotId,
    destinationSnapshotId,
    onProposal: (proposal) => {
      setTransferStatus(proposal.status);
      if (proposal.status === "applied") {
        setOrigin(proposal.originLayout);
        setDestination(proposal.destinationLayout);
      }
    },
  });
  const layouts = useMemo(
    () => ({
      lg: [{ i: "a", x: 0, y: 0, w: 2, h: 2 }],
      md: [{ i: "a", x: 0, y: 0, w: 2, h: 2 }],
      sm: [{ i: "a", x: 0, y: 0, w: 2, h: 2 }],
    }),
    [],
  );

  // Visual fixture only: test ids, grid widths, columns, row heights and margins stay as the
  // probes expect. Small bottom buffers keep each grid near its content height (the engine
  // default is 20 empty rows); palette and auto-scroll keep the default because they need it.
  return (
    <div className="fixture-page">
      <h1>the-grid-engine acceptance</h1>
      <p className="fixture-lede">Integration fixtures driven by the browser probes.</p>
      <section data-testid="hydration">
        <h2>Hydration</h2>
        <div className="fixture-grid" style={{ width: 480 }}>
          <ResponsiveGridEngine
            autoSizeBottomBufferRows={1}
            breakpoints={{ lg: 1200, md: 996, sm: 0 }}
            cols={{ lg: 12, md: 10, sm: 6 }}
            initialWidth={480}
            layouts={layouts}
            rowHeight={40}
          >
            <div key="a">A</div>
          </ResponsiveGridEngine>
        </div>
      </section>
      <section data-testid="two-grid">
        <h2>Two-grid transfer</h2>
        <div className="fixture-row">
          <div
            className="fixture-grid"
            data-testid="origin-grid"
            ref={transfer.originRef}
            style={{ width: 320 }}
          >
            <GridEngine
              autoSizeBottomBufferRows={3}
              cols={4}
              layout={origin}
              margin={[4, 4]}
              onLayoutChange={setOrigin}
              rowHeight={40}
              width={320}
            >
              {origin.map((item) => (
                <div data-testid={`origin-${item.i}`} key={item.i}>
                  {item.i}
                </div>
              ))}
            </GridEngine>
          </div>
          <div
            className="fixture-grid"
            data-testid="dest-grid"
            ref={transfer.destinationRef}
            style={{ width: 320 }}
          >
            <GridEngine
              autoSizeBottomBufferRows={3}
              cols={4}
              layout={destination}
              margin={[4, 4]}
              rowHeight={40}
              transferPreview={transfer.droppingItem}
              width={320}
            >
              {destination.map((item) => (
                <div key={item.i}>{item.i}</div>
              ))}
            </GridEngine>
          </div>
        </div>
        <div className="fixture-actions">
          <button
            data-testid="transfer-moving"
            type="button"
            onClick={() => {
              const proposal = proposeGridTransfer({
                origin,
                destination,
                itemId: "moving",
                x: 2,
                y: 0,
                destinationCols: 4,
              });
              setTransferStatus(proposal.status);
              if (proposal.status === "applied") {
                setOrigin(proposal.originLayout);
                setDestination(proposal.destinationLayout);
              }
            }}
          >
            transfer moving
          </button>
          <button data-testid="shrink-dest" type="button" onClick={() => setDestCols(3)}>
            shrink dest
          </button>
          <button
            data-testid="bump-dest-padding"
            type="button"
            onClick={() => setDestPadding([100, 0])}
          >
            bump dest padding
          </button>
        </div>
        <dl className="fixture-readout">
          <dt>status</dt>
          <dd data-testid="transfer-status">{transferStatus}</dd>
          <dt>active</dt>
          <dd data-testid="transfer-active">{transfer.activeItemId ?? ""}</dd>
          <dt>origin</dt>
          <dd data-testid="origin-ids">{origin.map((item) => item.i).join(",")}</dd>
          <dt>destination</dt>
          <dd data-testid="dest-ids">{destination.map((item) => item.i).join(",")}</dd>
          <dt>dest cols</dt>
          <dd data-testid="dest-cols">{destCols}</dd>
          <dt>dest padding</dt>
          <dd data-testid="dest-padding">{destPadding.join(",")}</dd>
        </dl>
      </section>
      <section data-testid="palette">
        <h2>Palette</h2>
        <div className="fixture-actions">
          <button
            data-testid="palette-start"
            type="button"
            onPointerDown={(event) => {
              setDroppingPointerId(event.pointerId);
              setDroppingItem({ i: "palette-1", x: 0, y: 0, w: 2, h: 2 });
            }}
          >
            start palette
          </button>
          <button
            data-testid="palette-reject"
            type="button"
            onClick={() => setDroppingItem({ i: "host", x: 2, y: 0, w: 2, h: 2 })}
          >
            start duplicate
          </button>
        </div>
        <dl className="fixture-readout">
          <dt>status</dt>
          <dd data-testid="palette-status">{paletteStatus}</dd>
          <dt>drops</dt>
          <dd data-testid="palette-drop-count">{paletteDropCount}</dd>
        </dl>
        <div
          className="fixture-grid"
          data-testid="palette-scroll"
          style={{ height: 120, overflow: "auto", width: 320, marginTop: 8 }}
        >
          <GridEngine
            cols={4}
            droppingItem={droppingItem}
            droppingPointerId={droppingPointerId}
            layout={paletteLayout}
            margin={[4, 4]}
            onPaletteDrop={(proposal) => {
              setPaletteDropCount((count) => count + 1);
              setPaletteStatus(proposal.status);
              setDroppingItem(null);
              setDroppingPointerId(null);
              if (proposal.status === "applied") setPaletteLayout(proposal.layout);
            }}
            rowHeight={40}
            width={320}
          >
            {paletteLayout.map((item) => (
              <div key={item.i}>{item.i}</div>
            ))}
          </GridEngine>
          <div data-testid="palette-scroll-spacer" style={{ height: 400 }} />
        </div>
      </section>
      <section data-testid="keyboard-grid">
        <h2>Keyboard</h2>
        <div className="fixture-grid" style={{ width: 320 }}>
          <GridEngine
            autoSizeBottomBufferRows={2}
            cols={4}
            layout={keyboardLayout}
            margin={[4, 4]}
            onLayoutChange={setKeyboardLayout}
            rowHeight={40}
            width={320}
          >
            {keyboardLayout.map((item) =>
              item.i === "a" ? (
                <KeyboardTile key="a" />
              ) : (
                <div key={item.i}>{item.i}</div>
              ),
            )}
          </GridEngine>
        </div>
        <dl className="fixture-readout">
          <dt>a.x</dt>
          <dd data-testid="keyboard-a-x">
            {keyboardLayout.find((item) => item.i === "a")?.x ?? ""}
          </dd>
          <dt>a.y</dt>
          <dd data-testid="keyboard-a-y">
            {keyboardLayout.find((item) => item.i === "a")?.y ?? ""}
          </dd>
        </dl>
      </section>
      <section data-testid="animation-isolation">
        <h2>Animation isolation</h2>
        <div className="fixture-row">
          <div className="fixture-grid" style={{ width: 240 }}>
            <GridEngine
              animationEngine="none"
              autoSizeBottomBufferRows={1}
              cols={4}
              layout={[{ i: "wa", x: 0, y: 0, w: 2, h: 2 }]}
              margin={[4, 4]}
              rowHeight={40}
              width={240}
            >
              <div key="wa">none</div>
            </GridEngine>
          </div>
          <div className="fixture-grid" style={{ width: 240 }}>
            <GridEngine
              animationEngine="css"
              autoSizeBottomBufferRows={1}
              cols={4}
              layout={[{ i: "cs", x: 0, y: 0, w: 2, h: 2 }]}
              margin={[4, 4]}
              rowHeight={40}
              width={240}
            >
              <div key="cs">css</div>
            </GridEngine>
          </div>
        </div>
      </section>
      <section data-testid="auto-scroll">
        <h2>Auto-scroll</h2>
        <div
          className="fixture-grid"
          data-testid="scroll-page"
          style={{ height: 160, overflow: "auto", width: 340 }}
        >
          <div data-testid="scroll-ancestor" style={{ height: 140, overflow: "auto" }}>
            <GridEngine
              cols={4}
              layout={scrollLayout}
              margin={[4, 4]}
              onLayoutChange={setScrollLayout}
              rowHeight={40}
              width={320}
            >
              {scrollLayout.map((item) => (
                <div key={item.i}>{item.i}</div>
              ))}
            </GridEngine>
          </div>
        </div>
      </section>
    </div>
  );
}
