// The key on the desk. A press sends a light through its cable, and the word "moving." of the title moves.
import { $, afterLoad, h } from "../../shared/dom.ts";
import { cableLight } from "../../shared/key/cable.ts";
import { calm, narrow } from "../../shared/window.ts";
import { image } from "../../site.ts";
import { deskNow } from "./layout.ts";
import type { Later } from "./words.ts";

/** How long the picture of the cap takes to come up, in ms (desk.css). Only then the picture of the whole desk shows it again. */
const UP = calm ? 0 : 420,
  /** A quick tap still goes all the way down. */
  TAP = 60,
  CABLE_WAITS = 40;

/** The title's word goes back as far as the comma and comes again, as a slide does, from where it is now. So a press while it runs makes no jump. */
function slides(word: HTMLElement) {
  let slide: Animation | undefined;
  return () => {
    if (calm) return;
    const from = getComputedStyle(word).transform;
    delete document.documentElement.dataset.moves;
    slide?.cancel();
    slide = word.animate(
      [
        { transform: from, easing: "cubic-bezier(.5, 0, .3, 1)" },
        { transform: "translateX(-.18em)", offset: 0.18, easing: "cubic-bezier(.16, 1, .3, 1)" },
        { transform: "none" },
      ],
      1000,
    );
  };
}

export function startKey(top: HTMLElement, words: Later, toggle: () => void) {
  const desk = $(".desk", top),
    key = $(".desk-key", desk),
    hit = $(".desk-hit", desk),
    say = $(".desk-say", desk),
    slide = slides($(".hero-word", top)),
    cables: Partial<Record<"wide" | "phone", ReturnType<typeof cableLight>>> = {};
  // A phone's picture has another cable.
  const cable = () => {
    const name = narrow.matches ? "phone" : "wide";
    if (cables[name]) return cables[name];
    const host = h("div", { class: "desk-cable", "data-of": name });
    key.before(host);
    return (cables[name] = cableLight(host, {
      cable: deskNow().cable,
      file: (look, size) => image(`hero/cable-${name}-${look}-${size}.webp`),
      sizes: `${desk.clientWidth}px`,
    }));
  };
  let rests = 0;
  function press(down: boolean) {
    clearTimeout(rests);
    if (down) key.setAttribute("data-on", "");
    // One picture is drawn with the cap up, so it has a place to move from.
    requestAnimationFrame(() => key.toggleAttribute("data-down", down));
    if (!down) rests = window.setTimeout(() => key.removeAttribute("data-on"), UP);
  }
  const isPress = ({ key }: KeyboardEvent) => key === " " || key === "Enter";
  hit.addEventListener("pointerdown", ({ button }) => button || press(true));
  for (const up of ["pointerup", "pointerleave", "pointercancel", "blur"])
    hit.addEventListener(up, () => {
      if (key.hasAttribute("data-on")) setTimeout(() => press(false), TAP);
    });
  hit.addEventListener("keydown", (event) => {
    if (!isPress(event)) return;
    if (!event.repeat) press(true);
    else if (event.key === "Enter") event.preventDefault();
  });
  hit.addEventListener("keyup", (event) => isPress(event) && press(false));
  hit.addEventListener("click", () => {
    toggle();
    cable().run(CABLE_WAITS);
    slide();
  });
  // The light of the cable comes once the page stands.
  afterLoad(() => void cable().ready(), 200);

  return {
    /** Does what a press asked for before this code was there (hero.tsx). */
    catchUp() {
      const root = document.documentElement;
      if (!root.hasAttribute("data-pressed")) return;
      root.removeAttribute("data-pressed");
      hit.click();
    },
    says(plays: boolean) {
      $("span", say).textContent = plays ? words.pressAgain : words.press;
      hit.setAttribute("aria-pressed", String(plays));
      hit.setAttribute("aria-label", plays ? words.stop : words.start);
    },
  };
}
