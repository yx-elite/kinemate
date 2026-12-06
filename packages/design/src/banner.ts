import { markParts, toSvg, type SvgNode } from "./geometry.ts";
import { markColors, palette } from "./tokens.ts";
import { wordmark } from "./wordmark.ts";

export type BannerTheme = "dark" | "light";

const WIDTH = 1200;
const HEIGHT = 300;
const MARK_SCALE = 1.25;
// The same proportions as the BrandMoment lockup: font size 38/60 and gap 16/60 of the mark.
const FONT_SIZE = (100 * MARK_SCALE * 38) / 60;
const GAP = (100 * MARK_SCALE * 16) / 60;
// The mark's grid lines sit 17 units apart, starting at 16. The paper grid continues them.
const GRID_STEP = 17 * MARK_SCALE;

const wordScale = FONT_SIZE / wordmark.unitsPerEm;
const lockupWidth = 100 * MARK_SCALE + GAP + wordmark.width * wordScale;
const markX = round((WIDTH - lockupWidth) / 2);
const markY = round(HEIGHT / 2 - 50 * MARK_SCALE);
const wordX = round(markX + 100 * MARK_SCALE + GAP);
// Centre the band between the baseline and the top of the tallest letter on the mark.
const baseline = round(HEIGHT / 2 + (wordmark.capHeight * wordScale) / 2);

const STYLE = `
.handles { animation: fade 0.6s 0.3s cubic-bezier(0.37, 0, 0.63, 1) both; }
.curve { stroke-dasharray: 100 120; animation: draw 1s 0.3s cubic-bezier(0.37, 0, 0.63, 1) both; }
.key { transform-box: fill-box; transform-origin: center; animation: pop 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) both; }
.start { animation-delay: 0.2s; }
.end { animation-delay: 1.15s; }
.letter { animation: rise 0.8s cubic-bezier(0.22, 1, 0.36, 1) both; }
@keyframes fade { from { opacity: 0; } }
@keyframes draw { from { stroke-dashoffset: 100; } }
@keyframes pop { from { transform: scale(0); } }
@keyframes rise { from { transform: translateY(${wordmark.unitsPerEm * 0.3}px); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
`;

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function paperGrid(color: string): SvgNode[] {
  const firstX = markX + 16 * MARK_SCALE;
  const firstY = markY + 16 * MARK_SCALE;
  const lines: SvgNode[] = [];
  const stroke = { stroke: color, strokeWidth: 1 };
  for (let x = firstX - Math.ceil(firstX / GRID_STEP) * GRID_STEP; x <= WIDTH; x += GRID_STEP) {
    lines.push({ tag: "line", attrs: { x1: round(x), y1: 0, x2: round(x), y2: HEIGHT, ...stroke } });
  }
  for (let y = firstY - Math.ceil(firstY / GRID_STEP) * GRID_STEP; y <= HEIGHT; y += GRID_STEP) {
    lines.push({ tag: "line", attrs: { x1: 0, y1: round(y), x2: WIDTH, y2: round(y), ...stroke } });
  }
  return lines;
}

/** The README banner: the mark draws on a still paper grid, then the word rises in. Plays once. */
export function bannerSvg(theme: BannerTheme): string {
  const colors = markColors[theme];
  const parts = markParts(colors);
  const card: SvgNode =
    theme === "dark"
      ? { tag: "rect", attrs: { width: WIDTH, height: HEIGHT, rx: 24, fill: colors.background } }
      : {
          tag: "rect",
          attrs: { x: 1, y: 1, width: WIDTH - 2, height: HEIGHT - 2, rx: 23, fill: colors.background, stroke: palette.stone, strokeWidth: 2 },
        };

  const nodes: SvgNode[] = [
    {
      tag: "defs",
      attrs: {},
      children: [
        {
          tag: "radialGradient",
          attrs: { id: "glow" },
          children: [
            { tag: "stop", attrs: { offset: 0.35, stopColor: "#FFFFFF" } },
            { tag: "stop", attrs: { offset: 1, stopColor: "#000000" } },
          ],
        },
        { tag: "mask", attrs: { id: "fade" }, children: [{ tag: "rect", attrs: { width: WIDTH, height: HEIGHT, fill: "url(#glow)" } }] },
      ],
    },
    card,
    { tag: "g", attrs: { mask: "url(#fade)" }, children: paperGrid(colors.grid.color) },
    {
      tag: "g",
      attrs: { transform: `translate(${markX} ${markY}) scale(${MARK_SCALE})` },
      children: [
        { tag: "g", attrs: { class: "handles" }, children: parts.handles },
        ...parts.curve.map((node) => ({ ...node, attrs: { ...node.attrs, pathLength: 100, class: "curve" } })),
        { tag: "g", attrs: { class: "key start" }, children: parts.startKey },
        { tag: "g", attrs: { class: "key end" }, children: parts.endKey },
      ],
    },
    {
      tag: "g",
      attrs: { transform: `translate(${wordX} ${baseline}) scale(${round(wordScale * 10000) / 10000})` },
      // The offset sits on a wrapper, because the animation's transform replaces the letter's own.
      children: wordmark.letters.map((letter, i) => ({
        tag: "g",
        attrs: { transform: `translate(${letter.x} 0)` },
        children: [
          {
            tag: "path",
            attrs: { class: "letter", style: `animation-delay: ${round(1.25 + i * 0.06)}s`, d: letter.d, fill: colors.text },
          },
        ],
      })),
    },
  ];

  return toSvg(nodes, { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, title: "Kinemate", style: STYLE });
}
