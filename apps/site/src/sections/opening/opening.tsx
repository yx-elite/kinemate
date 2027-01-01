// The home page opens with the logo in the middle: it draws itself, its name comes, and it goes to its place in the bar while the page comes up under it.
// All of it is styles (opening.css). The first script of the page starts it, and ends it at the first touch (opening.ts).
import { gridLines } from "@kinemate/design/geometry";
import { renderNodes } from "@kinemate/design/svg";
import { LOGO_BOX, LOGO_COLOURS, LOGO_PARTS } from "../../shared/logo.tsx";
import "./opening.css";

const NAME = "Kinemate";
export const OpeningCover = () => <div className="open-cover" aria-hidden />;
/** The logo and the name in the bar, in the parts that come one by one. */
export const OpeningLogo = () => (
  <>
    <svg viewBox={LOGO_BOX} aria-hidden>
      <g className="open-grid">{renderNodes(gridLines(LOGO_COLOURS, 1.4).flat())}</g>
      <g className="open-handles">{renderNodes(LOGO_PARTS.handles)}</g>
      {renderNodes(LOGO_PARTS.curve, { className: "open-curve", pathLength: 100 })}
      <g className="open-key">{renderNodes(LOGO_PARTS.startKey)}</g>
      <g className="open-key open-last">{renderNodes(LOGO_PARTS.endKey)}</g>
    </svg>
    <span className="open-word" aria-hidden>
      {[...NAME].map((letter, i) => (
        <span key={i} style={{ "--i": i }}>
          {letter}
        </span>
      ))}
    </span>
  </>
);
