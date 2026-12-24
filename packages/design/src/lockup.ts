import { LOCKUP, MARK_UNITS, markNodes, toSvg } from "./geometry.ts";
import { markColors } from "./tokens.ts";
import { wordmark } from "./wordmark.ts";

/** The mark with the name beside it, as one still picture with no ground, for a page that has neither React nor the display font. */
export function lockupSvg(theme: "dark" | "light"): string {
  const colors = markColors[theme];
  const scale = (MARK_UNITS * LOCKUP.fontSize) / wordmark.unitsPerEm;
  const wordX = MARK_UNITS * (1 + LOCKUP.gap);
  // The middle of the capitals stands on the middle of the mark.
  const baseline = MARK_UNITS / 2 + (wordmark.capHeight * scale) / 2;
  const word = wordmark.letters.map(({ x, d }) => ({ tag: "path" as const, attrs: { transform: `translate(${x} 0)`, d, fill: colors.text } }));
  return toSvg([...markNodes(colors), { tag: "g", attrs: { transform: `translate(${wordX.toFixed(2)} ${baseline.toFixed(2)}) scale(${scale.toFixed(5)})` }, children: word }], {
    viewBox: `0 0 ${Math.ceil(wordX + wordmark.width * scale)} ${MARK_UNITS}`,
    title: "Kinemate",
  });
}
