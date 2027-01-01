// What comes and goes slower or faster than its section, such as a big number, a title or a stage. The browser moves it by itself with its own timeline,
// beside everything the page is busy with (moves.css). Where it has none, as in Firefox, the page writes each place as it scrolls.
import "./moves.css";
import { moveDown } from "../dom.ts";
import { clamp } from "../math.ts";
import { canPin } from "../window.ts";
import { follow } from "./follow.ts";

const byItself = () => CSS.supports("animation-timeline: view()");

/** How far under its place `el` is when its section starts to come, and when it is gone, in window heights. Only where sections can be pinned. */
export function moves(el: HTMLElement, section: HTMLElement, comes: number, goes: number) {
  if (byItself()) {
    el.style.setProperty("--comes", `${comes * 100}svh`);
    el.style.setProperty("--goes", `${goes * 100}svh`);
    el.toggleAttribute("data-lags", true);
  } else
    follow(
      section,
      () => innerHeight,
      // A section can be lower than the window: it is there when its foot stands at the window's foot.
      ({ come, go, high, tall }) => moveDown(el, canPin() ? ((1 - clamp(come / Math.min(1, tall / high))) * comes + go * goes) * high : 0),
    );
}
