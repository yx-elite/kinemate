// Changes the look of the page at once, in one picture. Before it does, all of the next look that is in sight is loaded and unpacked, so nothing comes after.
// It had a fade: the whole page was drawn anew in each of its twenty pictures, and no computer did that in time. A click while it gets ready counts too: the
// page goes to the look that was asked for last.
import { $$, frame, wait } from "../dom.ts";
import { keep, kept, KEPT } from "../kept.ts";
import type { Look } from "./look.ts";

/** A slow line never holds the button: after this time the page changes with what is there. */
const PATIENCE = 3000;
/** A picture is large from this part of the window on. */
const LARGE = 0.1;
/** How something else comes or goes softly, such as a picture over another one. */
export const SOFT: KeyframeAnimationOptions = { easing: "cubic-bezier(.4, 0, .2, 1)", fill: "both" };

const root = () => document.documentElement;
export const lookNow = (): Look => (root().dataset.theme === "dark" ? "dark" : "light");
const other = (look: Look): Look => (look === "dark" ? "light" : "dark");

/** Puts the next look in place, in one picture with all the others. */
type Change = () => void;
/** Gets the next look ready, and gives back how to change to it. */
type Ready = (next: Look) => Promise<Change | void>;
const parts: Ready[] = [];
/** Something with a look of its own that isn't a pair of pictures, such as a clip. */
export const onLook = (ready: Ready) => {
  parts.push(ready);
};

/** Loads and unpacks pictures, so they show at once. One that is missing holds nobody up. */
export const unpack = (images: Iterable<HTMLImageElement>) =>
  Promise.all(
    [...images].map((image) => {
      if (image.loading !== "eager") image.loading = "eager";
      return image.decode().catch(() => undefined);
    }),
  );
export const isShown = (el: Element) => getComputedStyle(el).display !== "none";

/** What the page shows in one look only, where you are on it, and up to so many pixels over and under the window. */
const inSight = (look: Look, beyond: number) =>
  $$(`.on-${look}`).filter((one) => {
    const { top, bottom, width } = one.parentElement!.getBoundingClientRect();
    return width > 0 && bottom > -beyond && top < innerHeight + beyond;
  });
/** Loads and unpacks the pictures of a look in sight, but for a layer this window doesn't show. */
function pictures(look: Look) {
  const near = inSight(look, 200);
  const images = near.flatMap((one) => (one instanceof HTMLImageElement ? [one] : $$<HTMLImageElement>("img", one)));
  return unpack(images.filter(({ parentElement: holder }) => near.includes(holder!) || isShown(holder!)));
}

/** Lays the next look's large pictures over those of now, unseen, and waits until they are drawn. Then the change only has to show them. */
async function draw(next: Look) {
  const over = inSight(next, 0).filter((one) => {
    const { clientWidth, clientHeight } = one.parentElement!;
    return clientWidth * clientHeight > innerWidth * innerHeight * LARGE && getComputedStyle(one).position === "absolute";
  });
  for (const one of over) one.classList.add("on-soon");
  for (let i = 0; i < 2; i++) await frame();
  return () => over.forEach((one) => one.classList.remove("on-soon"));
}
/** Everything of the next look. */
async function ready(next: Look): Promise<[Change, ...(Change | void)[]]> {
  const changes: (Change | void)[] = [];
  const all = parts.map(async (part, i) => {
    changes[i] = await part(next).catch(() => undefined);
  });
  await Promise.race([Promise.all([pictures(next), ...all]), wait(PATIENCE)]);
  return [await draw(next), ...changes];
}

let want: Look = "light",
  busy = false;
/** The look is about to change, and waits for what is loaded. */
export const changes = () => busy;
async function change() {
  if (busy) return;
  busy = true;
  try {
    while (want !== lookNow()) {
      const next = want,
        [drawn, ...others] = await ready(next);
      drawn();
      if (want !== next) continue;
      // What eases by itself, such as the colour of a button under the mouse, would be late.
      root().toggleAttribute("data-switching", true);
      root().dataset.theme = next;
      for (const go of others) go?.();
      for (let i = 0; i < 2; i++) await frame();
      root().toggleAttribute("data-switching", false);
    }
  } finally {
    busy = false;
  }
}
function ask(next: Look) {
  want = next;
  void change();
}

export function startTheme() {
  want = lookNow();
  const system = matchMedia("(prefers-color-scheme: dark)");
  /** Somebody chose the look, so the system no longer decides. */
  let own = !!kept(KEPT.look);
  system.addEventListener("change", () => own || ask(system.matches ? "dark" : "light"));
  for (const button of $$("[data-theme-switch]")) {
    button.addEventListener("click", () => {
      own = true;
      ask(other(busy ? want : lookNow()));
      keep(KEPT.look, want);
    });
    // Pointing at the button already loads the other look.
    for (const near of ["pointerenter", "focus"])
      button.addEventListener(near, () => {
        if (!busy) void pictures(other(lookNow()));
      });
  }
}
