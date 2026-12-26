import type { SceneId } from "./playground-presets";

/**
 * One small moving diagram per scene. Class `o` is the tile you move and `n` the ones that
 * react; the motion lives in playground.css under the same names.
 */
export function SceneGlyph({ id }: { id: SceneId }) {
  return (
    <svg aria-hidden="true" className={`glyph glyph-${id}`} viewBox="0 0 48 32">
      {GLYPHS[id]}
    </svg>
  );
}

const GLYPHS: Record<SceneId, React.ReactNode> = {
  push: (
    <>
      <rect className="n n1" height="14" rx="2" width="14" x="17" y="9" />
      <rect className="o" height="14" rx="2" width="14" x="1" y="9" />
    </>
  ),
  swap: (
    <>
      <rect className="n n1" height="14" rx="2" width="14" x="29" y="9" />
      <rect className="o" height="14" rx="2" width="14" x="5" y="9" />
    </>
  ),
  fluid: (
    <>
      <rect className="n n1" height="9" rx="2" width="14" x="1" y="1" />
      <rect className="n n2" height="9" rx="2" width="14" x="17" y="1" />
      <rect className="n n3" height="9" rx="2" width="14" x="33" y="1" />
      <rect className="n n4" height="9" rx="2" width="14" x="17" y="12" />
      <rect className="o" height="9" rx="2" width="14" x="17" y="23" />
    </>
  ),
  blocking: (
    <>
      <rect className="n" height="22" rx="2" width="12" x="33" y="5" />
      <rect className="o" height="14" rx="2" width="14" x="2" y="9" />
    </>
  ),
  overlap: (
    <>
      <rect className="n" height="18" rx="2" width="20" x="22" y="10" />
      <rect className="o" height="18" rx="2" width="20" x="4" y="4" />
    </>
  ),
  shrink: (
    <>
      <rect className="n n1" height="22" rx="2" width="22" x="25" y="5" />
      <rect className="o" height="22" rx="2" width="22" x="1" y="5" />
    </>
  ),
  screens: (
    <>
      <rect className="o" height="20" rx="2" width="20" x="1" y="6" />
      <rect className="n n1" height="9" rx="2" width="22" x="24" y="6" />
      <rect className="n n2" height="9" rx="2" width="22" x="24" y="17" />
    </>
  ),
  timeline: (
    <>
      <rect className="n" height="4" rx="2" width="46" x="1" y="25" />
      <rect className="o" height="14" rx="2" width="14" x="1" y="5" />
    </>
  ),
  yours: (
    <>
      <rect className="n n1" height="13" rx="2" width="20" x="2" y="2" />
      <rect className="n n2" height="13" rx="2" width="20" x="26" y="17" />
      <path className="o" d="M36 3 v12 M30 9 h12" />
    </>
  ),
};
