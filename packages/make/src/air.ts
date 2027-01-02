import { entriesOf } from "./catalogue.ts";
import { BAR } from "./effort.ts";
import { materialIn } from "./lines.ts";
import { add, back, cross, direction, dot, frame, type Matrix, point, SAME, times, type Vec } from "./matrix.ts";
import { cycleOf, jointsAt, moments } from "./pose.ts";
import { AXIS, type Box, boxOfBoxes, type Choice, type Copy, type Part, placedBox, type Problem, type Resolved } from "./resolve.ts";
import { SECOND } from "./stock.ts";
import { type Fitting, type FittingForm, fittingsFor, tubeOf, turns } from "./stock-air.ts";

// Every air connection of a drive gets its fitting, as its screws get their holes: which one, how big, and which way its tube leaves, so
// that it passes everything in every position of the machine, a spanner gets to it, and the tube has room for its first bend.

type Machine = Pick<Resolved, "parts" | "joints" | "steps" | "holds">;
/** One that was put in. `flow` is what it lets through and `need` what its drive takes, in normal litres a minute. */
export type Aired = { drive: string; copy: string; port: string; part: string; form: FittingForm; tube: number; need: number; flow: number | null };
/** What a machine needs beside them, and is not drawn. */
export type AlsoBuy = { what: "valve" | "regulator" | "tube"; n: number; code?: string; tube?: number };

/** The tube one usually takes for a thread, in mm, when the drive needs no more. */
const USUAL: Record<string, number> = { M5: 4, "G1/8": 6, "G1/4": 8, "G3/8": 10 };
/** A drive goes quicker in the middle of its way than on average. */
export const QUICKER = 1.5;
/** What stands in for one that finds no room, in this order. */
const INSTEAD: readonly FittingForm[] = ["elbow", "straight"];
/** Which ways the tube is tried, in degrees from the one it had best go. */
const WAYS = [0, 90, -90, 180, 45, -45, 135, -135] as const;
/** Our own: how far a spanner's handle reaches, in widths of the nut, and the way a hand needs over what it turns, in mm. */
const [HANDLE, HAND] = [7, 30];
/** In how many directions a spanner is tried. */
const ROUND = 24;
/** What may lie against a fitting without being in its way, in mm. */
const TOUCH = 0.5;
const byId = <T extends { id: string }>(list: readonly T[], id: string) => list.find((one) => one.id === id);

/** The joint that moves what comes out of a drive: the nearest of its second parts, wherever the plan let it sit. */
function movedBy(machine: Machine, part: Part, { place }: Copy): string | null {
  const cycle = cycleOf(machine);
  const far = ({ place: other }: Copy) => Math.hypot(other[3] - place[3], other[7] - place[7], other[11] - place[11]);
  const seconds = machine.parts.filter(({ stock }) => stock && stock.item === SECOND[part.stock!.item]).flatMap(({ copies }) => copies);
  const own = seconds.sort((a, b) => far(a) - far(b))[0];
  return (own && cycle.carrier(own.id, 0)) ?? cycle.carrier(`${part.id}#1`, 0);
}

/** What a drive takes at its quickest, in normal litres a minute, with the whole of its piston. */
function needOf(machine: Machine, part: Part, copy: Copy): number {
  const joint = movedBy(machine, part, copy);
  if (!joint) return 0;
  const quickest = Math.max(0, ...machine.steps.map(({ start, time }) => Math.abs(jointsAt(machine, start + time)[joint]! - jointsAt(machine, start)[joint]!) / time));
  const { bore, torque } = part.stock!.sizes;
  // A turning drive says its torque at 6 bar: the same air by the work it does. mm³ for each degree, or for each mm.
  const each = bore ? (Math.PI * Number(bore) ** 2) / 4 : (Number(torque) * 1000 * Math.PI) / 180 / (BAR / 10);
  return (each * quickest * (BAR + 1) * 60 * QUICKER) / 1e6;
}

/** The slimmest that lets enough through, from the usual tube on, or the widest there is. `tube`: only this one. */
function pick(form: FittingForm, thread: string, need: number, tube: number | null): Fitting | null {
  const all = fittingsFor(form, thread).filter((one) => tube === null || tubeOf(one) === tube);
  const wide = all.filter((one) => tube !== null || tubeOf(one) >= (USUAL[thread] ?? 0));
  const enough = (one: Fitting) => !("flow" in one) || !one.flow || one.flow >= need;
  return wide.find(enough) ?? wide.at(-1) ?? all.at(-1) ?? null;
}

/** A round room a fitting needs, in its own frame. `rest`: only while somebody mounts it. */
type Room = { at: Vec; way: Vec; long: number; r: number; rest?: boolean };
const roomsOf = (one: Fitting, bend: number): Room[] => {
  const up: Vec = [0, 0, 1];
  const turned = turns(one) ? one : null;
  const body: Room = { at: [0, 0, TOUCH], way: up, long: one.high - TOUCH, r: (turned?.body ?? one.wide) / 2 };
  const key: Room[] = "key" in one && one.key ? [{ at: [0, 0, one.high], way: up, long: HAND, r: one.key, rest: true }] : one.form === "flow_control" ? [{ at: [0, 0, one.high], way: up, long: HAND, r: 6, rest: true }] : [];
  if (!("tube" in one)) return [body, ...key];
  const tube: Room = turned ? { at: [turned.reach, 0, turned.axis], way: [1, 0, 0], long: bend + one.tube / 2, r: one.tube / 2 } : { at: [0, 0, one.high], way: up, long: bend + one.tube / 2, r: one.tube / 2 };
  return [body, ...(turned ? [{ at: [0, 0, turned.axis] as Vec, way: [1, 0, 0] as Vec, long: turned.reach, r: one.wide / 2 }] : []), tube, ...key];
};
/** How high a spanner is put on. */
const spannerAt = (one: Fitting) => ("flats" in one ? (one.form === "flow_control" ? one.high - one.flats * 0.6 : one.flats * 0.35) : null);

/** Lines through a round room, close enough that little slips between them. */
function linesIn({ at, way, r }: Room): Vec[] {
  const u: Vec = Math.abs(way[2]) > 0.5 ? [1, 0, 0] : [0, 0, 1];
  const v = cross(way, u);
  return [[0, 1] as const, [r / 2, 6] as const, [r * 0.98, 12] as const].flatMap(([far, n]) => Array.from({ length: n }, (_, k) => add(add(at, u, far * Math.cos((2 * Math.PI * k) / n)), v, far * Math.sin((2 * Math.PI * k) / n))));
}

/** A part that may be in the way, and a place it has against the drive: `into` leads from where the drive rests to its own frame. */
type Near = { copy: string; name: string; part: Part; into: Matrix; box: Box; seconds: number };
/** As far as anything of a fitting, its tube and its spanner reach, in mm. */
const REACH = 120;
const widen = ({ from, to }: Box): Box => ({ from: from.map((x) => x - REACH) as Vec, to: to.map((x) => x + REACH) as Vec });
const meets = (a: Box, b: Box) => [0, 1, 2].every((i) => a.from[i]! < b.to[i]! && b.from[i]! < a.to[i]!);

/** Everything that comes near a drive, in every place it has against it, each place once. */
function passing(machine: Machine, drive: Copy, near: Box, cycle: ReturnType<typeof cycleOf>, at: readonly number[]): Near[] {
  const all = machine.parts.flatMap((part) => part.copies.map((copy) => ({ part, copy })));
  const seen = new Set<string>();
  return at.flatMap((seconds) => {
    const moves = cycle.at(seconds);
    const moveOf = ({ id, on }: Copy) => moves[id] ?? moves[on ?? ""];
    const own = moveOf(drive);
    const from = own && back(own);
    return all.flatMap(({ part, copy }): Near[] => {
      const move = moveOf(copy);
      if (!move && !from && seconds > 0) return [];
      const there = move ? times(move, copy.place) : copy.place;
      const place = from ? times(from, there) : there;
      const box = placedBox(part.box, place);
      const key = `${copy.id} ${place.map((x) => x.toFixed(1)).join()}`;
      if (!meets(box, near) || seen.has(key)) return [];
      seen.add(key);
      return [{ copy: copy.id, name: part.name, part, into: back(place), box, seconds }];
    });
  });
}

/** What may be in a hand's way: the machine at rest, without the guards one takes off or puts on last. */
const atHand = ({ part, seconds }: Pick<Near, "part" | "seconds">) => seconds === 0 && part.colour !== "clear" && part.colour !== "cover";

/** What stands in a fitting's way at `place`, or null. `spanner`: only when somebody mounts or sets it. */
function inWay(one: Fitting, place: Matrix, bend: number, near: readonly Near[]): { by: Near | null; spanner: boolean } | null {
  for (const room of roomsOf(one, bend)) {
    const way = direction(place, room.way);
    const end = add(room.at, room.way, room.long);
    const box = placedBox(boxOfBoxes([room.at, end].map((v) => ({ from: v.map((x) => x - room.r) as Vec, to: v.map((x) => x + room.r) as Vec }))), place);
    const close = near.filter((other) => (!room.rest || atHand(other)) && meets(other.box, box));
    for (const line of close.length > 0 ? linesIn(room) : []) {
      const at = point(place, line);
      const by = close.find(({ part, into }) => materialIn(part, into, at, way).some(([from, to]) => from < room.long - 0.05 && to > 0.05));
      if (by) return { by, spanner: !!room.rest };
    }
  }
  return null;
}

/** Whether a spanner can be put on and turned a twelfth of the way round, then put on again the other way up: its jaw stands at 15 degrees. */
function turnsIn(one: Fitting, place: Matrix, near: readonly Near[]): boolean {
  const high = spannerAt(one);
  if (high === null || !("flats" in one)) return true;
  const from = point(place, [0, 0, high]);
  const far = one.flats * HANDLE;
  const box = placedBox({ from: [-far, -far, high - 1], to: [far, far, high + 1] }, place);
  const close = near.filter((other) => atHand(other) && meets(other.box, box));
  const free = Array.from({ length: ROUND }, (_, k) => {
    const way = direction(place, [Math.cos((2 * Math.PI * k) / ROUND), Math.sin((2 * Math.PI * k) / ROUND), 0]);
    return !close.some((other) => materialIn(other.part, other.into, from, way).some(([a, b]) => a < far && b > one.flats * 0.6));
  });
  return free.some((_, k) => Array.from({ length: ROUND / 12 + 1 }, (_, n) => free[(k + n) % ROUND]).every(Boolean));
}

const wordsFor = (copy: Copy, port: string) => `air connection "${port}" of "${copy.id}"`;

/**
 * Puts a fitting in every air connection. `make` gives the part for an entry, a new one or the one that is there. What finds no room, or is
 * too slim, comes back in words.
 */
export function airThem(machine: Machine, choices: readonly Choice[], make: (entry: Fitting) => Part): { aired: Aired[]; unaired: Problem[]; alsoBuy: AlsoBuy[] } {
  const drives = machine.parts.flatMap((part) => (part.air ? part.copies.map((copy) => ({ part, copy, air: part.air! })) : []));
  const aired: Aired[] = [];
  const unaired: Problem[] = [];
  if (drives.length === 0) return { aired, unaired, alsoBuy: [] };
  const cycle = cycleOf(machine);
  const at = moments(machine);
  const tubes = entriesOf("air_tube");
  const bendOf = (one: Fitting) => tubes.find(({ d }) => d === tubeOf(one))?.bend ?? 4 * tubeOf(one);
  const blocked = (one: Fitting, place: Matrix, near: readonly Near[]) => inWay(one, place, bendOf(one), near) ?? (turnsIn(one, place, near) ? null : { by: null, spanner: true });
  for (const { part: drive, copy, air } of drives) {
    const need = needOf(machine, drive, copy);
    const own = choices.filter(({ rule, parts }) => rule === "fitting" && (parts.length === 0 || parts.includes(drive.id)));
    const asked = air.ports.map((port) => own.find((one) => one.port === port.name) ?? own.find((one) => !one.port));
    const around = passing(machine, copy, widen(placedBox(drive.box, copy.place)), cycle, at);
    const put = air.ports.map((port, k) => {
      const spot = point(copy.place, port.at);
      const [out, away] = [direction(copy.place, AXIS[port.out]), direction(copy.place, AXIS[port.away])];
      const room = widen({ from: spot, to: spot });
      const side = cross(out, away);
      const placeAt = (degrees: number) => frame(spot, out, [0, 1, 2].map((i) => away[i]! * Math.cos((degrees * Math.PI) / 180) + side[i]! * Math.sin((degrees * Math.PI) / 180)) as Vec);
      const size = asked[k]?.size ?? null;
      const forms: readonly FittingForm[] = asked[k]?.use ? [asked[k].use] : [air.usual, ...INSTEAD.filter((form) => form !== air.usual)];
      return { port, k, placeAt, near: around.filter(({ box }) => meets(box, room)), ways: forms.flatMap((form) => pick(form, air.thread, need, tubed(form) ? size : null) ?? []) };
    });
    /** Those of this drive that stand already, as something in the way of the next. */
    const asNear = (one: Fitting, place: Matrix): Near => {
      const made = make(one);
      return { copy: made.id, name: made.name, part: made, into: back(place), box: made.box, seconds: 0 };
    };
    type Set = { one: Fitting; place: Matrix };
    const fits = ({ near, placeAt }: (typeof put)[number], one: Fitting, degrees: number, with_: readonly Set[]): Set | null => {
      const place = placeAt(degrees);
      return blocked(one, place, [...near, ...with_.map((other) => asNear(other.one, other.place))]) ? null : { one, place };
    };
    // All of a drive the same way looks best and is tried first. Then each for itself.
    const together = WAYS.map((degrees) => put.reduce<Set[] | null>((done, slot) => {
      const found = done && slot.ways[0] && fits(slot, slot.ways[0], degrees, done);
      return found ? [...done, found] : null;
    }, [])).find((found) => found);
    const done: Set[] = [];
    for (const slot of put) {
      const { port, k, ways } = slot;
      if (ways.length === 0) {
        unaired.push({ about: drive.id, text: `its ${wordsFor(copy, port.name)} has a thread ${air.thread}, and the catalogue has no ${(asked[k]?.use ?? air.usual).replaceAll("_", " ")}${asked[k]?.size ? ` for a tube of ${asked[k].size} mm` : ""} for it` });
        continue;
      }
      let found = together?.[k] ?? null;
      for (const one of ways) for (const degrees of WAYS) found ??= fits(slot, one, degrees, done);
      if (!found) {
        // The one it had best be stands there all the same, and its fault says what is in the way.
        const ways_ = WAYS.map((degrees) => ({ degrees, why: blocked(ways[0]!, slot.placeAt(degrees), [...slot.near, ...done.map((other) => asNear(other.one, other.place))])! }));
        const best = ways_.find(({ why }) => why.spanner) ?? ways_[0]!;
        const { by, spanner } = best.why;
        found = { one: ways[0]!, place: slot.placeAt(best.degrees) };
        const when = by && by.seconds > 0 ? ` at ${by.seconds.toFixed(1)} s of the cycle` : "";
        unaired.push({
          about: drive.id,
          text: spanner ? `nobody gets a spanner or a hand to its ${wordsFor(copy, port.name)}${by ? `: "${by.copy}" is in the way` : ""}. Leave room, or say in \`choices\` with rule "fitting" why that is no matter, such as because it is screwed in first` : `there is no room for a fitting and its tube in the ${wordsFor(copy, port.name)}, whichever way it turns: "${by?.copy}" is in the way${when}. Turn the drive, or leave about 40 mm beside it`,
          ...(spanner && { may: { rule: "fitting" as const, parts: [drive.id] } }),
        });
      }
      done.push(found);
      const made = make(found.one);
      const placed: Copy = { id: `${made.id}#${made.copies.length + 1}`, part: made.id, place: found.place, on: copy.id, port: "seat", out: direction(found.place, [0, 0, 1]), joint: null };
      made.copies.push(placed);
      for (const joint of machine.joints) if (joint.moves.includes(copy.id)) joint.moves.push(placed.id);
      aired.push({ drive: drive.id, copy: copy.id, port: port.name, part: made.id, form: found.one.form, tube: tubeOf(found.one), need: tubeOf(found.one) ? need : 0, flow: "flow" in found.one ? (found.one.flow ?? null) : null });
    }
  }
  return { aired, unaired, alsoBuy: alsoBuy(machine, aired, tubes) };
}
const tubed = (form: FittingForm) => form !== "plug" && form !== "silencer";

/** One valve for what moves together, one regulator for all, and the tubes. */
function alsoBuy(machine: Machine, aired: readonly Aired[], tubes: readonly { d: number; code: string }[]): AlsoBuy[] {
  const copies = machine.parts.flatMap((part) => part.copies);
  const moved = new Set(aired.filter(({ tube }) => tube > 0).map(({ drive, copy }) => movedBy(machine, byId(machine.parts, drive)!, byId(copies, copy)!) ?? copy));
  if (moved.size === 0) return [];
  const wide = [...new Set(aired.map(({ tube }) => tube))].filter((tube) => tube > 0).sort((a, b) => a - b);
  return [{ what: "valve", n: moved.size }, { what: "regulator", n: 1 }, ...wide.map((tube): AlsoBuy => ({ what: "tube", n: 1, tube, code: tubes.find(({ d }) => d === tube)?.code }))];
}

/** What the fittings of each drive let through against what it takes. */
export const airNeeds = (machine: Pick<Resolved, "aired" | "parts">) =>
  [...new Set(machine.aired.map(({ drive }) => drive))].flatMap((id) => {
    const own = machine.aired.filter(({ drive, flow }) => drive === id && flow !== null);
    const least = own.sort((a, b) => a.flow! - b.flow!)[0];
    return least && least.need > 0 ? [{ drive: byId(machine.parts, id)!, need: least.need, flow: least.flow!, tube: least.tube }] : [];
  });
