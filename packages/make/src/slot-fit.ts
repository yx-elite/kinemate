import { add, back, direction, dot, point, type Vec } from "./matrix.ts";
import { slotOf } from "./catalogue.ts";
import { deepOf, lanes, mouthOf, slotAt } from "./profiles.ts";
import type { Copy, Part, Problem, Resolved } from "./resolve.ts";

// Whether what lies in the slots of aluminium profiles fits them: in the middle of a slot, under its lips, off its floor, and with a way in.

const TOUCH = 0.1;

/** A side of a profile at a place: which copy, how its slots run, and where the middle of each is at that place. */
export type Side = { part: Part; copy: Copy; along: Vec; out: Vec; /** The place, along the profile from its start. */ at: number; length: number; middles: Vec[] };

/** The side of a profile that has `at` on it and looks along `out`, in the machine. */
export function sideAt(part: Part, copy: Copy, at: Vec, out: Vec): Side | null {
  if (part.stock?.item !== "profile") return null;
  const { w, d, length, cell } = part.stock.sizes as { w: number; d: number; length: number; cell: number };
  const into = back(copy.place);
  const [spot, way] = [point(into, at), direction(into, out)];
  const k = Math.abs(way[0]) > 0.999 ? 0 : Math.abs(way[1]) > 0.999 ? 1 : null;
  if (k === null) return null;
  const far = (k === 0 ? w : d) / 2;
  const other = k === 0 ? 1 : 0;
  const wide = other === 0 ? w : d;
  if (Math.abs(spot[k]! * Math.sign(way[k]!) - far) > TOUCH || Math.abs(spot[other]!) > wide / 2 + TOUCH || spot[2] < -TOUCH || spot[2] > length + TOUCH) return null;
  const middles = lanes(wide, cell).map((lane) => {
    const local: Vec = [spot[0], spot[1], spot[2]];
    local[other] = lane;
    return point(copy.place, local);
  });
  return { part, copy, along: direction(copy.place, [0, 0, 1]), out, at: spot[2], length, middles };
}

/** What lies in a slot, as half its width by how deep it is: [depth, half]. */
type Shape = { outline: (readonly [number, number])[]; /** Along the slot, from its middle point: to both sides. */ long: readonly [number, number]; /** It goes in through the mouth and is turned: its length and width then, and its round corners. */ turned?: { long: number; wide: number; r: number } };

const num = (part: Part, name: string) => Number(part.stock!.sizes[name]);

function shapeOf(part: Part): Shape | null {
  const n = (name: string) => num(part, name);
  const [lip, mouth, half] = [n("lip"), n("mouthWide") / 2, n("wide") / 2];
  switch (part.stock?.item) {
    case "slot_nut": {
      const [from, low] = [lip - n("neck"), lip - n("neck") + n("high")];
      const neck = [[from, mouth], [lip, mouth]] as const;
      const long = [n("offset") - n("long") / 2, n("offset") + n("long") / 2] as const;
      return part.stock.sizes.type === "rhombus"
        ? { outline: [...neck, [lip, half], [lip + n("straight"), half], [low, half - n("slope")]], long, turned: { long: n("wide"), wide: n("mouthWide"), r: n("turn") } }
        : { outline: [...neck, [lip, half], [lip + 0.6, half], [low, n("flat") / 2]], long };
    }
    case "hammer_bolt":
      return { outline: [[0, mouth], [lip, mouth], [lip, half], [lip + n("headHigh") - 2, half], [lip + n("headHigh"), half - 2]], long: [-mouth, mouth], turned: { long: n("wide"), wide: n("mouthWide"), r: n("turn") } };
    case "interior_bracket":
      return { outline: [[lip - n("neck"), mouth], [lip, mouth], [lip, half], [lip + n("straight"), half], [lip - n("neck") + n("thick"), n("flat") / 2]], long: [n("wing") - 11, 22] };
    case "profile_fastener": {
      const head = lip + n("thick");
      return { outline: [[0, mouth], [lip, mouth], [lip, half], [head, half], [head, n("head") / 2], [head + n("headHigh") - 2.2, n("head") / 2], [head + n("headHigh"), n("head") / 2 - 2.2]], long: [-n("long") / 2, n("long") / 2] };
    }
    case "gusset":
      return { outline: [[0, n("tongue") / 2], [n("tongueHigh"), n("tongue") / 2]], long: [0, n("leg")] };
    case "angle_bracket":
      return { outline: [[0, 0]], long: [0, n("leg")] };
    default:
      return null;
  }
}

/** Where a part lies on profiles: the middle point of its face on each, the way out of the profile, and the way of the slot. */
function facesOf(part: Part, copy: Copy): { at: Vec; out: Vec; along: Vec }[] {
  const [x, z] = [direction(copy.place, [1, 0, 0]), direction(copy.place, [0, 0, 1])];
  const at = point(copy.place, [0, 0, 0]);
  const off = z.map((v) => -v) as Vec;
  if (part.stock!.item === "profile_fastener") return [{ at, out: off, along: x }];
  return ["gusset", "interior_bracket", "angle_bracket"].includes(part.stock!.item) ? [{ at, out: z, along: x }, { at, out: x, along: z }] : [{ at, out: z, along: x }];
}

const mm = (x: number) => String(Number(x.toFixed(1)));

/** Why a shape doesn't go into the slots of this profile, or doesn't hold there. Null when all is well. */
export function slotFault(part: Part, { code, slot: name }: { code: string; slot: string }): string | null {
  const shape = shapeOf(part);
  const slot = slotOf(name);
  if (!shape) return null;
  const made = part.stock!.sizes.slotWide;
  if (made !== undefined && made !== slot.wide) return `it is made for slots of ${made} mm, and ${code} has slots of ${slot.wide} mm`;
  const { outline, turned } = shape;
  const wideAt = (depth: number) => Math.max(0, ...outline.slice(1).map(([to, b], k) => {
    const [from, a] = outline[k]!;
    if (depth < from - 1e-9 || depth > to + 1e-9) return 0;
    return to - from < 1e-9 ? Math.max(a, b) : a + ((b - a) * (depth - from)) / (to - from);
  }));
  const last = outline.at(-1)![0];
  if (last > deepOf(slot) + 0.01) return `it is ${mm(last)} mm deep under the face, and a slot of ${code} only ${mm(deepOf(slot))} mm`;
  // A little beside each step, so that a lip and a shoulder that touch are no fault.
  const depths = [...outline, ...slot.line].flatMap(([depth]) => [depth - 0.02, depth + 0.02]).filter((depth) => depth >= outline[0]![0] && depth <= last);
  for (const depth of depths) if (wideAt(depth) > slotAt(slot, depth) + 0.01) return `${mm(depth)} mm under the face it is ${mm(2 * wideAt(depth))} mm wide, and a slot of ${code} ${mm(2 * slotAt(slot, depth))} mm`;
  const lip = num(part, "lip");
  if (Number.isFinite(lip) && wideAt(lip + 0.02) < mouthOf(slot) + 1) return `it finds no hold under the lips of ${code}: it is ${mm(2 * wideAt(lip + 0.02))} mm wide there, and the slot is open ${mm(2 * mouthOf(slot))} mm`;
  if (turned) {
    if (turned.wide > 2 * mouthOf(slot)) return `it is ${mm(turned.wide)} mm wide and doesn't go in through the slot, ${mm(2 * mouthOf(slot))} mm`;
    const sweep = turned.r + Math.hypot(turned.long / 2 - turned.r, turned.wide / 2 - turned.r);
    const room = Math.min(...outline.filter(([depth, half]) => depth > lip + 0.01 && half > turned.long / 2 - 0.01).map(([depth]) => slotAt(slot, depth)));
    if (sweep > room) return `it can't be turned in the slot of ${code}: its corners need ${mm(2 * sweep)} mm and there are ${mm(2 * room)} mm`;
  }
  return null;
}

/** Everything that lies in a slot where it can't, or where another thing is already. */
export function slotFaults(machine: Resolved): Problem[] {
  const profiles = machine.parts.filter((part) => part.stock?.item === "profile");
  const problems: Problem[] = [];
  const lying: { id: string; slot: string; from: number; to: number }[] = [];
  const told = new Set<string>();
  const say = (about: string, text: string) => {
    if (told.has(`${about.split("#")[0]} ${text}`)) return;
    told.add(`${about.split("#")[0]} ${text}`);
    problems.push({ about, text });
  };
  for (const part of machine.parts) {
    const shape = part.stock && shapeOf(part);
    if (!shape) continue;
    for (const copy of part.copies)
      for (const { at, out, along } of facesOf(part, copy)) {
        // A little along the slot, so that an end that lies just at a corner is on the right profile.
        const spot = add(at, along, Math.max(0, shape.long[0]) + 1);
        const side = profiles.flatMap((one) => one.copies.flatMap((other) => sideAt(one, other, spot, out) ?? []))[0];
        if (!side) {
          say(copy.id, "it lies on no side of an aluminium profile");
          continue;
        }
        const middle = side.middles.reduce((best, one) => (Math.hypot(...add(one, spot, -1)) < Math.hypot(...add(best, spot, -1)) ? one : best));
        const beside = Math.hypot(...add(middle, spot, -1));
        if (Math.abs(dot(side.along, along)) < 0.999) say(copy.id, `it lies across the slots of "${side.part.id}": turn it by 90 degrees`);
        else if (beside > TOUCH) say(copy.id, `it lies ${mm(beside)} mm beside the middle of the slot of "${side.part.id}"`);
        const fault = slotFault(part, side.part.stock!.sizes as { code: string; slot: string });
        if (fault) say(copy.id, fault);
        if (part.stock!.item !== "slot_nut" && part.stock!.item !== "hammer_bolt") continue;
        const way = Math.sign(dot(side.along, along));
        const zero = dot(add(at, point(side.copy.place, [0, 0, 0]), -1), side.along);
        const [from, to] = shape.long.map((far) => zero + way * far).sort((a, b) => a - b) as [number, number];
        if (from < -TOUCH || to > side.length + TOUCH) say(copy.id, `it stands out of the end of "${side.copy.id}"`);
        const slot = [side.copy.id, ...out.map(Math.round), ...middle.map((v, k) => (Math.abs(side.along[k]!) > 0.5 ? 0 : Math.round(v)))].join();
        const other = lying.find((one) => one.slot === slot && one.from < to - TOUCH && one.to > from + TOUCH);
        if (other) say(copy.id, `it stands in "${other.id}", in the same slot of "${side.copy.id}". Move one of the two`);
        lying.push({ id: copy.id, slot, from, to });
      }
  }
  return problems;
}
