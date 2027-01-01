// What changed between two revisions is green, amber or red, and an old part shows through the new machine, as the app's own compare view draws it. The line
// comes in with the scroll and stops in the middle of the machine. From then on it is yours to drag.
import { $, $$ } from "../../shared/dom.ts";
import { clamp, ease, part } from "../../shared/math.ts";
import { moves } from "../../shared/scroll/moves.ts";
import { calmSection } from "../../shared/section/calm-section.ts";
import { filled } from "../../shared/language/language.ts";
import { calm } from "../../shared/window.ts";
import type { Later } from "./words.ts";

/** Where the line rests, how far it comes from, and one step of the keyboard, in hundredths of the picture. */
const RESTS = 47,
  COMES = 33,
  STEP = 3;
/** The room a name needs between the line and the edge of the window, and over how much it fades, in pixels. */
const ROOM = 76,
  FADES = 24;

/** Counts up to the number that stands in `el`, once, as the section comes. It keeps its room, so nothing beside it moves. */
function countsUp(el: HTMLElement) {
  const end = Number(el.textContent.replace(/\D/g, ""));
  let seen = 0;
  el.style.minWidth = `${el.offsetWidth}px`;
  return (share: number) => {
    const next = Math.round(end * ease(share));
    if (next > seen) el.textContent = (seen = next).toLocaleString("en");
  };
}

export function startCompare(box: HTMLElement, { share }: Later) {
  const frame = $(".compare-frame", box),
    line = $(".compare-line", box),
    tags = ["old", "new"].map((side) => $(`.compare-tag[data-side="${side}"]`, box));
  let at = RESTS,
    /** Somebody took it, so the scroll leaves it alone. */
    own = false,
    holds = false,
    left = 0,
    wide = 0,
    told = "";
  function put(next: number) {
    at = clamp(next, 0, 100);
    frame.style.setProperty("--at", `${at.toFixed(2)}%`);
    if (told !== (told = at.toFixed(0))) {
      line.setAttribute("aria-valuenow", told);
      line.setAttribute("aria-valuetext", filled(share, { share: told }));
    }
    const x = left + (wide * at) / 100;
    for (const [i, room] of [x, innerWidth - x].entries()) tags[i].style.opacity = wide ? clamp((room - ROOM) / FADES).toFixed(2) : "";
  }
  const size = () => {
    ({ offsetLeft: left, offsetWidth: wide } = frame);
    put(at);
  };
  const under = ({ clientX }: PointerEvent) => {
    const { left, width } = frame.getBoundingClientRect();
    return ((clientX - left) / width) * 100;
  };
  frame.addEventListener("pointerdown", (event) => {
    if (event.button || (event.pointerType === "touch" && !line.contains(event.target as Node))) return;
    own = holds = true;
    frame.setPointerCapture(event.pointerId);
    event.preventDefault();
    line.setAttribute("data-held", "");
    line.focus({ preventScroll: true });
    put(under(event));
  });
  frame.addEventListener("pointermove", (event) => {
    if (holds) put(under(event));
  });
  for (const end of ["pointerup", "pointercancel"])
    frame.addEventListener(end, () => {
      holds = false;
    });
  line.addEventListener("keydown", (event) => {
    line.removeAttribute("data-held");
    const to = { ArrowLeft: at - STEP, ArrowRight: at + STEP, Home: 0, End: 100 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    own = true;
    put(to);
  });
  line.addEventListener("blur", () => line.removeAttribute("data-held"));
  new ResizeObserver(size).observe(frame);
  addEventListener("resize", size);
  size();
  const counts = calm ? [] : $$(".compare-count b", box).map(countsUp);
  moves(frame, box, -0.16, 0.16);
  calmSection(box, (come) => {
    for (const count of counts) count(part(come, 0.35, 0.7));
    const next = RESTS + COMES * (1 - ease(part(come, 0.4, 0.85)));
    if (!own && next !== at) put(next);
  });
}
