// The logo in the page's own colours, so it changes with the look. Its parts come from @kinemate/design.
import { markParts, VIEWBOX } from "@kinemate/design/geometry";
import { renderNodes } from "@kinemate/design/svg";

export const LOGO_COLOURS = {
  curve: "var(--km-ink)",
  accent: "var(--km-live)",
  hole: "var(--page)",
  grid: { color: "currentColor", opacity: 0.16 },
  text: "",
  background: "",
};
export const LOGO_PARTS = markParts(LOGO_COLOURS);
export const LOGO_BOX = VIEWBOX;

export function Logo() {
  return (
    <svg viewBox={LOGO_BOX} aria-hidden>
      {renderNodes([...LOGO_PARTS.handles, ...LOGO_PARTS.curve, ...LOGO_PARTS.startKey, ...LOGO_PARTS.endKey])}
    </svg>
  );
}
