// Bends what lies behind the edge of each pane of .glass. Only Chromium can do that, and only a strong computer should: everywhere else the styles alone make
// a soft pane (glass.css).
import { $$, h } from "../dom.ts";
import { inTurn } from "../heavy.ts";
import { onWeak, power } from "../power.ts";
import { chromium } from "../window.ts";
import { bendFilter, type Pane } from "./bend.ts";

/** A pane bends once its size stood still for so long, in ms: each size needs a filter of its own. */
const STANDS = 120;
/** How far outside the window a pane gets its bend, so it is there before anybody sees it. */
const NEAR = "160% 0px";

/** The filters there are, by what they bend. Panes of one size share one. */
const made = new Map<string, Promise<string>>();
function filterFor(pane: Pane, home: Element) {
  const key = Object.values(pane).join(),
    old = made.get(key);
  if (old) return old;
  const id = `bend-${made.size + 1}`,
    next = inTurn(async () => {
      home.insertAdjacentHTML("beforeend", await bendFilter(id, pane));
      return id;
    });
  made.set(key, next);
  return next;
}
function paneOf(el: HTMLElement): Pane {
  const style = getComputedStyle(el),
    own = (name: string) => Number.parseFloat(style.getPropertyValue(name));
  return {
    wide: el.offsetWidth,
    high: el.offsetHeight,
    corner: own("border-top-left-radius"),
    rim: own("--rim"),
    bend: own("--bend"),
    soft: own("--soft"),
    melt: own("--melt"),
  };
}

/** Gives every pane on the page its bend, as it comes near and whenever its size changes. */
export function startGlass() {
  if (!chromium) return;
  const home = h("div", { class: "glass-bends", "aria-hidden": "true" }),
    timers = new Map<HTMLElement, number>();
  home.innerHTML = "<svg></svg>";
  document.body.append(home);
  const bend = async (el: HTMLElement) => {
    const pane = paneOf(el);
    if (!pane.wide || !pane.high) return;
    const id = await filterFor(pane, home.firstElementChild!);
    // Meanwhile it may have another size, or the computer turned out slow.
    if (power() === "strong" && el.offsetWidth === pane.wide && el.offsetHeight === pane.high) el.style.setProperty("--bent", `url(#${id})`);
  };
  const sizes = new ResizeObserver((all) => {
    for (const { target } of all) {
      const el = target as HTMLElement;
      el.style.removeProperty("--bent");
      clearTimeout(timers.get(el));
      timers.set(el, window.setTimeout(bend, STANDS, el));
    }
  });
  const near = new IntersectionObserver(
    (all) => {
      for (const { target, isIntersecting } of all) {
        if (!isIntersecting) continue;
        if (power() !== "strong") return stop();
        near.unobserve(target);
        sizes.observe(target);
      }
    },
    { rootMargin: NEAR },
  );
  const panes = $$(".glass:not(.glass-shut)");
  for (const el of panes) near.observe(el);
  function stop() {
    near.disconnect();
    sizes.disconnect();
    for (const timer of timers.values()) clearTimeout(timer);
    for (const el of panes) el.style.removeProperty("--bent");
  }
  onWeak(stop);
}
