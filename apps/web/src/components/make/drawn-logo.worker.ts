import { DRAWN_MARK, drawMark, drawnMark } from "@kinemate/design/drawn-mark";
import { type MarkTheme, markColors } from "@kinemate/design/tokens";

export type LogoOrder = { canvas?: OffscreenCanvas; theme?: MarkTheme; runs?: boolean };

/** How often a screen is drawn at most, in ms: smooth for lines that grow, and half the work of a fast screen. */
const FRAME_MS = 1000 / 60 - 2;

let pen: OffscreenCanvasRenderingContext2D | null = null;
let mark = drawnMark(markColors.dark);
let frame = 0;
/** How far the round is, and when it was last drawn. It goes on where it stood when it runs again. */
let [at, last] = [0, 0];

function draw(now: number) {
  frame = requestAnimationFrame(draw);
  if (last && now - last < FRAME_MS) return;
  if (last) at = (at + Math.min(100, now - last)) % DRAWN_MARK.round;
  last = now;
  if (pen) drawMark(pen, mark, at, pen.canvas.width);
}

addEventListener("message", ({ data }: MessageEvent<LogoOrder>) => {
  if (data.canvas) pen = data.canvas.getContext("2d");
  if (data.theme) mark = drawnMark(markColors[data.theme]);
  if (data.runs === undefined) return;
  cancelAnimationFrame(frame);
  last = 0;
  if (data.runs) frame = requestAnimationFrame(draw);
});
