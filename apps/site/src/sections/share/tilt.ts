// The browser window turns a little to the mouse over it, and a soft light goes with the pointer.
import { h } from "../../shared/dom.ts";
import { leansToMouse } from "../../shared/drift.ts";
import { scrolls } from "../../shared/scroll/follow.ts";
import { softly } from "../../shared/softly.ts";

/** How far it turns, in degrees, when the pointer is at its edge, and from how far away it is seen, in pixels. */
const TURNS = { up: 4, side: 5 },
  FAR = 1400,
  LATE = 143;

/** `may` says whether it turns now. What comes back lays it flat at once. */
export function tilts(el: HTMLElement, may: () => boolean) {
  const light = h("i", { class: "share-light", "aria-hidden": "true" });
  el.append(light);
  const to = softly(
    [0, 0],
    (x, y) => {
      el.style.transform = x || y ? `perspective(${FAR}px) rotateX(${(-y * TURNS.up).toFixed(3)}deg) rotateY(${(x * TURNS.side).toFixed(3)}deg)` : "";
      light.style.translate = `${(x * 50).toFixed(1)}% ${(y * 50).toFixed(1)}%`;
    },
    LATE,
  );
  el.addEventListener("pointermove", ({ pointerType, clientX, clientY }) => {
    if (pointerType !== "mouse" || !leansToMouse() || !may()) return to([0, 0]);
    // The page moves, and not the mouse.
    if (scrolls()) return;
    // The stage round it stands still, so the turn never moves its own measure.
    const { left, top, width, height } = el.parentElement!.getBoundingClientRect();
    light.setAttribute("data-on", "");
    to([((clientX - left) / width) * 2 - 1, ((clientY - top) / height) * 2 - 1]);
  });
  const away = (atOnce: boolean) => {
    light.removeAttribute("data-on");
    to([0, 0], atOnce);
  };
  el.addEventListener("pointerleave", () => away(false));
  return () => away(true);
}
