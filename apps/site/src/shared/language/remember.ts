// What a click on a language does beside the link's own work: the browser keeps the choice, and the other page opens at the same place.
import { $$, frame, wait } from "../dom.ts";
import { keep, KEPT, quietly } from "../kept.ts";
import { isShown, unpack } from "../look/theme.ts";
import { goSoftly } from "./choice.ts";
import "./arrive.css";

/** Where somebody was: in which section, and how far down it, as a share of it. */
type Spot = { id: string; share: number };
const SPOT = "kinemate-place";
/** A slow line never holds the page back for longer, in ms. */
const PATIENCE = 900;

const topOf = (el: Element) => el.getBoundingClientRect().top + scrollY;

/** The section in the middle of the window. None at the top of the page. */
function spotNow(): Spot | undefined {
  if (scrollY < 6) return;
  const on = $$("main > section[id]").findLast((one) => topOf(one) <= scrollY + innerHeight / 2);
  return on && { id: on.id, share: (scrollY - topOf(on)) / on.offsetHeight };
}
/** Once, after a change of the language: where the page stands for this section. */
export function spotKept(id: string) {
  const kept = quietly(() => sessionStorage.getItem(SPOT));
  if (!kept) return;
  quietly(() => sessionStorage.removeItem(SPOT));
  const spot = JSON.parse(kept) as Spot,
    el = document.getElementById(id);
  if (spot.id === id && el) return () => Math.round(topOf(el) + spot.share * el.offsetHeight);
}

export function startLanguage() {
  // The other page only knows that somebody changed the language when the browser keeps it.
  let hard = !!quietly(() => localStorage);
  const ask = () => {
    if (hard) goSoftly();
    hard = false;
  };
  for (const link of $$<HTMLAnchorElement>("a[data-language]")) {
    // Just before the click: a browser that only hears of it then may have left already. And not earlier, as Safari draws the whole page anew for it.
    for (const press of ["pointerdown", "keydown"]) link.addEventListener(press, ask);
    link.addEventListener("click", (event) => {
      const spot = spotNow(),
        { metaKey, ctrlKey, shiftKey } = event;
      link.hash = spot?.id ?? "";
      keep(KEPT.language, link.dataset.language!);
      // The page is in this language already, so it stays as it is.
      if (link.ariaCurrent) return event.preventDefault();
      // In a new tab the section itself is near enough.
      if (metaKey || ctrlKey || shiftKey) return;
      if (spot) quietly(() => sessionStorage.setItem(SPOT, JSON.stringify(spot)));
    });
  }
  for (const close of $$(".language-line button"))
    close.addEventListener("click", () => {
      delete document.documentElement.dataset.offers;
      keep(KEPT.line, "closed");
    });
}

/** After a change of the language the page shows in one go: at its place, with its fonts and with the pictures in sight. Until then the browser leaves the
    page before it on the screen. Called once everything stands. */
export async function arrive() {
  const { dataset } = document.documentElement;
  if (!("switched" in dataset)) return;
  const inSight = (image: HTMLImageElement) => {
    const { top, bottom, width } = image.getBoundingClientRect();
    return width > 0 && bottom > 0 && top < innerHeight && isShown(image);
  };
  const ready = async () => {
    // What follows the scroll moves with the next picture of the page.
    for (let i = 0; i < 2; i++) await frame();
    await Promise.all([document.fonts.ready, unpack($$<HTMLImageElement>("img").filter(inSight))]);
  };
  await Promise.race([ready(), wait(PATIENCE)]);
  delete dataset.switched;
}
