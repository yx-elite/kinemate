// The page's scrollbar, as thin as the app's. Only the bar is drawn here. The browser does the scrolling, so the wheel, the keys, touch and the search
// in the page work as always. The first script of the page hides the browser's own bar before anything is drawn (first-scripts.ts), so nothing moves
// later. Touch and forced colours keep the browser's own.
import { $ } from "../../shared/dom.ts";
import { clamp } from "../../shared/math.ts";
import { onScroll } from "../../shared/scroll/follow.ts";
import { ownBar } from "../../shared/window.ts";

/** The shortest line, and its room at the top and the foot (scroll-bar.css), in pixels. */
const LEAST = 40,
  AIR = 4;
/** How long it stays after the last scroll, in ms. */
const STAYS = 700;

export function startScrollBar() {
  const root = document.documentElement,
    box = $(".page-bar"),
    line = $("i", box);
  // Read only when a size changes, never while the page scrolls.
  let track = 0,
    long = 0,
    most = 0,
    hold: number | undefined,
    timer = 0,
    last = scrollY;
  const place = () => (most ? clamp(scrollY / most) * (track - long) : 0);
  const draw = onScroll(() => {
    const at = place(),
      moved = Math.abs(scrollY - last) >= 1;
    last = scrollY;
    return () => {
      line.style.transform = `translateY(${at.toFixed(1)}px)`;
      if (!moved) return;
      box.toggleAttribute("data-on", true);
      clearTimeout(timer);
      timer = window.setTimeout(() => box.removeAttribute("data-on"), STAYS);
    };
  });
  function size() {
    const high = root.clientHeight,
      all = root.scrollHeight;
    track = high - 2 * AIR;
    most = all - high;
    long = Math.max(LEAST, (track * high) / all);
    line.style.height = `${Math.round(long)}px`;
    box.hidden = most < 2;
    draw();
  }
  const pull = (y: number) => scrollTo({ top: clamp((y - AIR - hold!) / (track - long)) * most, behavior: "instant" });
  // The line stays under the pointer where you took it. A press beside it brings its middle there.
  box.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    event.preventDefault();
    box.setPointerCapture(event.pointerId);
    const on = event.clientY - AIR - place();
    hold = on >= 0 && on <= long ? on : long / 2;
    box.setAttribute("data-drags", "");
    pull(event.clientY);
  });
  box.addEventListener("pointermove", (event) => {
    if (hold !== undefined) pull(event.clientY);
  });
  for (const end of ["pointerup", "pointercancel"])
    box.addEventListener(end, () => {
      hold = undefined;
      box.removeAttribute("data-drags");
    });
  const pick = () => {
    root.toggleAttribute("data-bar", ownBar.matches);
    if (ownBar.matches) size();
  };
  addEventListener("resize", size);
  new ResizeObserver(size).observe(document.body);
  ownBar.addEventListener("change", pick);
  pick();
}
