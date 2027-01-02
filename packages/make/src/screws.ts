import { IN_NUT } from "./corners.ts";
import { NEEDS, SOFT, WASTE } from "./fasten.ts";
import { add, direction, dot, point, type Vec } from "./matrix.ts";
import type { Copy, Part, Problem, Resolved } from "./resolve.ts";
import { isScrew } from "./stock-screws.ts";

/** Where a screw ends: the copy whose thread holds it, and how far it goes in. */
export type ScrewEnd = { screw: string; into: string | null; engaged: number };

/** `start` is how far in the thread begins, where the hole starts wider. */
type Threaded = { copy: Copy; thread: string; at: Vec; out: Vec; start: number; depth: number; soft: boolean; bought: boolean };

const threadsOf = (part: Part): Threaded[] =>
  part.ports.flatMap(({ hole, spots, out }) => {
    if (!hole?.thread) return [];
    // A thread that goes right through is as long as the part is thick there, at most.
    const thick = Math.abs(dot(out, [part.box.to[0] - part.box.from[0], part.box.to[1] - part.box.from[1], part.box.to[2] - part.box.from[2]]));
    return part.copies.flatMap((copy) => spots.map((spot) => ({ copy, thread: hole.thread!, at: point(copy.place, spot), out: direction(copy.place, out), start: hole.head?.depth ?? 0, depth: hole.depth ?? thick, bought: part.kind === "bought", soft: part.kind === "made" && SOFT.test(part.material ?? "") })));
  });

/** Follows every screw to the thread it ends in. */
export function followScrews(machine: Resolved): { ends: ScrewEnd[]; problems: Problem[] } {
  const threads = machine.parts.flatMap(threadsOf);
  const ends: ScrewEnd[] = [];
  const problems: Problem[] = [];
  for (const part of machine.parts) {
    const bolt = part.stock?.item === "hammer_bolt";
    if (!part.stock || (!bolt && !isScrew(part.stock.item))) continue;
    const set = part.stock.item === "set_screw";
    const { thread, length, d } = part.stock.sizes as { thread: string; length: number; d: number };
    // A hammer head bolt looks out of its slot, and the nut comes on from there.
    const [seat, tip]: [Vec, Vec] = bolt ? [[0, 0, -Number(part.stock.sizes.lip)], [0, 0, 1]] : [[0, 0, 0], [0, 0, -1]];
    for (const copy of part.copies) {
      const head = point(copy.place, seat);
      const way = direction(copy.place, tip);
      const found = threads
        .filter((one) => one.copy.id !== copy.id && Math.abs(dot(one.out, way)) > 0.999)
        .map((one) => {
          const to = add(one.at, head, -1);
          const deep = dot(to, way);
          const off = Math.hypot(...add(to, way, -deep));
          // The thread opens toward the head, or the screw comes in from its far end.
          const [from, till] = dot(one.out, way) < 0 ? [deep + one.start, deep + one.depth] : [deep - one.depth, deep - one.start];
          return { ...one, off, from, till, engaged: Math.min(length, till) - Math.max(0, from) };
        })
        .filter((one) => one.off < 0.05 && one.engaged > 0.01)
        .sort((a, b) => b.engaged - a.engaged);
      const held = found.find((one) => one.thread === thread);
      ends.push({ screw: copy.id, into: held?.copy.id ?? null, engaged: held ? Number(held.engaged.toFixed(2)) : 0 });
      const say = (text: string, open?: true) => problems.push({ about: copy.id, text, ...(open && { open }) });
      if (!held) {
        say(found[0] ? `this ${thread} screw ends in a thread ${found[0].thread} of "${found[0].copy.id}"` : `this ${thread} x ${length} screw ends in no thread: nothing with a thread ${thread} lies on its axis within its length`, found[0] ? undefined : true);
        continue;
      }
      const item = machine.parts.find(({ id }) => id === held.copy.part)?.stock?.item;
      const nut = item === "hex_nut" || item === "flange_nut" || item === "slot_nut";
      // A whole nut holds as much as its screw.
      const need = nut ? (item === "slot_nut" ? IN_NUT * d : held.depth) : Math.min(d * (held.soft ? NEEDS.soft : NEEDS.hard), held.bought ? held.depth - held.start - WASTE : Infinity);
      if (held.engaged < need - 0.01) say(`it goes only ${held.engaged.toFixed(1)} mm into the thread of "${held.copy.id}", and needs ${need.toFixed(1)} mm. Take a longer screw or a deeper thread`);
      // A set screw comes out behind its thread on purpose.
      if (!set && length > held.till + 0.01 && held.copy.part !== part.id && !nut) say(`it is ${(length - held.till).toFixed(1)} mm too long: it would hit the end of the hole in "${held.copy.id}"`);
    }
  }
  return { ends, problems: onceEach(problems) };
}

/** Says the same fault of a part's many copies once. */
function onceEach(problems: readonly Problem[]): Problem[] {
  const groups = new Map<string, { first: Problem; n: number }>();
  for (const problem of problems) {
    const key = `${problem.about.split("#")[0]} ${problem.text.replace(/#\d+/g, "")}`;
    const group = groups.get(key);
    if (group) group.n++;
    else groups.set(key, { first: problem, n: 1 });
  }
  return [...groups.values()].map(({ first, n }) => (n === 1 ? first : { ...first, text: `${first.text} (and ${n - 1} more like it)` }));
}
