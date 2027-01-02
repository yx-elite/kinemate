// Limits of ISO 286 fits and the general tolerances of ISO 2768-1, in mm. The tables hold micrometres, for the sizes
// over 0, 3, 6, 10, 18, 30, 50, 80, 120, 180 and 250 up to 315 mm, which the tests check against known values.

/** The upper end of each range of sizes. */
const UP_TO = [3, 6, 10, 18, 30, 50, 80, 120, 180, 250, 315];

const IT: Record<number, number[]> = {
  5: [4, 5, 6, 8, 9, 11, 13, 15, 18, 20, 23],
  6: [6, 8, 9, 11, 13, 16, 19, 22, 25, 29, 32],
  7: [10, 12, 15, 18, 21, 25, 30, 35, 40, 46, 52],
  8: [14, 18, 22, 27, 33, 39, 46, 54, 63, 72, 81],
  9: [25, 30, 36, 43, 52, 62, 74, 87, 100, 115, 130],
  10: [40, 48, 58, 70, 84, 100, 120, 140, 160, 185, 210],
  11: [60, 75, 90, 110, 130, 160, 190, 220, 250, 290, 320],
  12: [100, 120, 150, 180, 210, 250, 300, 350, 400, 460, 520],
};

/** How far a shaft's upper limit lies below its size. */
const BELOW: Record<string, number[]> = {
  d: [20, 30, 40, 50, 65, 80, 100, 120, 145, 170, 190],
  e: [14, 20, 25, 32, 40, 50, 60, 72, 85, 100, 110],
  f: [6, 10, 13, 16, 20, 25, 30, 36, 43, 50, 56],
  g: [2, 4, 5, 6, 7, 9, 10, 12, 14, 15, 17],
  h: UP_TO.map(() => 0),
};

/** How far a shaft's lower limit lies above its size. */
const ABOVE: Record<string, number[]> = {
  k: [0, 1, 1, 1, 2, 2, 2, 3, 3, 4, 4],
  m: [2, 4, 6, 7, 8, 9, 11, 13, 15, 17, 20],
  n: [4, 8, 10, 12, 15, 17, 20, 23, 27, 31, 34],
  p: [6, 12, 15, 18, 22, 26, 32, 37, 43, 50, 56],
};

export type Limits = { upper: number; lower: number };

/** The upper and lower deviation of a fit such as H7 or g6 at diameter `d`. Throws in words for one the tables don't have. */
export function fitLimits(d: number, zone: string): Limits {
  const [, letter = "", grade = ""] = /^([A-Za-z]{1,2})(\d{1,2})$/.exec(zone) ?? [];
  const row = UP_TO.findIndex((most) => d <= most);
  const width = IT[Number(grade)]?.[row];
  if (d <= 0 || row < 0) throw new Error(`no ISO 286 limits for ${d} mm here, only up to 315 mm`);
  if (width === undefined) throw new Error(`no ISO 286 grade ${grade} here, only 5 to 12`);
  const mm = (upper: number, lower: number): Limits => ({ upper: upper / 1000 || 0, lower: lower / 1000 || 0 });
  const small = letter.toLowerCase();
  const hole = letter !== small;
  if (small === "js") return mm(width / 2, -width / 2);
  const below = BELOW[small]?.[row];
  if (below !== undefined) return hole ? mm(below + width, below) : mm(-below, -below - width);
  const above = ABOVE[small]?.[row];
  // k has its own row only for the grades people use, 5 to 7. Holes K to P count for grades up to 8, P to 7.
  if (above !== undefined && Number(grade) <= (hole && small !== "p" ? 8 : 7)) {
    if (!hole) return mm(above + width, above);
    const step = d > 3 ? width - (IT[Number(grade) - 1]?.[row] ?? 0) : 0;
    return mm(step - above, step - above - width);
  }
  throw new Error(`no ISO 286 zone ${zone} here`);
}

const GENERAL_UP_TO = [3, 6, 30, 120, 400, 1000, 2000];
const GENERAL: Record<string, number[]> = { f: [0.05, 0.05, 0.1, 0.15, 0.2, 0.3, 0.5], m: [0.1, 0.1, 0.2, 0.3, 0.5, 0.8, 1.2], c: [0.2, 0.3, 0.5, 0.8, 1.2, 2, 3] };

/** The general tolerance, plus and minus, of a length under a note such as "ISO 2768-mK". */
export function generalTolerance(length: number, note: string): number {
  const row = GENERAL_UP_TO.findIndex((most) => Math.abs(length) <= most);
  const found = GENERAL[note.at(-2) ?? ""]?.[row];
  if (found === undefined) throw new Error(`no general tolerance for ${length} mm under ${note}`);
  return found;
}
