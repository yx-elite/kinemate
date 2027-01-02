import { CURVE_D, MARK_UNITS, markParts } from "./geometry.ts";
import type { MarkColors } from "./tokens.ts";

// The mark draws itself, as in a CAD sketch: the first point, its handle, the curve, the second point, its handle, each a thin line. Then
// the lines fill and are the logo. It is drawn on a canvas, so a worker can do it: a busy page never makes it stutter.

type Pen = Pick<OffscreenCanvasRenderingContext2D, "setTransform" | "clearRect" | "beginPath" | "arc" | "stroke" | "fill" | "setLineDash" | "lineDashOffset" | "lineWidth" | "lineCap" | "lineJoin" | "strokeStyle" | "fillStyle" | "globalAlpha" | "globalCompositeOperation" | "save" | "restore" | "translate" | "scale" | "moveTo" | "lineTo">;
type Line = { path: Path2D; long: number; from: number; to: number };

/** One round, in ms: the lines are there and fill, it rests as the logo, fades, and begins again. */
const [FILL, REST, OFF] = [4550, 8000, 8500];
export const DRAWN_MARK = { round: 8900, /** A moment at which it is the whole logo. */ whole: REST } as const;
const THIN = 0.7;
/** How long the slowest line is, on a curve: many short pieces are as good as exact. */
const PIECES = 200;

const clamp = (share: number) => Math.min(1, Math.max(0, share));
const glide = (share: number) => (share < 0.5 ? 4 * share ** 3 : 1 - (2 - 2 * share) ** 3 / 2);
const land = (share: number) => 1 - (1 - share) ** 4;

const cornersOf = (d: string) => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((found) => [Number(found[1]), Number(found[2])] as const);
const between = (spots: readonly (readonly [number, number])[]) => spots.slice(1).reduce((sum, [x, y], k) => sum + Math.hypot(x - spots[k]![0], y - spots[k]![1]), 0);
/** How long a curve of four points is. */
function curveLong(d: string) {
  const points = cornersOf(d);
  const at = (share: number, way: 0 | 1) => [1, 3, 3, 1].reduce((sum, times, k) => sum + times * (1 - share) ** (3 - k) * share ** k * points[k]![way], 0);
  return between(Array.from({ length: PIECES + 1 }, (_, k) => [at(k / PIECES, 0), at(k / PIECES, 1)] as const));
}

/** Everything that is drawn, taken from the one geometry of the logo. Made once: `drawMark` then only moves through it. */
export function drawnMark(colors: MarkColors) {
  const { handles, startKey, endKey, curve } = markParts(colors);
  const number = (node: (typeof handles)[number], name: string) => Number(node.attrs[name]);
  /** One point with its handle: the line to it, its round end, and its key with the hole. `side` is which way the handle goes. */
  const point = ([line, end, key]: readonly [(typeof handles)[number], (typeof handles)[number], typeof startKey]) => {
    const [x, y, r] = [number(line, "x1"), number(line, "y1"), number(end, "r")];
    const side = Math.sign(number(line, "x2") - x);
    return { x, y, r, side, far: number(line, "x2"), wide: number(line, "strokeWidth"), key: String(key[0]!.attrs.d), hole: String(key[1]!.attrs.d), fill: String(key[0]!.attrs.fill), accent: String(end.attrs.fill) };
  };
  const points = [point([handles[0]!, handles[2]!, startKey]), point([handles[1]!, handles[3]!, endKey])];
  const keyLine = ({ key }: (typeof points)[number], from: number, to: number): Line => ({ path: new Path2D(key), long: between([...cornersOf(key), cornersOf(key)[0]!]), from, to });
  const handleLines = ({ x, y, r, side, far }: (typeof points)[number], from: number): Line[] => {
    const line = new Path2D();
    line.moveTo(x + side * r, y);
    line.lineTo(far - side * r, y);
    const round = new Path2D();
    // It goes round from the far side of the line's end to where it began.
    round.arc(far, y, r, side > 0 ? 0 : Math.PI, side > 0 ? 2 * Math.PI : 3 * Math.PI);
    return [
      { path: line, long: Math.abs(far - x) - 2 * r, from, to: from + 350 },
      { path: round, long: 2 * Math.PI * r, from: from + 300, to: from + 750 },
    ];
  };
  const body = new Path2D(CURVE_D);
  const lines = [keyLine(points[0]!, 150, 850), ...handleLines(points[0]!, 800), { path: body, long: curveLong(CURVE_D), from: 1650, to: 2900 }, keyLine(points[1]!, 2950, 3650), ...handleLines(points[1]!, 3600)];
  return { lines, body, colour: colors.curve, wide: Number(curve[0]!.attrs.strokeWidth), points: points.map((one) => ({ ...one, key: new Path2D(one.key), hole: new Path2D(one.hole) })) };
}

/** The mark `ms` after a round began, `size` pixels big. */
export function drawMark(pen: Pen, mark: ReturnType<typeof drawnMark>, ms: number, size: number) {
  const scale = size / MARK_UNITS;
  pen.setTransform(scale, 0, 0, scale, 0, 0);
  pen.clearRect(0, 0, MARK_UNITS, MARK_UNITS);
  const shown = 1 - clamp((ms - REST) / (OFF - REST));
  pen.lineCap = "round";
  pen.lineJoin = "round";
  const filled = (after: number, long: number) => land(clamp((ms - FILL - after) / long));

  /** Draws something round a point, grown to a share of its size. */
  const grown = (x: number, y: number, share: number, draw: () => void) => {
    if (share <= 0) return;
    pen.save();
    pen.translate(x, y);
    pen.scale(share, share);
    pen.translate(-x, -y);
    draw();
    pen.restore();
  };

  if (ms > FILL) {
    pen.setLineDash([]);
    pen.globalAlpha = shown;
    for (const [k, { x, y, r, far, wide, accent }] of mark.points.entries()) {
      const late = k * 210;
      const line = filled(200 + late, 600);
      pen.strokeStyle = accent;
      pen.fillStyle = accent;
      pen.lineWidth = wide * line;
      pen.beginPath();
      if (line > 0) {
        pen.moveTo(x, y);
        pen.lineTo(far, y);
        pen.stroke();
      }
      pen.beginPath();
      pen.arc(far, y, r * filled(260 + late, 600), 0, 2 * Math.PI);
      pen.fill();
    }
    pen.strokeStyle = mark.colour;
    pen.lineWidth = THIN + (mark.wide - THIN) * glide(clamp((ms - FILL) / 850));
    pen.stroke(mark.body);
    for (const [k, { x, y, key, hole, fill }] of mark.points.entries()) {
      const late = k * 210;
      pen.fillStyle = fill;
      grown(x, y, filled(120 + late, 700), () => pen.fill(key));
      // The hole goes through, whatever ground the mark stands on.
      pen.globalCompositeOperation = "destination-out";
      grown(x, y, filled(420 + late, 600), () => pen.fill(hole));
      pen.globalCompositeOperation = "source-over";
    }
  }

  const thin = Math.min(shown, 1 - clamp((ms - FILL - 250) / 600));
  if (thin <= 0) return;
  pen.globalAlpha = thin;
  pen.strokeStyle = mark.colour;
  pen.lineWidth = THIN;
  for (const { path, long, from, to } of mark.lines) {
    const share = glide(clamp((ms - from) / (to - from)));
    if (share <= 0) continue;
    pen.setLineDash([long, long + 2]);
    pen.lineDashOffset = long * (1 - share);
    pen.stroke(path);
  }
}
