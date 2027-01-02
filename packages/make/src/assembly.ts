import { add, type Matrix, moved, type Vec } from "./matrix.ts";
import { type Box, boxOfBoxes, type Copy, type Part, placedBox, type Resolved } from "./resolve.ts";

// The machine pulled apart, and the order it goes together in. Both come from the plan: every part knows what it sits
// on and which way that one faces there, so it comes off that way.

/** One step of putting it together: the copies of `part` that sit on the same part. `far` is how far they come off, in mm. */
export type AssemblyStep = { part: string; copies: string[]; far: number };
/** `steps` in the order they are done, `reach` the room the parts take when all are apart. */
export type Assembly = { steps: AssemblyStep[]; reach: Box; copies: Copy[] };

const shifted = (box: Box, by: Vec): Box => ({ from: add(box.from, by), to: add(box.to, by) });
/** How far `box` must still go along `out` until it is past `other`, or 0 when they are clear of each other. */
function past(box: Box, other: Box, out: Vec): number {
  if ([0, 1, 2].some((i) => box.to[i]! <= other.from[i]! + 0.01 || other.to[i]! <= box.from[i]! + 0.01)) return 0;
  const i = out.findIndex((x) => Math.abs(x) > 0.9);
  // Out of a slanted face it goes on in small steps.
  return i < 0 ? 5 : out[i]! > 0 ? other.to[i]! - box.from[i]! : box.to[i]! - other.from[i]!;
}

/** Takes the machine apart: each part comes off the one it sits on, just far enough to be clear of everything put on before. Those in `left`, by their ids, stay where they are on theirs, and take no room and no step. */
export function assemblyOf({ parts: all }: Pick<Resolved, "parts">, left: ReadonlySet<string> = new Set()): Assembly {
  const parts = all.filter(({ id }) => !left.has(id));
  const copies = new Map(all.flatMap((part) => part.copies.map((copy) => [copy.id, copy])));
  const whole = boxOfBoxes(parts.flatMap((part) => part.copies.map((copy) => placedBox(part.box, copy.place))));
  const gap = Math.max(10, 0.05 * Math.max(...whole.to.map((to, i) => to - whole.from[i]!)));
  const offsets = new Map<string, Vec>();
  const standing: Box[] = [];
  const steps: AssemblyStep[] = [];
  const todo = groupsOf(parts, copies);
  while (todo.length > 0) {
    // The plan's order, but nothing before what it sits on.
    const next = todo.findIndex(({ on }) => on.every((id) => id === null || offsets.has(id)));
    const { part, on, own } = todo.splice(Math.max(0, next), 1)[0]!;
    const starts = own.map((copy, k) => shifted(placedBox(part.box, copy.place), offsets.get(on[k] ?? "") ?? [0, 0, 0]));
    let far = 0;
    if (on.some((id) => id !== null)) {
      for (let tries = 0, more = gap; more > 0 && tries < 400; tries += 1) {
        far += more;
        const reached = starts.map((box, k) => shifted(box, add([0, 0, 0], own[k]!.out, far)));
        const needed = Math.max(0, ...reached.flatMap((box, k) => standing.map((other) => past(box, other, own[k]!.out))));
        more = needed > 0 ? needed + gap : 0;
      }
    }
    own.forEach((copy, k) => {
      offsets.set(copy.id, add(offsets.get(on[k] ?? "") ?? [0, 0, 0], copy.out, far));
      standing.push(shifted(starts[k]!, add([0, 0, 0], copy.out, far)));
    });
    if (far > 0) steps.push({ part: part.id, copies: own.map((copy) => copy.id), far });
  }
  return { steps, reach: boxOfBoxes(standing), copies: [...copies.values()] };
}

/** The copies of each part, those on another part in a group of their own. */
function groupsOf(parts: readonly Part[], copies: ReadonlyMap<string, Copy>) {
  return parts.flatMap((part) => {
    const under = new Map<string, Copy[]>();
    for (const copy of part.copies) {
      const key = copies.get(copy.on ?? "")?.part ?? "";
      under.set(key, [...(under.get(key) ?? []), copy]);
    }
    return [...under.values()].map((own) => ({ part, own, on: own.map((copy) => copy.on) }));
  });
}

/** Where each copy stands against its place in the machine when `done` of the steps are done: 0 is all apart, and 2.5 is half way in the third. */
export function apartAt({ steps, copies }: Assembly, done: number): Record<string, Matrix> {
  const left = new Map(steps.flatMap(({ copies: own, far }, k) => own.map((id) => [id, far * (1 - eased(done - k))] as const)));
  const byId = new Map(copies.map((copy) => [copy.id, copy]));
  const found = new Map<string, Vec>();
  const offset = (id: string | null): Vec => {
    const copy = byId.get(id ?? "");
    if (!copy) return [0, 0, 0];
    const known = found.get(copy.id) ?? add(offset(copy.on), copy.out, left.get(copy.id) ?? 0);
    found.set(copy.id, known);
    return known;
  };
  return Object.fromEntries(copies.map(({ id }) => [id, moved(offset(id))]));
}
/** Quick at first, then a soft stop. */
const eased = (part: number) => 1 - (1 - Math.min(1, Math.max(0, part))) ** 3;
