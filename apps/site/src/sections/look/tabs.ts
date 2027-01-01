// The looks on a phone. The machine and the camera stay, so only the look changes. A tap on a name or a swipe over the picture changes it, and up and
// down still scrolls the page. Until the first touch it goes on by itself while it is in sight.
import { $, $$ } from "../../shared/dom.ts";
import { onDrag } from "../../shared/drag.ts";
import { heavy } from "../../shared/heavy.ts";
import { clamp } from "../../shared/math.ts";
import { markIn } from "../../shared/mark/mark.ts";
import { calm, phone } from "../../shared/window.ts";
import { changing } from "./change.ts";

/** How long each look stands, in ms, how much of the picture is in sight meanwhile, and how far a swipe goes, in pixels. */
const EACH = 3600,
  IN_SIGHT = 0.7,
  SWIPE = 36;

export function startTabs(box: HTMLElement) {
  const panel = $(".look-tabs-panel", box),
    all = $$(".look-tabs-picture", panel),
    says = $$(".look-tabs-says p", box),
    tabs = $$<HTMLButtonElement>("[role=tab]", box),
    row = $(".look-tabs-row", box),
    mark = markIn(row);
  let own = false,
    seen = false,
    timer = 0;
  // The name and the text change with the picture, never before it.
  const pictures = changing(all, (next) => {
    all.forEach((one, i) => one.setAttribute("aria-hidden", String(i !== next)));
    says.forEach((one, i) => one.toggleAttribute("data-on", i === next));
    tabs.forEach((one, i) => {
      one.setAttribute("aria-selected", String(i === next));
      one.tabIndex = i === next ? 0 : -1;
    });
    panel.setAttribute("aria-labelledby", tabs[next].id);
    panel.setAttribute("aria-describedby", says[next].id);
    mark(tabs[next]);
  });
  /** Goes on by itself, until somebody takes over. */
  function go() {
    clearInterval(timer);
    if (!calm && !own && seen && phone.matches && !document.hidden) timer = window.setInterval(() => void pictures.to((pictures.now + 1) % tabs.length), EACH);
  }
  function take() {
    if (own) return;
    own = true;
    go();
  }
  heavy(panel, {
    sees(share) {
      if (seen === (seen = share > IN_SIGHT)) return;
      go();
    },
  });
  document.addEventListener("visibilitychange", go);
  phone.addEventListener("change", go);
  mark(tabs[0]);

  box.addEventListener("pointerdown", take);
  box.addEventListener("focusin", ({ target }) => (target as Element).matches(":focus-visible") && take());
  tabs.forEach((one, i) => one.addEventListener("click", () => void pictures.to(i)));
  row.addEventListener("keydown", (event) => {
    const at = tabs.indexOf(document.activeElement as HTMLButtonElement),
      to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    take();
    const next = (to + tabs.length) % tabs.length;
    void pictures.to(next);
    tabs[next].focus();
  });
  let far = 0;
  onDrag(panel, {
    at: () => true,
    start: () => (far = 0),
    // One look for each swipe.
    move(_, x) {
      const before = Math.abs(far) < SWIPE;
      far += x;
      if (before && Math.abs(far) >= SWIPE) void pictures.to(clamp(pictures.now - Math.sign(far), 0, tabs.length - 1));
    },
  });
}
