// A link to a place on this page glides there, and one to a small card of this page opens it. Each place in the history keeps where the page stood: on the
// way back, or as the page loads again, the browser would land under the top bar, or beside a scene.
import { spotKept } from "../language/remember.ts";
import { glide, gliding, placeOf, stopGlide } from "./glide.ts";

const SETTLES = 400;
/** What a place in the history keeps: how far down the page stood. */
type Kept = { y?: number } | null;
const jump = (y: number) => scrollTo({ top: y, behavior: "instant" });

/** The keyboard goes on from the place, as after a jump of the browser's own. */
function goOnFrom(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.setAttribute("tabindex", "-1");
  el.focus({ preventScroll: true });
  el.addEventListener("blur", () => el.removeAttribute("tabindex"), { once: true });
}
/** Opens the card of that name, if there is one. */
function openCard(id: string) {
  const card = document.getElementById(id);
  if (!card?.popover) return false;
  card.showPopover();
  return true;
}

export function startLinks() {
  let later = 0;
  const keep = () => {
    clearTimeout(later);
    if (!gliding()) history.replaceState({ ...history.state, y: Math.round(scrollY) }, "");
  };
  addEventListener(
    "scroll",
    () => {
      clearTimeout(later);
      later = window.setTimeout(keep, SETTLES);
    },
    { passive: true },
  );
  addEventListener("popstate", ({ state }) => {
    stopGlide();
    clearTimeout(later);
    const to = (state as Kept)?.y ?? (location.hash ? placeOf(location.hash.slice(1)) : 0);
    if (to === null) return;
    jump(to);
    requestAnimationFrame(() => jump(to));
  });
  document.addEventListener("click", (event) => {
    const link = (event.target as Element).closest?.<HTMLAnchorElement>("a[href]");
    if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (link.origin !== location.origin || link.pathname !== location.pathname) return;
    const id = decodeURIComponent(link.hash.slice(1)) || "main";
    if (openCard(id)) return event.preventDefault();
    const to = placeOf(id);
    if (to === null) return;
    event.preventDefault();
    if (location.href !== link.href) {
      keep();
      history.pushState(null, "", link.href);
    }
    glide(to, () => goOnFrom(id));
  });
  // An address with a place in it, or a page that somebody comes back to or loads again. The browser would put that one where it was before the scenes
  // have their length, so the page does it.
  history.scrollRestoration = "manual";
  const [entry] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[],
    asked = location.hash.slice(1),
    isNew = entry?.type === "navigate",
    stood = isNew ? undefined : (history.state as Kept)?.y;
  if (stood === undefined && (!asked || (isNew && openCard(asked)))) return;
  const spot = isNew ? spotKept(asked) : undefined,
    go = () => {
      const to = stood ?? (spot ? spot() : placeOf(asked));
      if (to !== null) jump(to);
    };
  go();
  // Safari goes to the place of the address by itself in between.
  requestAnimationFrame(go);
  if (document.readyState !== "complete") addEventListener("load", () => requestAnimationFrame(go), { once: true });
}
