// A title comes up out of its line, word by word, with the scroll. So it is whole when its section stands, however fast somebody gets there.
import "./title-up.css";
import { h } from "../dom.ts";
import { clamp } from "../math.ts";
import { calm } from "../window.ts";

/** The pieces that come one by one: words, or in Chinese what stands between two marks. */
const PIECES = { en: /\S+|\s+/g, zh: /[^，。、！？：\s]+[，。、！？：]*|\s+/gu };
/** How much later each word starts than the one before it, in parts of the time one takes. */
const LATE = 0.22;
/** How far under its line a word starts, in hundredths of its height. */
const UNDER = 112;

/** Gives back how to lay the title: 0 is out of sight, 1 is whole. Once up, a word stays. */
export function comesUp(title: HTMLElement): (part: number) => void {
  if (calm) return () => undefined;
  const says = title.textContent,
    pieces = says.match(title.matches(":lang(zh)") ? PIECES.zh : PIECES.en) ?? [],
    words: HTMLElement[] = [];
  // A screen reader hears the whole title, and not its pieces.
  title.setAttribute("aria-label", says);
  title.replaceChildren(
    ...pieces.map((piece) => {
      if (!piece.trim()) return " ";
      const word = h("span", {}, piece);
      words.push(word);
      return h("span", { class: "title-hole", "aria-hidden": "true" }, word);
    }),
  );
  let up = -1;
  const lay = (part: number) => {
    if (part <= up) return;
    up = part;
    words.forEach((word, i) => {
      const own = clamp(part * (1 + LATE * (words.length - 1)) - i * LATE);
      word.style.transform = `translateY(${(UNDER * (1 - own) ** 3).toFixed(1)}%)`;
    });
  };
  lay(0);
  return lay;
}
