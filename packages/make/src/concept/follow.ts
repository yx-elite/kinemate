import type { ConceptIdea, MakeNeed } from "@kinemate/schema";
import { mechanismOf } from "./mechanism.ts";
import { checkNeeds, type Measured, measuredOf } from "./needs.ts";
import { playOf } from "./stand.ts";

/** What of an idea goes along with a requirement. The room a machine takes doesn't: it has no size of its own, and the page says by how much it is too big. */
const FOLLOWS = ["lift", "carry", "turn", "cycle_time"] as const;
type Follows = (typeof FOLLOWS)[number];
const TRIES = 6;
const tenth = (value: number) => Math.round(value * 10) / 10;
const near = (a: number, b: number) => Math.abs(a - b) <= Math.abs(b) * 0.01 + 1e-6;

const sized = (idea: ConceptIdea, name: string, value: number): ConceptIdea => ({ ...idea, sizes: idea.sizes.map((size) => (size.name === name ? { ...size, value, min: Math.min(size.min, value), max: Math.max(size.max, value) } : size)) });

/**
 * `idea` after the engineer changed `need` to `value`. Its product gets the new weight. A size that held the old value, or that makes the
 * machine do what was asked, gets the new one. `needs` are all of them as they were. What can't go along stays, and then the requirement shows as not kept.
 */
export function followed(idea: ConceptIdea, needs: readonly MakeNeed[], need: MakeNeed, value: number): ConceptIdea {
  if (typeof need.value !== "number" || need.value === value) return idea;
  const { measure } = need;
  if (measure === "load") return loaded(idea, value);
  if (!measure) {
    const same = idea.sizes.filter((size) => size.name === need.id || (size.value === need.value && size.unit === need.unit));
    return same.length === 1 && mechanismOf(idea, { [same[0]!.name]: value }).mechanism ? sized(idea, same[0]!.name, value) : idea;
  }
  return FOLLOWS.includes(measure as Follows) ? reached(idea, needs, need as MakeNeed & { value: number }, measure as Follows, value) : idea;
}

/** The product with another weight. Of several, each keeps its share. */
function loaded(idea: ConceptIdea, value: number): ConceptIdea {
  const { mechanism } = mechanismOf(idea);
  const products = mechanism?.bodies.filter(({ kind }) => kind === "product") ?? [];
  const all = products.reduce((sum, { kg }) => sum + kg, 0);
  const shareOf = (id: string) => (all > 0 ? (products.find((one) => one.id === id)?.kg ?? 0) / all : 1 / products.length);
  return idea.bodies.reduce((now, body) => {
    if (!products.some(({ id }) => id === body.id)) return now;
    const kg = Number((value * shareOf(body.id)).toPrecision(6));
    // A weight that is a size of the idea stays one: its slider shows the same.
    if (typeof body.kg === "string" && now.sizes.some(({ name }) => name === body.kg)) return sized(now, body.kg, kg);
    return { ...now, bodies: now.bodies.map((one) => (one.id === body.id ? { ...one, kg } : one)) };
  }, idea);
}

function measure(idea: ConceptIdea): { does: Measured; blocked: number } | null {
  const { mechanism } = mechanismOf(idea);
  if (!mechanism) return null;
  const play = playOf(mechanism);
  return { does: measuredOf(mechanism, play), blocked: play.blocked.length };
}

/** With the one size that makes the machine go as far, or as fast, as it is asked now. */
function reached(idea: ConceptIdea, needs: readonly MakeNeed[], need: MakeNeed & { value: number }, what: Follows, value: number): ConceptIdea {
  const now = measure(idea);
  const does = now?.does[what];
  if (!now || does === undefined) return idea;
  // It does more than was asked, on purpose: it may stay so.
  if (!near(does, need.value) && checkNeeds([{ ...need, value }], now.does)[0]!.ok) return idea;
  const kept = (found: Measured) => checkNeeds(needs, found).filter((one) => one.ok && one.need.id !== need.id).length;
  const fits: { idea: ConceptIdea; lost: number }[] = [];
  for (const size of [...idea.sizes].sort((a, b) => Number(near(b.value, need.value)) - Number(near(a.value, need.value)))) {
    const found = solved(idea, size, what, does, value);
    if (found && found.blocked <= now.blocked) fits.push({ idea: found.idea, lost: kept(now.does) - kept(found.does) });
    if (fits.at(-1)?.lost === 0) return fits.at(-1)!.idea;
  }
  if (fits.length > 0) return fits.reduce((a, b) => (b.lost < a.lost ? b : a)).idea;
  if (what !== "cycle_time" || does === 0) return idea;
  // No size says how long it takes: every step takes its share.
  const share = Number((value / does).toPrecision(6));
  return { ...idea, cycle: idea.cycle.map((step) => ({ ...step, time: typeof step.time === "number" ? Number((step.time * share).toFixed(3)) : `(${step.time}) * ${share}` })) };
}

/** `size` turned until the idea measures `target`. Null when it has no say in it, or can't get there. */
function solved(idea: ConceptIdea, size: ConceptIdea["sizes"][number], what: Follows, does: number, target: number) {
  let [a, fa] = [size.value, does - target];
  let b = near(size.value, does) ? target : a === 0 ? 1 : a * 1.05;
  for (let k = 0; k < TRIES; k++) {
    const next = sized(idea, size.name, b);
    const found = measure(next);
    const reach = found?.does[what];
    if (!found || reach === undefined) return null;
    if (near(reach, target)) {
      const round = sized(idea, size.name, tenth(b));
      const again = measure(round);
      return again && near(again.does[what]!, target) ? { idea: round, ...again } : { idea: next, ...found };
    }
    const fb = reach - target;
    if (Math.abs(fb - fa) < 1e-9) return null;
    [a, fa, b] = [b, fb, b - (fb * (b - a)) / (fb - fa)];
    if (!Number.isFinite(b) || b * size.value < 0) return null;
  }
  return null;
}
