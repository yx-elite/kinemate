import type { PlanScrews } from "@kinemate/schema";
import { add, cross, direction, dot, point, type Vec } from "./matrix.ts";
import { type Box, boxOfBlock, type Copy, type Part, placedBox } from "./resolve.ts";
import { entriesOf, nameOfSlot, rulingOf, type Slot, slotOf, type Thread } from "./catalogue.ts";
import { deepOf } from "./profiles.ts";
import { sideAt } from "./slot-fit.ts";
import { lengthsOf, type Screw, washersOf } from "./stock-screws.ts";
import { boltFor, gussetFor, nutFor } from "./stock-profile.ts";
import { THREADS } from "./stock-shapes.ts";

// Two aluminium profiles that meet at a right angle, one with its end on a side of the other: a gusset in each corner that has room, with
// its screws and the nuts that fit both slots. Nobody has to say where: the places follow from how the two stand.

type Placed = { at: Vec; out: Vec; along: Vec; on: string };
export type Item = { item: "gusset" | "slot_nut" | "hammer_bolt" | "flange_nut" | "washer" | "spring_washer" | Screw; with: Record<string, string | number>; places: Placed[] };

/** How much of a thread in a slot nut must hold, in diameters. Our own limit: the lips of the profile give way long before a steel nut does. */
export const IN_NUT = 0.7;

/** The screw that reaches into a slot nut as far as it can without meeting the floor of the slot. `hold` is what it goes through first. */
export function slotScrew(item: Screw, thread: Thread, hold: number, slot: Slot): number | null {
  const { lip } = slot;
  const { high, neck } = nutFor(slot.id, thread);
  const length = lengthsOf(item, thread).findLast((one) => one <= hold + deepOf(slot) - 0.5 + 1e-6);
  const holds = length === undefined ? 0 : Math.min(length - hold, lip - neck + high) - (lip - neck);
  return holds >= IN_NUT * THREADS[thread].d - 0.01 ? length! : null;
}

/** How far a flanged nut and the spanner round it reach from their middle, mm. Our own: a ring spanner is about half as wide again as its nut. */
export const nutRoom = (thread: Thread) => {
  const { width, outer } = rulingOf("flange_nut").rows[thread] ?? { width: 0, outer: 0 };
  return { r: outer / 2, key: width * 0.75 };
};
/** What holds something `hold` mm thick to a slot from outside: a hammer head bolt and its flanged nut, and how far out of the slot each sits. Says why there is none. */
export function slotBolt(thread: Thread, hold: number, slot: Slot): { item: "hammer_bolt" | "flange_nut"; with: Item["with"]; out: number }[] | string {
  const bolts = boltFor(slot.id, thread);
  const nut = rulingOf("flange_nut").rows[thread];
  if (bolts.length === 0 || !nut) return `no hammer head bolt ${thread} is made for the slots of a ${slot.cell} mm profile`;
  // The whole nut, and one turn of the thread out of it.
  const most = (length: number) => length - slot.lip - nut.high - THREADS[thread].pitch;
  const bolt = bolts.find(({ length }) => most(length) >= hold - 1e-6);
  if (!bolt) return `its bolt holds ${Number(most(bolts.at(-1)!.length).toFixed(1))} mm at most, and not ${Number(hold.toFixed(1))} mm`;
  return [{ item: "hammer_bolt", with: bolt === entriesOf("hammer_bolt")[0] ? {} : { entry: bolt.id }, out: 0 }, { item: "flange_nut", with: { thread }, out: hold }];
}

const meet = (a: Box, b: Box) => [0, 1, 2].every((k) => Math.min(a.to[k]!, b.to[k]!) - Math.max(a.from[k]!, b.from[k]!) > 0.1);
/** The room a gusset takes, as a box of the machine. */
function roomOf(spot: Vec, way: Vec, up: Vec, across: Vec, leg: number, w: number): Box {
  const ends = [add(spot, across, -w / 2), add(add(add(spot, way, leg), up, leg), across, w / 2)];
  return { from: [0, 1, 2].map((k) => Math.min(...ends.map((end) => end[k]!))) as Vec, to: [0, 1, 2].map((k) => Math.max(...ends.map((end) => end[k]!))) as Vec };
}

/** Every gusset two profiles get, with what holds it: a hammer head bolt and a flanged nut where they find room, or a screw in a slot nut. Throws in words when they don't meet or there is no room. */
export function cornersOf(one: { part: Part; copies: Copy[] }, other: { part: Part; copies: Copy[] }, parts: ReadonlyMap<string, Part>, asked?: PlanScrews["slot"]): { items: Item[]; says: string } {
  for (const { part } of [one, other]) if (part.stock?.item !== "profile") throw new Error(`a \`bracket\` joins two aluminium profiles, and "${part.id}" is none`);
  const { id, size, leg, w, thick, at, thread } = gussetFor(String(one.part.stock!.sizes.slot), String(other.part.stock!.sizes.slot));
  const named: Item["with"] = entriesOf("gusset").find((entry) => entry.size === size)!.id === id ? { size } : { entry: id };
  const items: Item[] = [];
  const put = (item: Item["item"], chosen: Item["with"], place: Placed) => {
    const same = items.find((entry) => entry.item === item && JSON.stringify(entry.with) === JSON.stringify(chosen));
    if (same) same.places.push(place);
    else items.push({ item, with: chosen, places: [place] });
  };
  let [met, full, beside] = [0, 0, Infinity];
  const blocked = new Set<string>();
  const ways = { bolt: 0, nut: 0, why: new Set<string>() };
  for (const [stops, goes] of [[one, other], [other, one]] as const)
    for (const copy of stops.copies)
      for (const host of goes.copies) {
        if (copy.id === host.id) continue;
        const { length, w: wide, d: deep } = stops.part.stock!.sizes as { length: number; w: number; d: number };
        for (const end of [0, length]) {
          const from = point(copy.place, [0, 0, end]);
          /** Out of the face, along the profile that stops there. */
          const up = direction(copy.place, [0, 0, end ? -1 : 1]);
          const face = sideAt(goes.part, host, from, up);
          if (!face || Math.abs(dot(up, face.along)) > 0.001) continue;
          met++;
          for (const side of [1, -1]) {
            const way = face.along.map((x) => x * side || 0) as Vec;
            const own = Math.abs(dot(way, direction(copy.place, [1, 0, 0]))) > 0.5 ? wide : deep;
            const corner = add(from, way, own / 2);
            const across = cross(up, way);
            for (const middle of face.middles) {
              const spot = add(corner, across, dot(add(middle, corner, -1), across));
              const back = sideAt(stops.part, copy, add(spot, up, 1), way);
              // Only where both have a slot in one line.
              const off = Math.min(...(back?.middles ?? []).map((lane) => Math.abs(dot(add(lane, spot, -1), across))));
              beside = Math.min(beside, off);
              if (off > 0.1) continue;
              const ends = face.at + (own / 2 + leg) * side;
              if (ends < -0.1 || ends > face.length + 0.1 || length < leg) {
                full++;
                continue;
              }
              // A spanner gets at the nuts too, when nothing else stands in the corner.
              const room = roomOf(spot, way, up, across, leg, w);
              const there = [...parts.values()].find((part) => part.kind !== "product" && part.copies.some((each) => each.id !== copy.id && each.id !== host.id && part.blocks.some((block) => meet(placedBox(boxOfBlock(block), each.place), room))));
              if (there) {
                blocked.add(there.id);
                continue;
              }
              put("gusset", named, { at: spot, out: up, along: way, on: host.id });
              for (const [out, along, holder] of [[up, way, goes.part], [way, up, stops.part]] as const) {
                const slot = slotOf(String(holder.stock!.sizes.slot));
                const here = add(spot, along, at);
                const on = holder === goes.part ? host.id : copy.id;
                const bolt = asked === "nut" ? null : slotBolt(thread, thick, slot);
                if (bolt && typeof bolt !== "string") {
                  ways.bolt++;
                  for (const { item, with: chosen, out: far } of bolt) put(item, chosen, { at: add(here, out, far), out, along, on });
                  continue;
                }
                ways.nut++;
                if (asked && bolt) ways.why.add(bolt);
                const { flat, high } = washersOf(thread);
                const length = slotScrew("socket_screw", thread, thick + high, slot)!;
                put("socket_screw", { thread, length }, { at: add(here, out, thick + high), out, along, on });
                put("washer", { thread }, { at: add(here, out, thick), out, along, on });
                put("spring_washer", { thread }, { at: add(here, out, thick + flat), out, along, on });
                put("slot_nut", { type: nutFor(slot.id, thread).type, for: nameOfSlot(slot), thread }, { at: here, out, along, on });
              }
            }
          }
        }
      }
  const [a, b] = [`"${one.part.id}"`, `"${other.part.id}"`];
  const n = items.find(({ item }) => item === "gusset")?.places.length ?? 0;
  if (met === 0) throw new Error(`${a} and ${b} don't meet: a gusset needs the end of one on a side of the other`);
  const why = [full > 0 && `${full} had no room, since a leg of ${leg} mm stands over the end of a profile`, blocked.size > 0 && `"${[...blocked].join('", "')}" stands in the way of others`].filter(Boolean).join("; ");
  if (n === 0) throw new Error(`no gusset finds room where ${a} and ${b} meet: ${why || `their slots are not in one line${Number.isFinite(beside) ? `: shift one of them ${Number(beside.toFixed(1))} mm sideways` : ""}`}`);
  const held = [ways.bolt && `${ways.bolt} hammer head bolts with flanged nuts`, ways.nut && `${ways.nut} screws with washers and slot nuts`].filter(Boolean).join(" and ") + (ways.why.size > 0 ? `, since ${[...ways.why].join(" and ")}` : "");
  return { items, says: `${n} x gusset ${size}, each held twice with ${thread}: ${held}, where ${a} and ${b} meet at ${met} ${met === 1 ? "place" : "places"}${why ? `. ${why}` : ""}` };
}
