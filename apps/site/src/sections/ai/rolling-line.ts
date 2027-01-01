import { h } from "../../shared/dom.ts";
import { calm } from "../../shared/window.ts";

const TIME: KeyframeAnimationOptions = { duration: 340, easing: "cubic-bezier(.22, 1, .36, 1)", fill: "both" };
const HERE = { transform: "none", opacity: 1 };

/** A line that rolls to its next words, as a whole line, so no letter moves sideways. Gives back what says them. */
export function rollingLine(box: HTMLElement) {
  return (name: string, words: string) => {
    const old = [...box.children],
      line = h("p", {}, h("b", {}, name), words);
    box.append(line);
    for (const one of old) {
      // One that is still on its way out is two lines old.
      if (calm || one.ariaHidden) {
        one.remove();
        continue;
      }
      one.ariaHidden = "true";
      one.animate([HERE, { transform: "translateY(-100%)", opacity: 0 }], TIME).onfinish = () => one.remove();
    }
    if (calm) return;
    const comes = line.animate([{ transform: "translateY(100%)", opacity: 0 }, HERE], TIME);
    comes.onfinish = () => comes.cancel();
  };
}
