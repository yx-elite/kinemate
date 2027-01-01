// The sections of one window. Their title and their stage come and go at different speeds, so the page has some depth. In a narrow window and with less
// motion they simply stand there.
import { $ } from "../dom.ts";
import { clamp, part } from "../math.ts";
import { canPin } from "../window.ts";
import { follow } from "../scroll/follow.ts";
import { moves } from "../scroll/moves.ts";
import { comesUp } from "./title-up.ts";

/** Between which parts of its way in a title comes up: as soon as its place is in the window, so it can be read for most of the way. */
const TITLE = [0.28, 0.46] as const;

/** `draw` hears how far the section came and went. */
export function calmSection(box: HTMLElement, draw: (come: number, go: number) => void = () => undefined) {
  const words = $(".calm-words", box),
    title = comesUp($(".section-title", words));
  moves(words, box, 0.3, -0.16);
  let stands = false;
  const stand = () => {
    if (stands) return;
    stands = true;
    title(1);
    draw(1, 0);
  };
  // At once, so nothing jumps.
  if (!canPin()) stand();
  follow(
    box,
    () => innerHeight,
    ({ come, go, high, tall }) => {
      if (!canPin()) return stand();
      stands = false;
      // The section can be lower than the window: it is whole when its foot stands at the window's foot.
      const whole = clamp(come / Math.min(1, tall / high));
      title(part(whole, ...TITLE));
      draw(whole, go);
    },
  );
}
