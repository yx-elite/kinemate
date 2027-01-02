import type { PlanScrews } from "@kinemate/schema";
import { PINS, rulingOf } from "./catalogue.ts";
import { fitLimits } from "./fits.ts";
import { atOf, type Fastened, type HoleAt, opposite, portsFor, type Seat, type Side, type Spot, TOUCH } from "./hole-ports.ts";
import { add, back, direction, dot, point, type Vec } from "./matrix.ts";
import type { Copy, Hole, Part, Port, Problem, Resolved } from "./resolve.ts";
import { THREADS } from "./stock-shapes.ts";

// Dowel pins give a part its exact place, which screws never do. Two of them: one in a round hole, and one that only keeps the part from
// turning and leaves the way between the two free, by a slot or by its own flats. Two round pins in two round holes would fight each other.

/** From the middle of a pin to the edge of its part, in its own diameters. */
export const PIN_EDGE = { usual: 1.5, least: 1.25 };
/** Reamed deeper than this, in its own diameters, a hole costs care: then it is blind, and its pin has a thread to pull it out by. */
const DEEP = { through: 5, most: 10 };
/** Where the pattern of pins may lie, in mm. Flats leave less way than a slot. Our own. */
const PLACED = { slot: 0.05, diamond: 0.02 };
const HARD = /\b(hardened|HRC|1\.2379|1\.3505|100Cr6|X153)/i;
const mm = (x: number) => String(Number(x.toFixed(1)));

const plain = () => rulingOf("pin");
const pulled = () => rulingOf("pull_pin");
const locating = () => rulingOf("locating_pin");
/** How much longer than wide the slot is, in mm: our own. */
const roomIn = (d: number) => Math.max(1, Math.ceil(d / 2) / 2);
const least = (ranges: Record<string, [number, number]>, d: number) => ranges[d]?.[0] ?? 2 * d;

type Letter = NonNullable<Port["datum"]>["letter"];
const nextLetter = (part: Part, taken: readonly Letter[] = []) => (["A", "B", "C"] as const).find((letter) => !taken.includes(letter) && !part.ports.some(({ datum }) => datum?.letter === letter));
/** The faces the pins of a part are measured from, by their letters: its own, or where it has none the one it lies on the other with. */
function facesOf(part: Part, other: Part, { copy, spot, out }: HoleAt, d: number): { letters: Letter[]; port: Port | null } {
  const letters = [...new Set(part.ports.flatMap(({ datum, hole }) => (datum && !hole ? [datum.letter] : [])))].sort();
  if (letters.length > 0) return { letters, port: null };
  const letter = nextLetter(part);
  if (!letter) return { letters, port: null };
  const facing = direction(back(copy.place), out);
  const along: Vec = Math.abs(facing[0]) > 0.5 ? [0, 1, 0] : [1, 0, 0];
  // Beside the hole, where the room round a pin has nothing but face.
  const at = add(point(back(copy.place), spot), along, 0.75 * d);
  return { letters: [letter], port: { name: `face_${letter.toLowerCase()}`, at, out: facing, along, spots: [at], pattern: null, hole: null, fit: null, datum: { letter, why: `It lies on ${other.name} with this face, and the pins stand square to it` }, controls: [], ra: null } };
}

/** What a pin of this length is on the list. */
const pinItem = (d: number, length: number, pull: boolean) => ({ item: "dowel_pin" as const, with: { d, length, ...(pull && { type: "threaded" }) } });

/** Everything the pins of one entry bring into the two parts. */
export function pinned(entry: PlanScrews, spots: Spot[], through: Side, into: Side, name: string): Fastened {
  const d = entry.pin!;
  const { grip, deep } = spots[0]!;
  const [upper, lower] = [`"${through.part.id}"`, `"${into.part.id}"`];
  if ([through, into].some(({ part }) => part.kind !== "made")) throw new Error("pins need two made parts: a bought one has its own spigot or sleeves");
  if (Math.min(grip, deep) < d) throw new Error(`${grip < deep ? upper : lower} is only ${mm(Math.min(grip, deep))} mm thick there, and a pin of ${d} mm needs ${d} mm in each part`);
  const turned = spots.map((spot) => ({ ...spot, way: spot.way }));
  const second = turned.filter(({ pair }) => pair?.toward && pair.second);
  const first = turned.filter((spot) => !second.includes(spot));
  const aim = (copy: Copy): Vec => second.find((spot) => spot.through.id === copy.id)!.pair!.toward!;
  const square = second.every(({ through: copy, pair }) => direction(back(copy.place), pair!.toward!).some((x) => Math.abs(x) > 0.9999));
  const flats = locating().rows[d];
  const kind = second.length === 0 ? null : (entry.second ?? (flats && (!square || HARD.test(through.part.material ?? "")) ? "diamond" : "slot"));
  const position = { kind: "position" as const, tol: kind === "diamond" ? PLACED.diamond : PLACED.slot, why: "The pins of both parts stand alike, so the part comes back to its place" };
  const [spot] = spots as [Spot, ...Spot[]];
  const faces = new Map([
    [through.part, facesOf(through.part, into.part, { copy: spot.through, spot: spot.at, out: spot.way }, d)],
    [into.part, facesOf(into.part, through.part, { copy: spot.into, spot: spot.at, out: opposite(spot.way) }, d)],
  ]);
  const controls = (part: Part, ...more: Letter[]): Port["controls"] => [{ ...position, to: [...faces.get(part)!.letters, ...more].slice(0, 3) }];
  // The round hole is what the slot is measured from. Where it stands itself matters only on a part with a side to measure from.
  const turnsOn = (own: readonly Port[]): Letter[] => {
    const { letters } = faces.get(through.part)!;
    const letter = nextLetter(through.part, letters);
    if (!letter || own.length !== 1 || own[0]!.spots.length !== 1) return [];
    own[0]!.datum = { letter, why: "The part turns on this pin, so the slot is measured from it" };
    if (letters.length === 1) own[0]!.controls = [{ kind: "perpendicularity", tol: PLACED.diamond, to: letters, why: "So that the part goes onto its pin without jamming" }];
    return [letter];
  };
  const added = [...faces].flatMap(([part, { port }]) => (port ? [{ part: part.id, port }] : []));
  const hole = (wide: number, depth: number | null, long?: number): Hole => ({ d: wide, thread: null, outer: wide, depth, head: null, ...(long && { long }) });
  const fit = (wide: number, zone: string, why: string) => ({ d: wide, zone, why, ...fitLimits(wide, zone) });
  const upperPorts = (own: Spot[], id: string, zone: string, why: string, more: Letter[] = [], long?: number) => (own.length === 0 ? [] : portsFor(id, through, atOf(own, "through").map((one, k) => ({ ...one, out: own[k]!.way })), hole(d, grip <= DEEP.through * d ? null : Math.ceil(reach + 2), long), { fit: fit(d, zone, why), controls: controls(through.part, ...more), ...(long && { along: aim }) }));
  let reach = 0;
  const seat = (own: readonly Spot[], down: number): Seat[] => own.map((spot) => ({ at: add(spot.at, spot.way, down), out: opposite(spot.way), on: spot.into.id, ...(spot.pair?.toward && { along: spot.pair.toward }) }));

  if (kind === "diamond") {
    if (!flats) throw new Error(`there is no flattened pin of ${d} mm: take ${Object.keys(locating().rows).join(", ")} mm, or the slot`);
    if (grip < flats.long - flats.cone + 1) throw new Error(`${upper} is too thin for the head of a locating pin of ${d} mm, ${flats.long} mm: take the slot`);
    if (deep < flats.shankLong + 1) throw new Error(`${lower} is too thin for the shank of a locating pin of ${d} mm, ${flats.shankLong} mm: take the slot`);
    reach = flats.long;
    const way = `Seat of a locating pin, ${locating().zone}`;
    return {
      holes: [...added, ...upperPorts(turned, name, "H7", way), ...portsFor(name, into, atOf(turned, "into"), hole(flats.shank, deep <= DEEP.through * flats.shank ? null : flats.shankLong + 2), { fit: fit(flats.shank, "H7", `Holds the shank of a locating pin, ${locating().shankZone}`), controls: controls(into.part) })],
      screws: [
        ...(first.length > 0 ? [{ item: "locating_pin" as const, with: { type: "round", d }, places: seat(first, 0) }] : []),
        { item: "locating_pin" as const, with: { type: "diamond", d }, places: seat(second, 0) },
      ],
      note: `tight in ${lower}, ${first.length > 0 ? "one round and " : ""}one flattened, its flats towards the other, in round holes H7`,
    };
  }
  // Through, so a punch drives it out from behind, or blind with a pin that has a thread for a puller.
  const open = deep <= (pulled().rows[d] ? DEEP.through : DEEP.most) * d;
  if (!open && !pulled().rows[d]) throw new Error(`a pin of ${d} mm could not be taken out of ${lower}, ${mm(deep)} mm thick there: take one of 6 mm or more, which has a thread to pull it out by`);
  reach = Math.min(grip - 0.5, 2 * d);
  const length = PINS.findLast((one) => one <= reach + Math.min(deep - 0.5, 2.5 * d) + 1e-6);
  const shortest = least(open ? plain().ranges : pulled().ranges, d);
  if (!length || length < shortest) throw new Error(`no pin of a usual length fits, ${shortest} mm at least: ${upper} is ${mm(grip)} mm thick there and ${lower} ${mm(deep)} mm`);
  const down = Math.min(length - d, Math.max(length - reach, 1.5 * d));
  reach = length - down;
  const long = roomIn(d);
  const rounds = upperPorts(first, name, "F7", "Slides on a dowel pin m6");
  const from = second.length > 0 ? turnsOn(rounds.map(({ port }) => port)) : [];
  return {
    holes: [
      ...added,
      ...rounds,
      ...upperPorts(second, `${name}_slot`, "F8", "Keeps the part from turning. Its length leaves the distance of the two pins free", from, long),
      ...portsFor(name, into, atOf(turned, "into"), hole(d, open ? null : Math.ceil(down + 2)), { fit: fit(d, "H7", "Holds a dowel pin m6, pressed in"), controls: controls(into.part) }),
    ],
    screws: [{ ...pinItem(d, length, !open), places: seat(turned, down) }],
    note: `tight in ${lower}${kind ? `, ${first.length > 0 ? "one in a round hole and " : ""}one in a slot ${d} x ${d + long} of ${upper}${first.length > 0 ? " that points at the other" : " that points at what places it"}` : ""}`,
  };
}

/** What gives `one` its place against `other` already, sideways: a spigot in its bore, both with the same fit. Its axis, in the machine. */
export function centredBy(one: Part, copy: Copy, other: Part, under: Copy): { at: Vec; out: Vec } | null {
  for (const [a, place, b, there] of [[one, copy, other, under], [other, under, one, copy]] as const)
    for (const port of a.ports) {
      if (!port.fit || port.hole) continue;
      const [at, out] = [point(place.place, port.at), direction(place.place, port.out)];
      const wide = (d: number) => Math.abs(d - port.fit!.d) < TOUCH;
      const onAxis = (spot: Vec, axis: Vec) => {
        const way = add(point(there.place, spot), at, -1);
        return Math.abs(dot(direction(there.place, axis), out)) > 0.999 && Math.hypot(...add(way, out, -dot(way, out))) < TOUCH;
      };
      const meets = b.blocks.some((block) => block.shape === "round" && (wide(block.d) || wide(block.bore)) && onAxis(block.at, block.axis)) || b.ports.some(({ hole, spots, out: axis }) => hole && !hole.thread && wide(hole.d) && spots.some((spot) => onAxis(spot, axis)));
      if (meets) return { at, out };
    }
  return null;
}

/** The widest tolerance grade that still says a seat is where it is. Our own. */
const EXACT = 8;
const BEARINGS = /bearing|bushing/;
/** What on `copy`, or on anything that is one piece with it, needs its exact place. Null when nothing does. */
function exactOn(machine: Resolved, byId: ReadonlyMap<string, { part: Part; copy: Copy }>, copy: Copy): string | null {
  const { part } = byId.get(copy.id)!;
  // What runs as loosely as an h9 needs no exact place.
  const fitted = part.ports.find(({ fit, hole }) => fit && !hole && Number(/\d+$/.exec(fit.zone)) <= EXACT);
  if (fitted) return `its ${fitted.fit!.d} ${fitted.fit!.zone} seat`;
  if (part.features.some(({ kind }) => kind === "teeth")) return "its teeth";
  for (const { part: other, copy: own } of byId.values()) {
    if (own.on !== copy.id) continue;
    if (own.joint) return `"${other.id}", which moves on it`;
    if (other.kind === "bought" && BEARINGS.test(other.stock?.item ?? "")) return `"${other.id}"`;
    const more = exactOn(machine, byId, own);
    if (more) return more;
  }
  return null;
}

/** Joints of two made parts that need an exact place and have none, and those that are placed twice. */
export function placeFaults(machine: Resolved, screws: readonly PlanScrews[]): Problem[] {
  const byId = new Map(machine.parts.flatMap((part) => part.copies.map((copy) => [copy.id, { part, copy }] as const)));
  const parts = new Map(machine.parts.map((part) => [part.id, part]));
  const idOf = (name: string) => /^[a-z0-9_]+/.exec(name)![0];
  const key = (entry: PlanScrews) => [idOf(entry.through), idOf(entry.into)].sort().join(" ");
  const joints = Map.groupBy(screws.filter(({ bracket, press }) => !bracket && !press), key);
  return [...joints.values()].flatMap((entries): Problem[] => {
    const [a, b] = [entries[0]!.through, entries[0]!.into].map((name) => parts.get(idOf(name)));
    if (!a || !b || a.kind !== "made" || b.kind !== "made") return [];
    // The one that is put on, and the one under it.
    const pair = a.copies.flatMap((copy) => (byId.get(copy.on ?? "")?.part === b ? [{ on: a, copy, under: b, base: byId.get(copy.on!)!.copy }] : []))[0] ?? b.copies.flatMap((copy) => (byId.get(copy.on ?? "")?.part === a ? [{ on: b, copy, under: a, base: byId.get(copy.on!)!.copy }] : []))[0];
    if (!pair || pair.copy.joint) return [];
    const { on, copy, under, base } = pair;
    const may = { rule: "place" as const, parts: [on.id, under.id] };
    const choose = 'If you want it so, say so in `choices`: rule "place", with its reason';
    const pins = entries.filter(({ pin }) => pin);
    const count = pins.reduce((n, entry) => n + (entry.spots?.length ?? entry.n ?? 2), 0);
    const centre = centredBy(on, copy, under, base);
    if (count > 2 || (count === 2 && centre)) return [{ about: pins.at(-1)!.id, text: `"${on.id}" is held in its place on "${under.id}" twice, by ${centre ? "its spigot and two pins" : `${count} pins`}: they fight each other, and it won't go on. ${centre ? "Take `n: 1`" : "Keep one entry with two pins"}. ${choose}`, may }];
    if (count === 1 && !centre) return [{ about: pins[0]!.id, text: `one pin alone lets "${on.id}" turn on "${under.id}": leave \`n\` out for two. ${choose}`, may }];
    const thread = entries.find((entry) => entry.thread)?.thread;
    if (count > 0 || centre || !thread) return [];
    const why = exactOn(machine, byId, copy);
    if (!why) return [];
    const size = Math.min(12, Number(thread.slice(1)));
    return [{ about: on.id, text: `"${on.id}" carries ${why}, and only screws hold it on "${under.id}": in their holes it can stand ${mm(THREADS[thread].clear - THREADS[thread].d)} mm off. Give it its place: { id: "${on.id}_pins", pin: ${size}, through: "${on.id}", into: "${under.id}" }. ${choose}`, may }];
  });
}
