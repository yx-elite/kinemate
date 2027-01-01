// Changes from one of some pictures in the same place to another. The next one comes softly over the old one, which stays whole under it, so the machine
// never grows pale on the way. It comes only once it is loaded and unpacked: until then the old one stays. Whoever asks for one after another gets the
// newest next, and what is still coming hurries.
import { $$ } from "../../shared/dom.ts";
import { isShown, SOFT, unpack } from "../../shared/look/theme.ts";
import { calm } from "../../shared/window.ts";

/** How long a picture takes to come, in ms, and how much faster when another one waits. */
const COMES = 450,
  HURRIES = 4;

/** `comes` hears which one comes, in the same moment as it does. */
export function changing(pictures: HTMLElement[], comes: (next: number) => void) {
  let now = 0,
    want = 0,
    fade: Animation | undefined,
    changes: Promise<void> | undefined;
  async function change() {
    while (want !== now) {
      const next = want,
        was = now;
      await unpack($$<HTMLImageElement>("img", pictures[next]).filter(isShown));
      if (next !== want) continue;
      pictures.forEach((one, i) => {
        one.toggleAttribute("data-was", i === was);
        one.toggleAttribute("data-on", i === next);
      });
      now = next;
      comes(next);
      if (calm) continue;
      fade = pictures[next].animate({ opacity: [0, 1] }, { ...SOFT, fill: "none", duration: COMES });
      await fade.finished;
      fade = undefined;
    }
    changes = undefined;
  }
  return {
    get now() {
      return now;
    },
    /** Goes to picture `next`, and is done once it stands. */
    to(next: number) {
      want = next;
      if (want !== now) fade?.updatePlaybackRate(HURRIES);
      // It stands there already. A change with nothing to do would end before it is kept here, and hold up each later one.
      else if (!changes) return Promise.resolve();
      return (changes ??= change());
    },
  };
}
