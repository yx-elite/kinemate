// Plays the opening (opening.css) and ends it. It runs in the page's head, before the first picture, so it is written into the page as text and may use
// nothing from outside itself but `OUT` and `END`, which it is given.

/** When the logo leaves for the bar, and when everything stands at the latest, in ms. The styles keep the same clock. */
export const OUT = 1822,
  END = 4288;

export function open(out: number, end: number) {
  const root = document.documentElement,
    /** At a touch the rest plays at three times its speed, and it is over after this time, in ms. */
    hurries = { speed: 3, ms: 260 },
    settles = 240;
  // Somebody who only changed the language saw it a moment ago.
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || root.hidden || "switched" in root.dataset) return;
  root.dataset.opening = root.dataset.moves = "";
  const ends = new AbortController(),
    { signal } = ends;
  // The logo leaves: the film may colour the bar now, and further down only the page itself comes up.
  const leave = () => {
    if (root.dataset.opening !== "") return;
    if (root.toggleAttribute("data-far", scrollY > 40)) delete root.dataset.moves;
    root.dataset.opening = "out";
    dispatchEvent(new Event("scroll"));
  };
  const leaves = setTimeout(leave, out);
  let last = setTimeout(done, end);
  function done() {
    ends.abort();
    clearTimeout(leaves);
    clearTimeout(last);
    leave();
    delete root.dataset.opening;
    root.removeAttribute("data-far");
  }
  const endIn = (ms: number) => {
    clearTimeout(last);
    last = setTimeout(done, ms);
  };
  const hurry = () => {
    ends.abort();
    leave();
    for (const one of document.getAnimations()) {
      if (!(one as CSSAnimation).animationName?.startsWith("open-")) continue;
      one.currentTime = Math.max(Number(one.currentTime), out);
      one.updatePlaybackRate(hurries.speed);
    }
    endIn(hurries.ms);
  };
  for (const touch of ["pointerdown", "keydown", "wheel", "touchmove"]) addEventListener(touch, hurry, { passive: true, capture: true, signal });
  addEventListener("animationend", ({ animationName }) => animationName === "open-brand" && endIn(settles), { signal });
  addEventListener("animationend", ({ animationName }) => {
    if (animationName === "open-slide") delete root.dataset.moves;
  });
}
