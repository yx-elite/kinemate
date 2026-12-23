/** How round a line turns, at most, and how far left of the step it starts it comes down, in pixels. */
const TURN = 7;
const ASIDE = 11;

/** A line as drawn: its path, its small head, the round where it leaves the first step, and how long it is. */
export type LinkShape = { d: string; head: string; x: number; y: number; waits: boolean; long: number };

/**
 * The line from one step, a bar from `a0` to `a1` on the line at `ya`, to the start `b0` of the step that waits
 * for it, on the line at `yb`: an elbow with round corners that lands on the second bar from the left.
 *
 * - after a wait, it leaves the first bar's end, level, and comes down close to the second one;
 * - with no wait there is no room between the bars, so it drops from the first bar's own edge, `half` px from its middle;
 * - two steps that start `together` are joined on their left, like a bracket.
 */
export function linkShape({ a0, a1, b0, ya, yb, half, together }: { a0: number; a1: number; b0: number; ya: number; yb: number; half: number; together: boolean }): LinkShape {
  const down = Math.sign(yb - ya);
  const turn = Math.min(TURN, Math.abs(yb - ya) / 2);
  const end = b0 - 3.5;
  const head = `M${b0 - 0.5} ${yb}l-5 -3v6Z`;
  /** On the middle of a pixel, so an upright line stays sharp. */
  const sharp = (x: number) => Math.floor(x) + 0.5;
  const land = `V${yb - turn * down}q0 ${turn * down} ${turn} ${turn * down}H${end}`;
  const longFrom = (x: number, left: number) => Math.abs(left - x) + Math.abs(yb - ya) + end - x;
  if (together) {
    const x = sharp(Math.min(a0, b0) - ASIDE);
    return { d: `M${a0} ${ya}H${x + turn}q${-turn} 0 ${-turn} ${turn * down}${land}`, head, x: a0, y: ya, waits: false, long: longFrom(x, a0) };
  }
  if (b0 - a1 > 20) {
    const x = sharp(b0 - ASIDE);
    return { d: `M${a1} ${ya}H${x - turn}q${turn} 0 ${turn} ${turn * down}${land}`, head, x: a1, y: ya, waits: true, long: longFrom(x, a1) };
  }
  const x = sharp(Math.min(b0 - ASIDE, Math.max(a0 + 3, a1 - ASIDE) > b0 - 9 ? (a0 + a1) / 2 : b0 - ASIDE));
  const y = ya + half * down;
  return { d: `M${x} ${y}${land}`, head, x, y, waits: false, long: longFrom(x, x) };
}
