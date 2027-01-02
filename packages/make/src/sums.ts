import type { MakePlan } from "@kinemate/schema";
import { airNeeds, QUICKER } from "./air.ts";
import { cylinderSums } from "./cylinder-sums.ts";
import { driveLoads } from "./drive-loads.ts";
import { fitLimits, generalTolerance } from "./fits.ts";
import { profileOf } from "./profiles.ts";
import type { Part, Problem, Resolved } from "./resolve.ts";
import { sizesOf } from "./resolve.ts";
import { gradeOf, sectionOf, STEEL } from "./steel.ts";

/** One line of the sheet of numbers: worked out by this program, never by the AI. */
export type Sum = { id: string; name: string; formula: string; value: number; unit: string; must: string | null; ok: boolean; why: string };

const short = (value: number) => String(Number(value.toPrecision(4)));
const G = 9.81;

/** Keeps a part's worst bend under two thirds of its yield strength. */
const RESERVE = 1.5;

/** What of a beam counts when it bends. A profile brings its own: nobody has to know or guess them. */
function beamOf({ section, e, yield: limit }: MakePlan["bends"][number], sizes: { value(expr: number | string): number }, machine: Resolved): { inertia: number; edge: number; e: number; limit: number; section: string } {
  if ("profile" in section) {
    const part = machine.parts.find(({ id }) => id === section.profile);
    const tube = tubeIn(part);
    if (tube) {
      const { upright, i, w } = pushed(tube, section.push);
      return { inertia: i, edge: i / w, e: STEEL.e, limit: gradeOf(part!.material)?.yield ?? limit ?? 235, section: `I = ${short(i / 1e4)} cm⁴ of ${tube.code}${tube.form === "rectangular" ? ` on its ${upright ? "high" : "flat"} side` : ""}` };
    }
    const { stock } = part ?? {};
    const made = stock?.item === "profile" ? profileOf(stock.sizes.entry) : null;
    if (!made) throw new Error(`"${section.profile}" is no aluminium profile of the plan, and has no steel tube`);
    const [i, w] = section.push === "y" ? [made.ix, made.wx] : [made.iy, made.wy];
    return { inertia: i, edge: i / w, e: made.metal.e, limit: made.metal.yield, section: `I = ${short(i / 1e4)} cm⁴ of ${made.code}` };
  }
  if (!e || !limit) throw new Error("a made beam needs its `e` and `yield`");
  const round = "d" in section ? sizes.value(section.d) : 0;
  const [width, height] = "d" in section ? [0, 0] : [sizes.value(section.width), sizes.value(section.height)];
  return { inertia: round ? (Math.PI * round ** 4) / 64 : (width * height ** 3) / 12, edge: (round || height) / 2, e, limit, section: round ? "I = π·d⁴/64" : "I = b·h³/12" };
}

type TubeIn = NonNullable<Part["blocks"][number]["tube"]>;
/** The longest steel tube of a made part: what carries. */
const tubeIn = (part: Part | undefined): TubeIn | null =>
  part?.kind === "made" ? (part.blocks.flatMap((block) => (block.tube ? [{ tube: block.tube, long: block.shape === "round" ? block.length : Math.max(...block.to.map((x, k) => (x - block.from[k]!) * Math.abs(block.tube!.axis[k]!))) }] : [])).sort((a, b) => b.long - a.long)[0]?.tube ?? null) : null;
/** What of a tube counts when it is pushed along x or y of its part, or along z where it lies along that one. */
function pushed(tube: TubeIn, push: "x" | "y") {
  const { ih, wh, ib, wb } = sectionOf(tube);
  const along = push === "x" ? 0 : 1;
  const way = Math.abs(tube.axis[along]!) > 0.5 ? 2 : along;
  const byWide = Math.abs(tube.wide[way]!) > 0.5;
  return { upright: byWide ? tube.b >= tube.h : tube.h >= tube.b, i: byWide ? ib : ih, w: byWide ? wb : wh, deep: byWide ? tube.b : tube.h, wide: byWide ? tube.h : tube.b };
}

/** What a weld is checked against: EN 1993-1-8, 4.5.3.3, the simple way, where every force counts as if it sheared the throat. */
const GAMMA = 1.25;
/** The weld all round the foot of a tube that stands like a beam held at one end. */
function footWeld(name: string, id: string, part: Part, push: "x" | "y", force: number, length: number): Sum[] {
  const tube = tubeIn(part);
  const grade = gradeOf(part.material);
  if (!tube || !grade || !part.weldment) return [];
  const at = part.blocks.findIndex((block) => block.tube === tube);
  const other = part.weldment.throats[at]!.filter((_, k) => k !== at);
  const given = part.weldment.welds.find(({ of }) => of.includes(at))?.a;
  const a = given ?? Math.min(...other);
  const { deep, wide } = pushed(tube, push);
  // The weld as a line: how long it is, and what it does against bending, for each mm of throat.
  const [line, stiff] = tube.form === "round" ? [Math.PI * deep, (Math.PI * deep ** 2) / 4] : [2 * (deep + wide), deep * wide + deep ** 2 / 3];
  const pull = (RESERVE * Math.hypot((force * length) / stiff, force / line)) / a;
  const allowed = Math.floor(grade.ultimate / (Math.sqrt(3) * grade.beta * GAMMA));
  const thin = a < 3;
  return [{ id, name: `${name}: weld at the foot`, formula: `σ = ${RESERVE}·√((F·L / W)² + (F / l)²) / a`, value: pull, unit: "N/mm²", must: thin ? "on a wall of 3 mm or more, where a weld counts" : `at most ${allowed}`, ok: !thin && pull <= allowed, why: `a = ${short(a)} mm all round ${tube.code}, ${grade.name}, EN 1993-1-8, 4.5.3.3. A load that comes and goes many thousand times is not looked at` }];
}

/** Every sum of the plan with its number, and what does not hold. */
export function workOutSums(plan: MakePlan, machine: Resolved): { sums: Sum[]; problems: Problem[] } {
  const sizes = sizesOf(plan);
  const sums: Sum[] = [];
  const problems: Problem[] = [];
  const take = (about: string, work: () => Sum[], hint = "") => {
    try {
      for (const sum of work()) {
        sums.push(sum);
        if (!sum.ok) problems.push({ about, text: `${sum.name} is ${short(sum.value)} ${sum.unit}, but must be ${sum.must}${hint}` });
      }
    } catch (error) {
      problems.push({ about, text: error instanceof Error ? error.message : String(error) });
    }
  };
  for (const sum of plan.sums) {
    take(sum.id, () => {
      const value = sizes.value(sum.is);
      const least = sum.atLeast === undefined ? undefined : sizes.value(sum.atLeast);
      const most = sum.atMost === undefined ? undefined : sizes.value(sum.atMost);
      const must = [least !== undefined && `at least ${short(least)}`, most !== undefined && `at most ${short(most)}`].filter(Boolean).join(" and ") || null;
      return [{ id: sum.id, name: sum.name, formula: sum.formula, value, unit: sum.unit, must, ok: (least === undefined || value >= least) && (most === undefined || value <= most), why: sum.why }];
    });
  }
  plan.bends.forEach((bend, k) =>
    take(bend.part, () => {
      const [length, force] = [sizes.value(bend.length), sizes.value(bend.force)];
      const { inertia, edge, e, limit, section } = beamOf(bend, sizes, machine);
      const one = bend.held === "one end";
      const bent = (force * length ** 3) / ((one ? 3 : 48) * e * inertia);
      const pull = ((one ? force * length : (force * length) / 4) * edge) / inertia;
      const allowed = limit / RESERVE;
      return [
        { id: `bend_${k}`, name: `${bend.name}: bends`, formula: `f = F·L³ / (${one ? 3 : 48}·E·I), ${section}`, value: bent, unit: "mm", must: `at most ${bend.atMost}`, ok: bent <= bend.atMost, why: `F ${short(force)} N, L ${short(length)} mm` },
        { id: `stress_${k}`, name: `${bend.name}: stress`, formula: `σ = ${one ? "F·L" : "F·L/4"} / W`, value: pull, unit: "N/mm²", must: `at most ${short(allowed)}`, ok: pull <= allowed, why: `Yield ${limit} N/mm² with a reserve of ${RESERVE}` },
        ...(one && "profile" in bend.section ? footWeld(bend.name, `weld_${k}`, machine.parts.find(({ id }) => id === (bend.section as { profile: string }).profile)!, bend.section.push, force, length) : []),
      ];
    }, "profile" in bend.section && tubeIn(machine.parts.find(({ id }) => id === (bend.section as { profile: string }).profile)) ? ". Take a bigger tube or a thicker wall" : "profile" in bend.section ? `. Take ${machine.parts.find(({ id }) => id === (bend.section as { profile: string }).profile)?.stock?.sizes.type === "light" ? "the standard type, " : ""}a bigger profile or a shorter span` : ""),
  );
  for (const part of machine.parts)
    if (part.stock?.sizes.type === "light" && part.stock.item === "profile" && !plan.bends.some(({ section }) => "profile" in section && section.profile === part.id))
      problems.push({ about: part.id, text: "it is of the light type, and nothing says yet what load it must hold: a line of `bends` with its worst load is missing", open: true });
  plan.chains.forEach((chain, k) =>
    take(chain.name, () => {
      let [least, most] = [0, 0];
      const shown = chain.links.map((link) => {
        const size = sizes.value(link.size);
        const given = link.plus !== undefined || link.minus !== undefined;
        const wide = given || link.zone ? 0 : generalTolerance(size, machine.tolerances);
        const { upper, lower } = link.zone ? fitLimits(size, link.zone) : given ? { upper: link.plus ?? 0, lower: -Math.abs(link.minus ?? 0) } : { upper: wide, lower: -wide };
        least += link.way === "+" ? size + lower : -(size + upper);
        most += link.way === "+" ? size + upper : -(size + lower);
        return `${link.way} ${link.name} ${short(size)}${link.zone ?? ` (${upper >= 0 ? "+" : ""}${upper}/${lower})`}`;
      });
      const must = `${chain.atLeast} to ${chain.atMost}`;
      const line = (id: string, name: string, value: number) => ({ id: `chain_${k}_${id}`, name: `${chain.name}: ${name}`, formula: shown.join(" "), value: Number(value.toFixed(4)), unit: "mm", must, ok: value >= chain.atLeast - 1e-9 && value <= chain.atMost + 1e-9, why: chain.why });
      return [line("least", "least", least), line("most", "most", most)];
    }),
  );
  for (const sum of cylinderSums(machine)) {
    sums.push(sum);
    if (!sum.ok) problems.push({ about: sum.id.replace("cylinder_", ""), text: `${sum.name} is ${short(sum.value)} N, but must be ${sum.must}: take a bigger bore, a second cylinder or more time` });
  }
  for (const sum of driveLoads(machine)) {
    sums.push(sum);
    if (!sum.ok) problems.push({ about: sum.id.replace(/^[a-z]+_/, ""), text: `${sum.name} is ${short(sum.value)} ${sum.unit}, but must be ${sum.must}: ${sum.why}. Bring the load nearer, make it lighter, or take a bigger size` });
  }
  for (const { drive, need, flow, tube } of airNeeds(machine)) {
    const ok = need <= flow;
    const name = `${drive.name}: air its fittings let through`;
    sums.push({ id: `air_${drive.id}`, name, formula: `Q = A · v · (p + 1), and ${QUICKER} times it at its quickest`, value: flow, unit: "l/min", must: `at least ${Math.ceil(need)}`, ok, why: `Flow control valves for a tube of ${tube} mm` });
    if (!ok) problems.push({ about: drive.id, text: `its biggest fitting lets ${flow} l/min through, and it needs ${Math.ceil(need)}: give it more time` });
  }
  for (const joint of machine.joints) {
    const drive = machine.parts.find((part) => part.id === joint.drive || joint.drive.startsWith(`${part.id} `));
    const stroke = drive?.stock?.sizes.stroke;
    if (typeof stroke !== "number" || joint.kind !== "slide") continue;
    const way = joint.to - joint.from;
    // These come with a few strokes only.
    const guided = drive!.stock!.item.startsWith("guided_cylinder");
    const ok = guided ? stroke >= way - 0.01 : Math.abs(stroke - way) < 0.01;
    sums.push({ id: `stroke_${joint.id}`, name: `${joint.name}: stroke of its cylinder`, formula: guided ? "stroke ≥ way" : "stroke = way", value: stroke, unit: "mm", must: `${guided ? "at least " : ""}${short(way)}, as far as it goes`, ok, why: guided && stroke > way ? "It comes with a few strokes only: a stop of its own ends its way earlier" : "A cylinder stops at its own ends" });
    if (!ok) problems.push({ about: joint.id, text: `it goes ${short(way)} mm, but its cylinder has a stroke of ${short(stroke)} mm` });
  }
  return { sums, problems };
}

/** What a mass weighs, in N. */
export const weight = (kg: number) => kg * G;
