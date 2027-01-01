// The drop itself, and its way from the pill in the middle of the window to the round drop in the corner. Scrolling back plays the same way backwards.
import { $, h } from "../../shared/dom.ts";

/** The sizes of the drop and the pill, and how far the drop stands from the side and the foot of the window, in pixels. */
export const DROP = 44,
  PILL = 40,
  GAP = 16;
/** How long the way takes, in ms. */
export const LONG = 560;
const FLUID = "cubic-bezier(.38, .08, .42, .97)";
/** A mouse that turns into an arrow. */
const SIGN = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5.3" y="1.2" width="13.4" height="21.6" rx="6.7" stroke-width="1.4"/><g><path class="corner-stem" d="M12 19V5" vector-effect="non-scaling-stroke" stroke-width="1.8"/></g><path class="corner-head" d="M5.5 11.5 12 5l6.5 6.5" vector-effect="non-scaling-stroke" stroke-width="1.8"/></svg>`;

export function makeDrop(scroll: string) {
  const word = h("span", {}, scroll),
    sign = h("i"),
    button = h("button", { class: "corner glass", type: "button" }, sign, word),
    lay = h("div", { class: "corner-lay" }, button);
  sign.innerHTML = SIGN;
  document.body.append(lay);
  const [mouse, stem, head] = ["rect", "g", ".corner-head"].map((part) => $<SVGElement>(part, sign));
  let way: Animation[] = [];
  const wide = () => Math.ceil(word.offsetWidth) + 53;
  return {
    button,
    lay,
    /** How wide the pill is, and where its left end stands. */
    wide,
    left: () => (document.documentElement.clientWidth - wide()) / 2,
    /** Lays the whole way, from a pill that lies `lies` over the window's foot. */
    lays(lies: number, atEnd: boolean) {
      const pill = wide(),
        left = Math.round(this.left()),
        end = document.documentElement.clientWidth - DROP - GAP,
        at = (x: number, high: number) => `translate3d(${x.toFixed(1)}px, ${-high}px, 0)`,
        along = (share: number) => left + (end - left) * share;
      for (const one of way) one.cancel();
      const play = (el: Element, frames: Keyframe[], easing = "linear") => {
        const one = el.animate(frames, { duration: LONG, easing, fill: "both" });
        one.pause();
        return one;
      };
      way = [
        // On the way it is long and low, as a drop that runs, and it ends round with nothing that swings.
        play(
          button,
          [
            { width: `${pill}px`, height: `${PILL}px`, transform: at(left, lies) },
            { offset: 0.16, width: `${pill * 0.66}px`, height: "38px", transform: at(along(0.1), 16 + (lies - GAP) * 0.78) },
            { offset: 0.5, width: "76px", height: "34px", transform: at(along(0.5), 10 + (lies - GAP) * 0.2) },
            { offset: 0.82, width: "52px", height: "41px", transform: at(along(0.93) - 4, 16) },
            { width: `${DROP}px`, height: `${DROP}px`, transform: at(end, GAP) },
          ],
          FLUID,
        ),
        play(word, [{ opacity: 1 }, { offset: 0.18, opacity: 0 }, { opacity: 0 }]),
        play(sign, [{ left: "12px" }, { offset: 0.5, left: "calc(50% - 12px)" }, { left: "calc(50% - 12px)" }], FLUID),
        play(mouse, [
          { opacity: 1, transform: "none" },
          { offset: 0.35, opacity: 1, transform: "none" },
          { offset: 0.72, opacity: 0, transform: "scale(.7)" },
          { opacity: 0, transform: "scale(.7)" },
        ]),
        play(stem, [
          { transform: "translateY(.6px) scaleY(.22)" },
          { offset: 0.4, transform: "translateY(.6px) scaleY(.22)" },
          { offset: 0.9, transform: "none" },
          { transform: "none" },
        ]),
        play(head, [
          { transform: "scale(0)", opacity: 0 },
          { offset: 0.52, transform: "scale(.1)", opacity: 0 },
          { offset: 0.6, opacity: 1 },
          { transform: "none", opacity: 1 },
        ]),
      ];
      this.stands(atEnd);
    },
    /** It is simply at one of its ends. */
    stands(atEnd: boolean) {
      for (const one of way) {
        // One that came to its end would run again from a new time.
        one.pause();
        one.currentTime = atEnd ? LONG : 0;
      }
    },
    goes(toEnd: boolean) {
      for (const one of way) {
        one.playbackRate = toEnd ? 1 : -1;
        one.play();
      }
    },
  };
}
