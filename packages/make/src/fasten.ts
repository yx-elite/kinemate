import type { PlanScrews } from "@kinemate/schema";
import { cornersOf, type Item, nutRoom, slotBolt, slotScrew } from "./corners.ts";
import { materialIn, type Span } from "./lines.ts";
import { add, back, cross, direction, dot, point, type Vec } from "./matrix.ts";
import { atOf, type Fastened, KEY, opposite, portsFor, type Seat, type Side, type Spot, TOUCH } from "./hole-ports.ts";
import { centredBy, PIN_EDGE, pinned } from "./pins.ts";
import { type Box, boxOfBlock, type Copy, Missing, type Part, type Port, placedBox } from "./resolve.ts";
import { sideAt, type Side as Slotted } from "./slot-fit.ts";
import { nameOfSlot, rulingOf, type Slot, slotOf, type Thread, THREAD_NAMES } from "./catalogue.ts";
import { THREADS } from "./stock.ts";
import { nutFor } from "./stock-profile.ts";
import { headOf, HEADS, lengthsOf, type Screw, sinkOf, sunkOf, washersOf } from "./stock-screws.ts";

// Screws and pins that hold two parts together, from "4 x M6 here": where they sit, the holes in both parts, how deep the heads go
// and how long each screw is. Everything a shop needs to know is worked out here, and the checks then look at it as at any other hole.

/** Material that stays round a hole, in mm. */
const EDGE = 2;
/** A screw needs this much thread, in its own diameters: more in aluminium and plastic. */
export const NEEDS = { hard: 1, soft: 1.5 };
/** How much of a bought part's own thread may stay empty when it is shorter than that, in mm. Its maker knows what it holds. */
export const WASTE = 1;
export const SOFT = /\b(AW|Al|aluminium|POM|PE|PA|plastic)\b/i;

type Parts = ReadonlyMap<string, Part>;
type Sizes = { value(expr: number | string): number };
/** `r`: how far a head or its washer reaches on the face. `key`: how far what turns it does, over the face. */
type Room = { r: number; key: number; /** From the middle of a pin to the edge, in its own diameters. */ edge?: number };
/** How a head sits: in a counterbore, in a 90 degree sink, or on the face with its two washers. */
type Sits = "sunk" | "flush" | "standing";

const mm = (x: number) => String(Number(x.toFixed(1)));
const least = (list: readonly number[], from: number) => list.find((length) => length >= from - 1e-6);
const most = (list: readonly number[], to: number) => list.findLast((length) => length <= to + 1e-6);

/** Everything one entry of `screws` brings into the machine. Says why when it can't. */
export function fasten(entry: PlanScrews, parts: Parts, sizes: Sizes): Fastened & { /** What it put in, in words. */ says: string } {
  if (entry.bracket) {
    const [one, other] = [sideOf(entry.through, parts), sideOf(entry.into, parts)];
    const { items, says } = cornersOf({ part: one.part, copies: copiesOf(one) }, { part: other.part, copies: copiesOf(other) }, parts, entry.slot);
    return { holes: [], screws: items, says };
  }
  if (!entry.thread === !entry.pin) throw new Error("name a `thread` for screws, or a `pin` diameter for pins");
  const [through, into] = [sideOf(entry.through, parts), sideOf(entry.into, parts)];
  if (through.part === into.part) throw new Error("`through` and `into` name the same part");
  const { thread } = entry;
  if (entry.press) return pressed(entry, through, into);
  if (!thread) {
    const d = entry.pin!;
    const pins = (edge: number) => put({ ...entry, n: entry.n ?? 2 }, through, into, parts, sizes, { r: Math.min(d, edge * d - EDGE), key: 0, edge }, (group, name) => pinned(entry, group, through, into, name));
    try {
      return pins(PIN_EDGE.usual);
    } catch (error) {
      if (error instanceof Missing) throw error;
      // A narrow plate takes them nearer to its edge. What is wrong is told for the usual way.
      try {
        return pins(PIN_EDGE.least);
      } catch {
        throw error;
      }
    }
  }
  const screwed = () => withScrews(entry, thread, through, into, parts, sizes);
  if (into.part.stock?.item !== "profile") return screwed();
  const bolted = () => put(entry, through, into, parts, sizes, nutRoom(thread), (group, name) => withBolts(group, thread, through, into, name));
  // Two ways to hold on to a slot: where one doesn't fit, the other may.
  const [first, second] = entry.slot === "bolt" ? [bolted, screwed] : [screwed, bolted];
  try {
    return first();
  } catch (error) {
    if (error instanceof Missing) throw error;
    try {
      const other = second();
      return { ...other, says: `${other.says}. Not ${entry.slot === "bolt" ? "with hammer head bolts" : "with slot nuts"}: ${(error as Error).message}` };
    } catch (other) {
      throw entry.slot === "bolt" ? new Error(`${(error as Error).message}. With slot nuts: ${(other as Error).message}`) : error;
    }
  }
}

/** Screws with a head, which goes in where the part takes it. */
function withScrews(entry: PlanScrews, thread: Thread, through: Side, into: Side, parts: Parts, sizes: Sizes): Fastened & { says: string } {
  const head = entry.head ?? "socket";
  const stands = { r: Math.max(washersOf(thread).r, HEADS[head].of(thread).r), key: HEADS[head].of(thread).key };
  const standing = () => put(entry, through, into, parts, sizes, stands, (group, name) => withHead(entry, group, through, into, name, "standing"));
  if (head === "countersunk") return put(entry, through, into, parts, sizes, { r: sinkOf(thread).d / 2, key: 0 }, (group, name) => withHead(entry, group, through, into, name, "flush"));
  if (head !== "socket") return standing();
  // A socket head goes in where the part takes it. Where it can't, it stands, and its washers need more room round it.
  let thin = false;
  try {
    return put(entry, through, into, parts, sizes, { r: sunkOf(thread).d / 2, key: sunkOf(thread).d / 2 }, (group, name) => {
      const stays = through.part.kind === "made" && group[0]!.grip - sunkOf(thread).deep < THREADS[thread].d * 0.5;
      thin ||= stays;
      return withHead(entry, group, through, into, name, stays ? "standing" : "sunk");
    });
  } catch (error) {
    if (error instanceof Missing || through.part.kind !== "made") throw error;
    try {
      return standing();
    } catch (other) {
      throw thin ? other : error;
    }
  }
}

/** Finds the places of an entry, puts in what each group of them needs, and says it. */
function put(entry: PlanScrews, through: Side, into: Side, parts: Parts, sizes: Sizes, room: Room, make: (group: Spot[], name: string) => Fastened): Fastened & { says: string } {
  const spots = spotsOf(entry, through, into, parts, sizes, room);
  const covers = [...new Set(spots.flatMap(({ covered }) => covered ?? []))];
  const groups = new Map<string, Spot[]>();
  for (const spot of spots) {
    const key = `${spot.grip.toFixed(1)} ${spot.deep.toFixed(1)}`;
    groups.set(key, [...(groups.get(key) ?? []), spot]);
  }
  const all = [...groups.values()].map((group, k) => make(group, k === 0 ? entry.id : `${entry.id}_${k + 1}`));
  // Groups of pins in one part are measured from the same face.
  const holes = all.flatMap((one) => one.holes).filter(({ part, port }, k, list) => port.hole || list.findIndex((other) => other.part === part && other.port.name === port.name) === k);
  return { holes, screws: all.flatMap(({ screws }) => screws), says: `${all.map((group) => wordsOf(group, through.part.id, into.part.id)).join("; ")}${covers.length > 0 ? `. They go in before "${covers.join('" and "')}", which covers them` : ""}` };
}

function wordsOf({ holes, screws, note }: Fastened, through: string, into: string): string {
  const { item, with: chosen, places } = screws[0]!;
  const head = headOf(item);
  const pattern = holes[0]?.port.pattern;
  if (item === "dowel_pin" || item === "locating_pin") return `${screws.reduce((n, one) => n + one.places.length, 0)} x ${item === "locating_pin" ? "locating pin DIN 6321" : "dowel pin"} ${chosen.d}${chosen.length ? ` x ${chosen.length}${chosen.type ? " with pull-out thread" : ""}` : ""} between ${through} and ${into}, ${note}`;
  const has = (one: string) => screws.some((screw) => screw.item === one);
  const sits = head === "countersunk" ? "heads countersunk, flush" : head && `${head === "socket" ? "" : `${HEADS[head].says} `}heads ${screws[1]?.item === "washer" ? "on a flat and a spring washer" : head === "socket" && holes.some(({ part, port }) => part === through && port.hole!.head) ? "sunk" : "without washers"}`;
  return [
    has("hammer_bolt") ? `${places.length} hammer head bolts with flanged nuts ${screws[1]!.with.thread} through ${through} into ${into}` : `${places.length} x ${chosen.thread} x ${chosen.length}${has("slot_nut") ? " with slot nuts" : has("hex_nut") ? " with nuts" : ""} through ${through} into ${into}`,
    sits,
    note,
    pattern && (pattern.kind === "circle" ? `on a circle of ${mm(pattern.d)}` : `${pattern.pitch.filter((pitch) => pitch > 0).map(mm).join(" x ")} apart`),
  ]
    .filter(Boolean)
    .join(", ");
}

function sideOf(name: string, parts: Parts): Side {
  const [, id = "", , nth, port] = /^([a-z0-9_]+)(#(\d+))?(?:\.([a-z0-9_]+))?$/.exec(name) ?? [];
  const part = parts.get(id);
  if (!part) throw new Missing(`there is no part "${id}"`);
  const found = port ? part.ports.find((one) => one.name === port) : null;
  if (found === undefined) throw new Missing(`"${id}" has no port "${port}". It has: ${part.ports.map((one) => one.name).join(", ")}`);
  if (nth && !part.copies.some((copy) => copy.id === `${id}#${nth}`)) throw new Missing(`"${id}" has no copy ${nth}`);
  return { part, copy: nth ? `${id}#${nth}` : null, port: found };
}

const copiesOf = (side: Side) => side.part.copies.filter((copy) => !side.copy || copy.id === side.copy);

/** The holes a bought part has at the face, when only one port can be meant: no one has to name it. Some threads start a little way in. */
function holesIn(side: Side, face: { at: Vec; out: Vec }, copy: Copy): Port | null {
  if (side.part.kind !== "bought") return null;
  const fits = side.part.ports.filter((port) => port.hole && Math.abs(dot(direction(copy.place, port.out), face.out)) > 0.999 && Math.abs(dot(add(point(copy.place, port.at), face.at, -1), face.out)) < 10);
  const several = fits.filter((port) => port.spots.length > 1);
  return several.length === 1 ? several[0]! : fits.length === 1 ? fits[0]! : null;
}

type Face = { at: Vec; out: Vec; along: Vec };
/**
 * Where copies of two parts meet: the middle of the place, the way out of the one below, and a way along it. One sits on the other, and a
 * plate that sits on one of two posts lies on the same face of the second too.
 */
function meetingOf(through: Side, into: Side): Face[] {
  const pairs = [[through, into], [into, through]] as const;
  return pairs.flatMap(([upper, lower]) =>
    copiesOf(upper).flatMap((copy) => {
      const host = copiesOf(lower).find((one) => one.id === copy.on);
      const port = host && upper.part.ports.find((one) => one.name === copy.port);
      if (!port) return [];
      const met: Face = { at: point(copy.place, port.at), out: copy.out, along: direction(copy.place, port.along) };
      const far = (one: Port) => Math.hypot(...add(point(host.place, one.at), met.at, -1));
      const seat = lower.part.ports.filter((one) => dot(direction(host.place, one.out), met.out) > 0.999 && Math.abs(dot(add(point(host.place, one.at), met.at, -1), met.out)) < TOUCH).sort((a, b) => far(a) - far(b))[0];
      const others = !seat ? [] : copiesOf(lower).filter((one) => one !== host && one.on !== copy.id).map((one): Face => ({ at: point(one.place, seat.at), out: direction(one.place, seat.out), along: direction(one.place, seat.along) }));
      const only = (side: Side, one: Copy): Side => ({ ...side, copy: one.id });
      return [met, ...others.filter((face) => copiesOf(lower).some((one) => {
        const spot = one !== host && tryAt(face.at, face.out, ...(upper === through ? [only(through, copy), only(into, one)] : [only(through, one), only(into, copy)]) as [Side, Side]);
        return spot && "way" in spot && Math.hypot(...add(spot.at, face.at, -1)) < TOUCH;
      }))];
    }),
  );
}

/** Every screw of an entry, where it stands in the machine. */
function spotsOf(entry: PlanScrews, through: Side, into: Side, parts: Parts, sizes: Sizes, room: Room): Spot[] {
  const named = through.port ? through : into.port ? into : null;
  const faces = named
    ? copiesOf(named).map((copy) => ({ at: point(copy.place, named.port!.at), out: direction(copy.place, named.port!.out), along: direction(copy.place, named.port!.along), copy }))
    : meetingOf(through, into).map((face) => ({ ...face, copy: null }));
  if (faces.length === 0) throw new Error(`"${through.part.id}" and "${into.part.id}" don't sit on each other: name the port of one of them where the screws go, such as "${into.part.id}.${into.part.ports[0]?.name ?? "side"}"`);
  const found: Spot[] = [];
  if (entry.pin && (entry.spots?.length ?? entry.n!) > 2) throw new Error("two pins give a part its place, and a third would fight them");
  for (const face of faces) {
    const across = cross(face.out, face.along);
    const on = ([u, v]: readonly [number, number], at = face.at) => add(add(at, face.along, u), across, v);
    /** The holes a bought part has there already. */
    const ready = () => {
      for (const side of [named, into, through]) {
        if (!side) continue;
        const near = copiesOf(side).flatMap((copy) => {
          const port = side.port ? (side.port.hole ? side.port : null) : holesIn(side, face, copy);
          return port && (side !== named || copy === face.copy) ? [{ copy, port, far: Math.hypot(...add(point(copy.place, port.at), face.at, -1)) }] : [];
        });
        const first = near.sort((a, b) => a.far - b.far)[0];
        if (first) return first.port.spots.map((spot) => point(first.copy.place, spot));
      }
      return null;
    };
    let at: Vec[] | null = null;
    if (entry.spots) at = entry.spots.map(([u, v]) => on([sizes.value(u), sizes.value(v)]));
    else if (entry.circle) {
      if (!entry.n) throw new Error("a `circle` needs `n`, how many there are on it");
      const [d, from] = [sizes.value(entry.circle.d), sizes.value(entry.circle.from ?? 0)];
      at = ring(entry.n, d, from).map((spot) => on(spot));
    } else at = ready() ?? (named?.port && named.port.spots.length > 1 ? named.port.spots.map((spot) => point(face.copy!.place, spot)) : null);
    const more = at ? at.map((spot) => stackAt(spot, face.out, through, into)) : entry.n ? setOut(entry, entry.n, face, through, into, parts, room) : null;
    if (more) found.push(...(entry.pin ? paired(more, through.part, into.part) : more));
    else throw new Error("say how many with `n`, or where with `spots`");
  }
  const own = found.filter((spot, k) => !found.slice(0, k).some((other) => Math.hypot(...add(spot.at, other.at, -1)) < TOUCH));
  if (own.length > 60) throw new Error("these would be more than 60 screws");
  return own;
}

/** Which of two pins holds the part in both ways, and which one only keeps it from turning: always the same one in every copy. One alone looks at the spigot that places the part. */
function paired(spots: Spot[], upper: Part, lower: Part): Spot[] {
  const flat = (way: Vec, out: Vec): Vec => add(way, out, -dot(way, out));
  const unit = (way: Vec) => way.map((x) => x / Math.hypot(...way)) as Vec;
  if (spots.length === 1) {
    const [spot] = spots as [Spot];
    const centre = centredBy(upper, spot.through, lower, spot.into);
    return [{ ...spot, pair: centre ? { second: true, toward: unit(flat(add(centre.at, spot.at, -1), spot.way)) } : { second: false, toward: null } }];
  }
  const own = (spot: Spot) => point(back(spot.through.place), spot.at);
  const [first, second] = spots.toSorted((a, b) => [0, 1, 2].map((k) => own(a)[k]! - own(b)[k]!).find((by) => Math.abs(by) > TOUCH) ?? 0) as [Spot, Spot];
  const toward = unit(flat(add(first.at, second.at, -1), first.way));
  return [{ ...first, pair: { second: false, toward: null } }, { ...second, pair: { second: true, toward } }];
}

const ring = (n: number, d: number, from: number) => Array.from({ length: n }, (_, k) => ((from + (k * 360) / n) * Math.PI) / 180).map((angle): [number, number] => [(d / 2) * Math.cos(angle), (d / 2) * Math.sin(angle)]);

/** What a line through `at` meets: the end of one part's material where the other's begins. */
function stackAt(at: Vec, axis: Vec, through: Side, into: Side): Spot {
  const seen = tryAt(at, axis, through, into);
  if ("way" in seen) return seen;
  const [x, y, z] = at.map(mm);
  throw new Error(`at (${x}, ${y}, ${z}) of the machine ${seen.why}`);
}

/** One screw at a place, or why there can be none. */
function tryAt(at: Vec, axis: Vec, through: Side, into: Side): Spot | { why: string } {
  const spansOf = (side: Side, way: Vec): { copy: Copy; spans: Span[] }[] =>
    copiesOf(side).map((copy) => {
      const spans = materialIn(side.part, back(copy.place), at, way);
      // A bought part may be drawn without the corner its thread is in: its own port then says where it starts.
      const port = side.part.kind === "bought" && holeOn(side.part, copy, at, axis);
      if (!port || !port.hole!.depth) return { copy, spans };
      const face = dot(add(point(copy.place, port.at), at, -1), way);
      const deep = face - dot(direction(copy.place, port.out), way) * port.hole!.depth;
      return { copy, spans: side === into ? [[Math.min(face, deep), Math.max(face, deep)]] : spans };
    });
  let near: { gap: number; way: Vec } | null = null;
  let best: Spot | null = null;
  for (const way of [axis, axis.map((x) => -x) as Vec]) {
    const [over, under] = [spansOf(through, way), spansOf(into, way)];
    for (const a of over)
      for (const b of under)
        for (const [from, to] of a.spans)
          for (const [start, end] of b.spans) {
            const gap = start - to;
            if (Math.abs(gap) < TOUCH) {
              const spot: Spot = { at: add(at, way, to), way, through: a.copy, into: b.copy, grip: to - from, deep: end - start };
              if (!best || Math.abs(to) < dot(add(best.at, at, -1), best.way)) best = spot;
            } else if (to > from && end > to && (!near || Math.abs(gap) < Math.abs(near.gap))) near = { gap, way };
          }
  }
  if (best) return best;
  const [a, b] = [`"${through.part.id}"`, `"${into.part.id}"`];
  if (near) return { why: near.gap > 0 ? `there are ${mm(near.gap)} mm of air between ${a} and ${b}` : `${a} stands ${mm(-near.gap)} mm in ${b}` };
  const missing = [through, into].find((side) => copiesOf(side).every((copy) => materialIn(side.part, back(copy.place), at, axis).length === 0));
  return { why: missing ? `"${missing.part.id}" has no material` : `${a} and ${b} don't lie on each other` };
}

/** How far a point is from a line. */
function off(spot: Vec, at: Vec, axis: Vec): number {
  const way = add(spot, at, -1);
  return Math.hypot(...add(way, axis, -dot(way, axis)));
}

/** The hole a part has on a line already, the nearest to `at`: a shaft has a thread in both ends. */
function holeOn(part: Part, copy: Copy, at: Vec, axis: Vec): Port | undefined {
  const far = (port: Port) => Math.abs(dot(add(point(copy.place, port.at), at, -1), axis));
  return part.ports.filter((port) => port.hole && port.spots.some((spot) => off(point(copy.place, spot), at, axis) < TOUCH) && Math.abs(dot(direction(copy.place, port.out), axis)) > 0.999).sort((a, b) => far(a) - far(b))[0];
}

const AROUND = Array.from({ length: 8 }, (_, k): [number, number] => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)]);
/** Rows and columns for a number of screws, the longer side first. */
const ROWS: Record<number, [number, number]> = { 1: [1, 1], 2: [2, 1], 3: [3, 1], 4: [2, 2], 5: [5, 1], 6: [3, 2], 8: [4, 2], 9: [3, 3], 10: [5, 2], 12: [4, 3] };

/** Sets `n` screws out on the face two parts share: as far apart as it allows, with material round each and the way free for a key. */
function setOut(entry: PlanScrews, n: number, face: { at: Vec; out: Vec; along: Vec }, through: Side, into: Side, parts: Parts, { r, key, edge = PIN_EDGE.usual }: Room): Spot[] {
  const across = cross(face.out, face.along);
  const flat = (spot: Vec): [number, number] => [dot(add(spot, face.at, -1), face.along), dot(add(spot, face.at, -1), across)];
  /** What of a part lies at the face, as a box in it. */
  const near = (side: Side) => {
    const away = (copy: Copy) => Math.hypot(...placedBox(side.part.box, copy.place).from.map((low, k) => Math.max(0, low - face.at[k]!, face.at[k]! - placedBox(side.part.box, copy.place).to[k]!)));
    const own = copiesOf(side).reduce((best, copy) => (away(copy) < away(best) ? copy : best));
    const blocks = side.part.blocks.filter((block) => {
      const box = placedBox(boxOfBlock(block), own.place);
      const [low, high] = ends(box, face.out);
      const height = dot(face.at, face.out);
      return low < height + 0.1 && high > height - 0.1;
    });
    const boxes = blocks.map((block) => placedBox(boxOfBlock(block), own.place));
    const corners = boxes.flatMap((box) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => flat([k & 1 ? box.to[0] : box.from[0], k & 2 ? box.to[1] : box.from[1], k & 4 ? box.to[2] : box.from[2]])));
    return { round: blocks.length > 0 && blocks.every((block) => block.shape === "round"), from: [0, 1].map((k) => Math.min(...corners.map((c) => c[k]!))), to: [0, 1].map((k) => Math.max(...corners.map((c) => c[k]!))) };
  };
  const [a, b] = [near(through), near(into)];
  const [from, to] = [[0, 1].map((k) => Math.max(a.from[k]!, b.from[k]!)), [0, 1].map((k) => Math.min(a.to[k]!, b.to[k]!))];
  const [wide, high] = [to[0]! - from[0]!, to[1]! - from[1]!];
  const middle = [(from[0]! + to[0]!) / 2, (from[1]! + to[1]!) / 2] as const;
  const at = ([u, v]: readonly [number, number]) => add(add(face.at, face.along, middle[0] + u), across, middle[1] + v);
  const slots = slotsAt(into, at([0, 0]), face.out);
  // Nothing of one of them lies at the face: then a gap or an overlap is the fault, and not the room.
  if (wide <= 0 || high <= 0) stackAt(face.at, face.out, through, into);
  let why = "";
  /** First a place whose head a key reaches with everything in place. Else one that is reached before the part over it is there. */
  let early = false;
  const round = r + EDGE - TOUCH;
  const room = (spot: [number, number]): Spot | null => {
    const middle = tryAt(at(spot), face.out, through, into);
    if (!("way" in middle)) return (why ||= middle.why), null;
    for (const [c, s] of AROUND) {
      const beside = tryAt(at([spot[0] + c * round, spot[1] + s * round]), face.out, through, into);
      if (!("way" in beside) || Math.abs(beside.grip - middle.grip) > TOUCH) return (why ||= "the face is too small round each screw"), null;
    }
    const head = add(middle.at, middle.way, -middle.grip);
    const blocked = entry.pin ? null : inTheWay(head, middle.way, [through.part, into.part], parts, Math.max(r, key));
    if (blocked && (!early || blocked === through.part.id || blocked === into.part.id)) return (why ||= `"${blocked}" is in the way of the ${entry.head === "hexagon" ? "spanner" : "key"}`), null;
    return holeNear(middle, through, into, r) ? ((why ||= "other holes are in the way"), null) : { ...middle, ...(blocked && { covered: blocked }) };
  };
  const all = (spots: readonly [number, number][]) => {
    const found = spots.map(room);
    return found.every((spot) => spot !== null) ? found : null;
  };
  const step = 1;
  if (slots) {
    // Along the slots: as many of them as share the screws out evenly, and the middle one when that leaves one over.
    const k = Math.abs(dot(slots.along, face.along)) > 0.5 ? 0 : 1;
    const lines = slots.middles.map((spot) => flat(spot)[1 - k]! - middle[1 - k]!).filter((x) => Math.abs(x) + r + EDGE <= [wide, high][1 - k]! / 2 + TOUCH);
    const used = lines.length > 1 && n % lines.length === 0 ? lines : n % 2 === 0 && lines.length > 2 ? [lines[0]!, lines.at(-1)!] : lines.filter((x) => Math.abs(x) === Math.min(...lines.map(Math.abs))).slice(0, 1);
    const each = n / Math.max(1, used.length);
    const span = [wide, high][k]!;
    for (early of [false, true])
      for (let inset = Math.max(r + EDGE, 6); used.length > 0 && inset < span / 2 + 0.01; inset += step) {
        const pitch = each < 2 ? 0 : tidy((span - 2 * inset) / (each - 1));
        if (each > 1 && pitch < 23) break;
        const found = all(used.flatMap((x) => Array.from({ length: each }, (_, j): [number, number] => (k === 0 ? [(j - (each - 1) / 2) * pitch, x] : [x, (j - (each - 1) / 2) * pitch]))));
        if (found) return found;
      }
    throw new Error(`${n} x ${entry.thread} find no room over the slots of "${into.part.id}": ${used.length === 0 ? `none lies under "${through.part.id}" with room for the head` : why || "a slot nut is 22 mm long"}. Make the part longer along the profile, or move it so that a slot lies under it`);
  }
  if (entry.pin) {
    const found = pinsApart(n, [wide, high], middle, entry.pin, edge, room);
    if (found) return found;
  }
  for (early of entry.pin ? [] : [false, true]) {
    if ((a.round || b.round) && n > 2)
      for (let d = Math.floor(Math.min(wide, high) - 2 * (r + EDGE)); d > 2 * r; d -= step) {
        const found = all(ring(n, d, 180 / n));
        if (found) return found;
      }
    const [long, short] = ROWS[n] ?? [n, 1];
    for (const [nu, nv] of wide >= high ? [[long, short], [short, long]] : [[short, long], [long, short]])
      for (let inset = r + EDGE; inset < Math.max(wide, high) / 2; inset += step) {
        const pitch = (span: number, count: number) => (count < 2 ? 0 : tidy(Math.max(0, span - 2 * inset) / (count - 1)));
        const [pu, pv] = [pitch(wide, nu!), pitch(high, nv!)];
        if ((nu! > 1 && pu < 2 * r + EDGE) || (nv! > 1 && pv < 2 * r + EDGE)) break;
        const found = all(Array.from({ length: n }, (_, k): [number, number] => [((k % nu!) - (nu! - 1) / 2) * pu, (Math.floor(k / nu!) - (nv! - 1) / 2) * pv]));
        if (found) return found;
      }
  }
  throw new Error(`${n} x ${entry.thread ?? `pin ${entry.pin}`} find no room on the face the two share, ${mm(Math.max(0, wide))} x ${mm(Math.max(0, high))} mm${why ? `: ${why}` : ", too small for them"}. Make it bigger, take smaller or fewer ones, or say where with \`spots\``);
}

/**
 * Two pins as far apart as the face allows, side by side along it so that a shop measures them easily, else across its corners, where a slot
 * would lean and a flattened pin is there instead. One alone goes
 * as far as it can from the middle of the place, where the spigot is.
 */
function pinsApart(n: number, [wide, high]: readonly [number, number], middle: readonly [number, number], d: number, edge: number, room: (spot: [number, number]) => Spot | null): Spot[] | null {
  const seen = new Map<string, Spot | null>();
  const at = (u: number, v: number) => {
    const key = `${u} ${v}`;
    if (!seen.has(key)) seen.set(key, room([u, v]));
    return seen.get(key)!;
  };
  /** Distances from the middle line, in steps a shop likes. */
  const steps = (span: number) => {
    const by = span > 60 ? 5 : span > 24 ? 2 : 1;
    return Array.from({ length: Math.floor((span / 2 - d * edge + TOUCH) / by) + 1 }, (_, k) => k * by).filter((x) => x >= 0);
  };
  const [us, vs] = [steps(wide), steps(high)];
  const both = (list: readonly number[]) => list.flatMap((x) => (x === 0 ? [0] : [x, -x]));
  const tries = (list: { spots: [number, number][]; worth: number }[]) => {
    for (const { spots } of list.sort((a, b) => b.worth - a.worth)) {
      const found = spots.map(([u, v]) => at(u, v));
      if (found.every((spot) => spot !== null)) return found;
    }
    return null;
  };
  if (n === 1) return tries(both(us).flatMap((u) => both(vs).map((v) => ({ spots: [[u, v]], worth: Math.hypot(u + middle[0], v + middle[1]) - (u && v ? 0.5 : 0) }))).filter(({ worth }) => worth > 1.5 * d) as { spots: [number, number][]; worth: number }[]);
  const apart = ({ worth }: { worth: number }) => worth > 2.5 * d;
  return (
    tries([...us.flatMap((u) => both(vs).map((v) => ({ spots: [[-u, v], [u, v]] as [number, number][], worth: 2 * u - Math.abs(v) / 100 }))), ...vs.flatMap((v) => both(us).map((u) => ({ spots: [[u, -v], [u, v]] as [number, number][], worth: 2 * v - Math.abs(u) / 100 })))].filter(apart)) ??
    (rulingOf("locating_pin").rows[d] ? tries : () => null)(us.flatMap((u) => both(vs).map((v) => ({ spots: [[-u, -v], [u, v]] as [number, number][], worth: 2 * Math.hypot(u, v) }))).filter(apart))
  );
}

/** The slots at a place, when a part is screwed to the side of an aluminium profile. */
function slotsAt(into: Side, at: Vec, out: Vec): Slotted | null {
  for (const copy of copiesOf(into)) {
    const side = sideAt(into.part, copy, at, out) ?? sideAt(into.part, copy, at, opposite(out));
    if (side) return side;
  }
  return null;
}
/** A distance as a shop likes it: whole 5 mm, or whole ones when it is short. */
const tidy = (x: number) => (x >= 30 ? Math.floor(x / 5) * 5 : Math.floor(x));
const ends = (box: Box, way: Vec): [number, number] => {
  const [a, b] = [dot(box.from, way), dot(box.to, way)];
  return [Math.min(a, b), Math.max(a, b)];
};

/** The part that stands where the key of a screw has to go, straight over its head. */
function inTheWay(head: Vec, way: Vec, own: readonly Part[], parts: Parts, r: number): string | null {
  const beside = cross(way, Math.abs(way[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
  const other = cross(way, beside);
  for (const part of [...own, ...parts.values()]) {
    if (part.kind === "product") continue;
    for (const copy of part.copies) {
      const into = back(copy.place);
      for (const [c, s] of [[0, 0], ...AROUND] as const) {
        const spans = materialIn(part, into, add(add(head, beside, c * r), other, s * r), way);
        if (spans.some(([from, to]) => from < -TOUCH && to > -KEY)) return part.id;
      }
    }
  }
  return null;
}

/** Whether another hole of the two parts lies too near. */
function holeNear({ at, way, through, into }: Spot, over: Side, under: Side, r: number): boolean {
  return ([[over, through], [under, into]] as const).some(([side, copy]) =>
    side.part.ports.some(({ hole, out, spots }) => hole && Math.abs(dot(direction(copy.place, out), way)) > 0.999 && spots.some((spot) => off(point(copy.place, spot), at, way) < r + Math.max(hole.outer, hole.head?.d ?? 0) / 2 + EDGE)),
  );
}

/** Why a washer or a head finds no flat, free place of radius `r` at the end of a hole: `at` on the face, `out` away from it. Null when it does. */
function crowded(part: Part, copy: Copy, at: Vec, out: Vec, r: number, high: number): string | null {
  const into = back(copy.place);
  const beside = cross(out, Math.abs(out[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
  const other = cross(out, beside);
  for (const [c, s] of AROUND) {
    const spans = materialIn(part, into, add(add(at, beside, c * r), other, s * r), out);
    if (spans.some(([from, to]) => from < high && to > TOUCH)) return "its own material stands beside it";
    if (!spans.some(([from, to]) => from < -TOUCH && Math.abs(to) < TOUCH)) return "the face ends there";
  }
  const hole = part.ports.find((port) => port.hole && Math.abs(dot(direction(copy.place, port.out), out)) > 0.999 && port.spots.some((spot) => off(point(copy.place, spot), at, out) > TOUCH && off(point(copy.place, spot), at, out) < r + Math.max(port.hole!.outer, port.hole!.head?.d ?? 0) / 2));
  return hole ? `the holes "${hole.name}" are too near` : null;
}

/** What stands on a face: the flat washer, the spring washer on it, and then the head or the nut. */
function stacked(item: Fastened["screws"][number]["item"], chosen: Record<string, string | number>, seats: readonly Seat[], thread: Thread, washers: boolean): Fastened["screws"] {
  const { flat, high } = washersOf(thread);
  const over = (by: number): Seat[] => seats.map((seat) => ({ ...seat, at: add(seat.at, seat.out, by) }));
  if (!washers) return [{ item, with: chosen, places: over(0) }];
  return [{ item, with: chosen, places: over(high) }, { item: "washer", with: { thread }, places: over(0) }, { item: "spring_washer", with: { thread }, places: over(flat) }];
}

/** The biggest thread whose countersunk head a plate takes. */
const flushIn = (grip: number) => THREAD_NAMES.findLast((thread) => sinkOf(thread).deep <= grip + 1e-6);

/** The hole a part has there already, which takes this thread. Null where a made part gets one. */
function clearIn(through: Side, { at, way, grip, through: copy }: Spot, thread: Thread): Port | null {
  const own = holeOn(through.part, copy, add(at, way, -grip), way);
  const id = `"${through.part.id}"`;
  if (!own && through.part.kind !== "made") throw new Error(`${id} is no made part, and has no holes there`);
  if (own?.hole!.thread) throw new Error(`${id} has a thread ${own.hole!.thread} there, so no screw goes through it: turn \`through\` and \`into\` round`);
  if (own && own.hole!.d < THREADS[thread].d + 0.1) throw new Error(`the holes of ${id} are ${mm(own.hole!.d)} mm wide, too small for ${thread}`);
  return own ?? null;
}

/** Hammer head bolts in the slots of a profile, with a flanged nut outside on the part they hold. */
function withBolts(spots: Spot[], thread: Thread, through: Side, into: Side, name: string): Fastened {
  const { grip } = spots[0]!;
  const { slot, along } = overSlots(spots, into);
  const bolt = slotBolt(thread, grip, slot);
  if (typeof bolt === "string") throw new Error(bolt);
  const own = clearIn(through, spots[0]!, thread);
  if (own?.hole!.head) throw new Error(`the holes of "${through.part.id}" are sunk for screw heads, and a flanged nut doesn't go in`);
  for (const spot of spots) {
    const why = own && crowded(through.part, spot.through, add(spot.at, spot.way, -grip), opposite(spot.way), nutRoom(thread).r, KEY);
    if (why) throw new Error(`no room on "${through.part.id}" for the flanged nut of ${thread}: ${why}`);
  }
  const { clear } = THREADS[thread];
  return {
    holes: own ? [] : portsFor(name, through, atOf(spots, "through", -grip), { d: clear, thread: null, outer: clear, depth: null, head: null }),
    screws: bolt.map(({ item, with: chosen, out }) => ({ item, with: chosen, places: spots.map((spot) => ({ at: add(spot.at, spot.way, -out), out: opposite(spot.way), on: out ? spot.through.id : spot.into.id, along })) })),
  };
}

function withHead(entry: PlanScrews, spots: Spot[], through: Side, into: Side, name: string, sits: Sits): Fastened {
  const thread = entry.thread!;
  const size = THREADS[thread];
  const head = entry.head ?? "socket";
  const { item } = HEADS[head];
  const { way, grip, deep } = spots[0]!;
  const holes: Fastened["holes"] = [];
  const lengths = lengthsOf(item, thread);
  const id = `"${through.part.id}"`;
  // The part the head holds.
  const { d: sunkD, deep: sunkDeep } = sunkOf(thread);
  const sink = sinkOf(thread);
  let down = 0;
  const own = clearIn(through, spots[0]!, thread);
  if (own) {
    down = own.hole!.head?.depth ?? 0;
    if (head === "countersunk") throw new Error(`the holes of ${id} are there already and have no 90 degree sink: leave \`head\` out`);
    if (down && head !== "socket") throw new Error(`the holes of ${id} are sunk for socket heads: leave \`head\` out`);
  } else {
    if (sits === "flush") {
      const other = flushIn(grip);
      if (sink.deep > grip + 1e-6) throw new Error(`a countersunk head of ${thread} is ${mm(sink.deep)} mm deep, and ${id} is ${mm(grip)} mm thick there: take ${other ? `${other} or smaller, ` : ""}a plate of ${Math.ceil(sink.deep)} mm or more, or a button head`);
      down = sink.down;
    }
    if (sits === "sunk") down = sunkDeep;
    holes.push(...portsFor(name, through, atOf(spots, "through", -grip), { d: size.clear, thread: null, outer: size.clear, depth: null, head: sits === "sunk" ? { d: sunkD, depth: sunkDeep } : sits === "flush" ? { d: sink.d, depth: Number(((sink.d - size.clear) / 2).toFixed(3)), angle: 90 } : null }));
  }
  // What stands on the face: washers under the head, unless it sits in the part. A maker's own seat may have no room for them.
  const stack = washersOf(thread);
  const { high, key } = HEADS[head].of(thread);
  let washers = down === 0 && head !== "countersunk";
  let note: string | undefined;
  if (washers)
    for (const spot of spots) {
      const at = add(spot.at, spot.way, -spot.grip);
      const why = crowded(through.part, spot.through, at, opposite(spot.way), stack.r, stack.high + high) ?? (head === "hexagon" && crowdedOver(through.part, spot.through, at, opposite(spot.way), key, stack.high + high) ? "a spanner finds no room" : null);
      if (!why) continue;
      if (through.part.kind === "made") throw new Error(`no room on ${id} for the head of ${thread} and its washer, ${mm(2 * stack.r)} mm wide, at (${at.map(mm).join(", ")}) of the machine: ${why}. Move it${head === "hexagon" ? ', take head: "socket"' : ""} or take a smaller thread`);
      washers = false;
      note = `no washers, since ${why}`;
    }
  const over = washers ? stack.high : 0;
  const hold = grip - down + over;
  if (slotsAt(into, spots[0]!.at, opposite(way))) return { ...intoSlots(spots, through, into, item, thread, holes, hold, washers), note };
  // The part with the thread.
  const ready = holeOn(into.part, spots[0]!.into, spots[0]!.at, way);
  /** The head, its seat `held` mm over the face where the two parts meet, washers left out. */
  const headsAt = (length: number, held = grip - down): Fastened["screws"] => stacked(item, { thread, length }, spots.map((spot) => ({ at: add(spot.at, spot.way, -held), out: opposite(spot.way), on: spot.through.id })), thread, washers);
  const tooLong = (need: number) => new Error(`a screw through ${id} would have to be ${mm(hold + need)} mm long, since the part is ${mm(grip)} mm thick there. Name a flange or a foot, or screw from the other side`);
  if (entry.nut) {
    if (into.part.kind !== "made") throw new Error(`only a made part gets a hole for a screw with a nut, and "${into.part.id}" is bought`);
    const length = least(lengths, hold + deep + stack.high + size.nutHigh + 2 * size.pitch);
    if (!length) throw tooLong(deep + size.nutHigh);
    const seats = spots.map((spot): Seat => ({ at: add(spot.at, spot.way, deep), out: spot.way, on: spot.into.id }));
    for (const [k, { at, out }] of seats.entries()) {
      const why = crowded(into.part, spots[k]!.into, at, out, stack.r, stack.high + size.nutHigh);
      if (why) throw new Error(`no room on "${into.part.id}" for the nut of ${thread} and its washer, ${mm(2 * stack.r)} mm wide, at (${at.map(mm).join(", ")}) of the machine: ${why}`);
    }
    holes.push(...portsFor(name, into, atOf(spots, "into"), { d: size.clear, thread: null, outer: size.clear, depth: null, head: null }));
    return { holes, screws: [...headsAt(length), ...stacked("hex_nut", { thread }, seats, thread, true)], note };
  }
  const need = size.d * (into.part.kind === "made" && SOFT.test(into.part.material ?? "") ? NEEDS.soft : NEEDS.hard);
  if (ready) {
    const hole = ready.hole!;
    if (!hole.thread) throw new Error(`"${into.part.id}" has no thread there but holes of ${mm(hole.d)} mm: turn \`through\` and \`into\` round`);
    if (hole.thread !== thread) throw new Error(`"${into.part.id}" has threads ${hole.thread} there, not ${thread}`);
    const [start, end] = [hole.head?.depth ?? 0, hole.depth ?? deep];
    let length = most(lengths, hold + Math.min(end - 0.5, start + need + 6)) ?? 0;
    let held = grip - down;
    if (length - hold - start < need - 0.01 && sits === "sunk" && holes.length > 0) {
      // A short thread is used whole: the heads go in deeper, until the screws end just before it does.
      const longer = most(lengths, hold + end - 0.5) ?? 0;
      const lower = longer - end + 0.5;
      if (lower >= size.d * 0.5) {
        [length, held] = [longer, lower];
        for (const { port } of holes) port.hole!.head = { d: sunkD, depth: grip - lower };
      }
    }
    if (length - held - over - start < Math.min(need, end - start - WASTE) - 0.01) throw new Error(`no screw has the right length: ${id} is ${mm(grip)} mm thick there and the thread of "${into.part.id}" ${mm(end - start)} mm deep. Change the thickness by a few mm`);
    return { holes, screws: headsAt(length, held), note };
  }
  if (into.part.kind !== "made") throw new Error(`"${into.part.id}" is no made part, and has no thread there`);
  if (deep < need - TOUCH) throw new Error(`"${into.part.id}" is only ${mm(deep)} mm thick there, and ${thread} needs ${mm(need)} mm of thread: make it thicker, take a smaller thread, or \`nut: true\``);
  let length = least(lengths, hold + need);
  if (!length) throw tooLong(need);
  const drilled = Math.ceil(length - hold + 2 * size.pitch);
  const open = deep < drilled + 0.3 * size.drill + 2;
  if (open && length - hold > deep) length = most(lengths, hold + deep);
  if (!length || length - hold < need - TOUCH) throw new Error(`no screw of a usual length ends in "${into.part.id}", ${mm(deep)} mm thick there: make it a few mm thicker, or \`nut: true\``);
  holes.push(...portsFor(name, into, atOf(spots, "into"), { d: size.drill, thread, outer: size.d, depth: open ? null : drilled, head: null }));
  return { holes, screws: headsAt(length), note };
}

/** Whether the part's own material stands in a ring of radius `r` over a face: where a spanner has to turn. */
function crowdedOver(part: Part, copy: Copy, at: Vec, out: Vec, r: number, high: number): boolean {
  const beside = cross(out, Math.abs(out[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
  const other = cross(out, beside);
  return AROUND.some(([c, s]) => materialIn(part, back(copy.place), add(add(at, beside, c * r), other, s * r), out).some(([from, to]) => from < high && to > TOUCH));
}

/** Set screws through the wall of a hub or a collar, that press on the shaft in it. */
function pressed(entry: PlanScrews, hub: Side, shaft: Side): Fastened & { says: string } {
  const { thread, n = 1 } = entry;
  const [a, b] = [`"${hub.part.id}"`, `"${shaft.part.id}"`];
  if (!thread) throw new Error("set screws need a `thread`");
  if (!hub.port) throw new Error(`name the port on the outside of ${a} where the set screw goes in, one that looks away from its axis`);
  if (n > 2) throw new Error("a hub takes 1 set screw, or 2 at a right angle");
  if (hub.part.kind !== "made") throw new Error(`${a} is no made part, so it gets no new thread`);
  const size = THREADS[thread];
  const found: { copy: Copy; on: string; face: Vec; out: Vec; wall: number; gap: number }[] = [];
  for (const copy of copiesOf(hub)) {
    const way = opposite(direction(copy.place, hub.port.out));
    for (const spot of hub.port.spots) {
      const face = point(copy.place, spot);
      for (const inner of copiesOf(shaft)) {
        const wall = materialIn(hub.part, back(copy.place), face, way).find(([from, to]) => Math.abs(from) < TOUCH && to > TOUCH)?.[1];
        const bar = materialIn(shaft.part, back(inner.place), face, way).find(([, to]) => to > 0);
        if (wall === undefined || !bar || bar[0] < wall - TOUCH || bar[0] > wall + 0.5) continue;
        const middle = add(face, way, (bar[0] + bar[1]) / 2);
        found.push({ copy, on: inner.id, face, out: opposite(way), wall, gap: bar[0] - wall });
        if (n === 2) {
          const arm = add(face, middle, -1);
          const axis = shaftAxis(shaft.part, inner, way);
          if (!axis) throw new Error(`${b} is not round there: say \`n: 1\``);
          const turned = cross(axis, arm);
          const out = turned.map((x) => x / Math.hypot(...turned)) as Vec;
          const side = add(middle, turned, 1);
          const there = materialIn(hub.part, back(copy.place), side, opposite(out)).find(([from, to]) => Math.abs(from) < TOUCH && to > TOUCH);
          if (!there || Math.abs(there[1] - wall) > TOUCH) throw new Error(`${a} is not as thick a quarter turn from there: say \`n: 1\``);
          found.push({ copy, on: inner.id, face: side, out, wall, gap: bar[0] - wall });
        }
      }
    }
  }
  const [first] = found;
  if (!first) throw new Error(`behind "${hub.port.name}" of ${a} there is no wall with ${b} right behind it`);
  const { wall, gap } = first;
  const need = size.d;
  const length = most(lengthsOf("set_screw", thread), wall + gap);
  const smaller = THREAD_NAMES.findLast((one) => THREADS[one].d <= wall && lengthsOf("set_screw", one)[0]! <= wall);
  if (!length || length - gap < need - TOUCH) throw new Error(`the wall of ${a} is ${mm(wall)} mm thick there, and a set screw ${thread} needs ${mm(need)} mm of thread: make it thicker${smaller ? `, or take ${smaller}` : ""}`);
  const holes = portsFor(entry.id, hub, found.map(({ copy, face, out }) => ({ copy, spot: face, out })), { d: size.drill, thread, outer: size.d, depth: wall, head: null });
  return {
    holes,
    screws: [{ item: "set_screw", with: { thread, length }, places: found.map(({ copy, face, out }) => ({ at: add(face, out, length - wall - gap), out, on: copy.id })) }],
    says: `${found.length} x set screw ${thread} x ${length} through ${hub.part.id}, pressing on ${shaft.part.id}${n === 2 ? ", two at a right angle" : ""}`,
  };
}

/** The axis of a round part that is square to `way`. */
function shaftAxis(part: Part, copy: Copy, way: Vec): Vec | null {
  const axis = part.blocks.flatMap((block) => (block.shape === "round" ? [direction(copy.place, block.axis)] : [])).find((one) => Math.abs(dot(one, way)) < 0.001);
  return axis ?? null;
}

/** The slot that all of these stand over, and the way it runs. Says so when one stands beside it. */
function overSlots(spots: Spot[], into: Side): { slot: Slot; along: Vec } {
  const slots = slotsAt(into, spots[0]!.at, opposite(spots[0]!.way));
  if (!slots) throw new Error(`"${into.part.id}" has no slot there`);
  const { cell, slot } = slots.part.stock!.sizes;
  for (const spot of spots) {
    const near = slotsAt({ ...into, copy: spot.into.id }, spot.at, opposite(spot.way))!;
    const beside = Math.min(...near.middles.map((middle) => Math.hypot(...add(middle, spot.at, -1))));
    if (beside > TOUCH) throw new Error(`a screw would stand ${mm(beside)} mm beside the slot of "${slots.part.id}". Leave its holes to Kinemate with \`n\`, or put them over the middle of a slot: they are ${Number(cell)} mm apart`);
  }
  return { slot: slotOf(String(slot)), along: slots.along };
}

/** Screws that end in slot nuts, in the side of a profile. */
function intoSlots(spots: Spot[], through: Side, into: Side, item: Screw, thread: Thread, holes: Fastened["holes"], first: number, washers: boolean): Fastened {
  const { slot, along } = overSlots(spots, into);
  // A head goes in a little deeper when no screw has the length for it.
  const head = holes[0]?.port.hole?.head;
  let hold = first;
  let length = slotScrew(item, thread, hold, slot);
  while (!length && head && !head.angle && hold - 0.5 >= THREADS[thread].d * 0.5) length = slotScrew(item, thread, (hold -= 0.5), slot);
  if (!length) throw new Error(`no ${thread} screw has the right length: "${through.part.id}" is ${mm(spots[0]!.grip)} mm thick there, and its tip must end in the slot nut. Change the thickness by 2 or 3 mm`);
  if (head && !head.angle) for (const { port } of holes) port.hole!.head = { ...head, depth: spots[0]!.grip - hold };
  const at = (to: number): Seat[] => spots.map((spot) => ({ at: add(spot.at, spot.way, -to), out: opposite(spot.way), on: to ? spot.through.id : spot.into.id, along }));
  return { holes, screws: [...stacked(item, { thread, length }, at(hold - (washers ? washersOf(thread).high : 0)), thread, washers), { item: "slot_nut", with: { type: nutFor(slot.id, thread).type, for: nameOfSlot(slot), thread }, places: at(0) }] };
}
