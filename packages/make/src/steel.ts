import file from "./catalogue/steel.json" with { type: "json" };

// Steel tubes one can buy, and what the program works out from them. In mm and N. The formulas are those of EN 10219-2, annex B.

/** `b` is its side along `wide` and `h` the other one. A round one has both as its diameter. `r` is its outer corner, `ri` the inner one. */
export type Tube = { form: "square" | "rectangular" | "round"; b: number; h: number; t: number; r: number; ri: number; code: string; standard: string | null };
export type Grade = (typeof file.grades)[number];

const SAME = 0.05;
const ROUNDS = file.round.map(({ d, walls }) => ({ b: d, h: d, walls, round: true }));
const FLATS = [...file.square, ...file.rectangular].map((row) => ({ ...row, round: false }));
const near = (a: number, b: number) => Math.abs(a - b) < SAME;

export const STEEL = { density: 7.85e-6, e: 210000 };
/** The usual kind of steel a material's name means, such as S235JR. Null for any other. */
export const gradeOf = (material: string | null): Grade | null => file.grades.find(({ name }) => material?.toUpperCase().includes(name)) ?? null;

/** Any tube by its sizes, one of the list or not. */
export function tubeOf(b: number, h: number, t: number, round = false): Tube {
  const r = round ? b / 2 : t * (t <= 6 ? 2 : t <= 10 ? 2.5 : 3);
  const standard = (round ? ROUNDS : FLATS).some((one) => ((near(one.b, b) && near(one.h, h)) || (near(one.b, h) && near(one.h, b))) && one.walls.some((wall) => near(wall, t))) ? file.standard : null;
  const code = round ? `ø${b} x ${t}` : `${Math.max(b, h)} x ${Math.min(b, h)} x ${t}`;
  return { form: round ? "round" : near(b, h) ? "square" : "rectangular", b, h, t, r, ri: r - t, code, standard };
}

/** Second moment of a solid rectangle with round corners, about the middle line along `b`. */
function solidOf(b: number, h: number, r: number): number {
  const g = (1 - Math.PI / 4) * r * r;
  const arm = h / 2 - ((10 - 3 * Math.PI) / (12 - 3 * Math.PI)) * r;
  const own = (1 / 3 - Math.PI / 16 - 1 / (3 * (12 - 3 * Math.PI))) * r ** 4;
  return (b * h ** 3) / 12 - 4 * (own + g * arm * arm);
}
/** Area in mm², and the second moment in mm⁴ with the modulus in mm³ for a push along `h` and along `b`. */
export function sectionOf({ form, b, h, t, r, ri }: Tube) {
  if (form === "round") {
    const i = (Math.PI * (b ** 4 - (b - 2 * t) ** 4)) / 64;
    return { area: (Math.PI * (b ** 2 - (b - 2 * t) ** 2)) / 4, ih: i, wh: (2 * i) / b, ib: i, wb: (2 * i) / b };
  }
  const about = (wide: number, high: number) => solidOf(wide, high, r) - solidOf(wide - 2 * t, high - 2 * t, ri);
  const [ih, ib] = [about(b, h), about(h, b)];
  return { area: 2 * t * (b + h - 2 * t) - (4 - Math.PI) * (r * r - ri * ri), ih, wh: (2 * ih) / h, ib, wb: (2 * ib) / b };
}

/** Those of the list nearest to a size, for one that isn't on it. */
export function nearTubes(b: number, h: number, t: number, round = false): string[] {
  const [wide, slim] = [Math.max(b, h), Math.min(b, h)];
  return (round ? ROUNDS : FLATS)
    .flatMap((one) => one.walls.map((wall) => ({ one, wall, off: Math.abs(Math.max(one.b, one.h) - wide) + Math.abs(Math.min(one.b, one.h) - slim) + 3 * Math.abs(wall - t) })))
    .sort((x, y) => x.off - y.off)
    .slice(0, 3)
    .map(({ one, wall }) => tubeOf(one.b, one.h, wall, round).code);
}

/** All there are, in a few lines. */
export const tubeList = () => [
  `steel tubes, ${file.standard}, outside size with its walls. Say \`need\` to hear which one holds.`,
  ...(["square", "rectangular", "round"] as const).map((form) => `  ${form}: ${file[form].map((one) => `${"d" in one ? one.d : one.b === one.h ? one.b : `${Math.max(one.b, one.h)}x${Math.min(one.b, one.h)}`} (${one.walls.join(" ")})`).join(", ")}`),
];

/** What a tube is for: `load` in N across its end, or across its middle when it is held at both, `span` its length, and the most it may be wide. */
export type TubeNeed = { load?: number; span?: number; held?: "one end" | "both ends"; size?: string };
const MOST = 6;
const short = (value: number) => String(Number(value.toPrecision(2)));
/** The lightest of S235 that hold, each with what it does under the load. Our own limits: a 500th of its length, and two thirds of its yield. */
export function tubesFor({ load = 0, span = 0, held = "one end", size }: TubeNeed): string[] {
  const one = held === "one end";
  const found = [...FLATS, ...ROUNDS]
    .filter(({ b, h }) => !size || size === `${Math.max(b, h)}x${Math.min(b, h)}` || size === String(b))
    .flatMap(({ b, h, walls, round }) => walls.map((t) => tubeOf(b, h, t, round)))
    .map((tube) => {
      const { area, ih, wh } = sectionOf(tube);
      return { tube, area, sag: (load * span ** 3) / ((one ? 3 : 48) * STEEL.e * ih), pull: (load * span) / (one ? 1 : 4) / wh };
    })
    .filter(({ sag, pull }) => sag <= span / 500 + 1e-9 && pull <= 235 / 1.5)
    .sort((a, b) => a.area - b.area);
  if (found.length === 0) return ["No steel tube of the list does that. Take two, or a shorter span."];
  return found.slice(0, MOST).map(({ tube, area, sag, pull }) => `${tube.code}, ${short(area * 1000 * STEEL.density)} kg/m, corners r ${tube.r}${load && span ? `: bends ${short(sag)} mm with ${short(pull)} N/mm²` : ""}`);
}

/** Whether a flat bar of this section is a usual one. */
export const isFlatBar = (wide: number, thick: number) => file.flats.widths.some((one) => near(one, wide)) && file.flats.thicks.some((one) => near(one, thick));

/** Throat of a fillet weld in mm, from the thinner and the thicker of the two pieces: at 0.7 of the thinner one it holds about as much as that one. More than 6 is for who has a reason. */
export function throatFor(thin: number, thick: number): number {
  const least = Math.max(3, Math.sqrt(thick) - 0.5);
  return Math.min(Math.max(Math.round(Math.max(0.7 * thin, least) * 2) / 2, Math.min(thin, 3)), Math.max(6, Math.ceil(least * 2) / 2), Math.max(2, thin));
}
