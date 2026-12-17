import { boxAround, boxesOf, boxMiddle, carriedThings, type DrawnBox, type MotionFile, movedPoint, ownerOf, placesOf, STILL } from "@kinemate/schema";
import type { PartBoxes } from "./timeline-text.ts";

const mm = (point: readonly number[]) => `[${point.map((value) => Math.round(value)).join(", ")}]`;
/** A direction, to two places. */
const way = (direction: readonly number[]) => `[${direction.map((value) => Math.round(value * 100) / 100).join(", ")}]`;
const secondsOf = (value: number) => `${Math.round(value * 100) / 100} s`;
/** How far a middle must go, in mm, for the facts to say it moved. */
const MOVED = 1;

/**
 * What the tour guide tells Kinora about the cycle, so the cameras it places line up with it: the box
 * of each thing that moves, as drawn, and, as each step starts, where each carried thing and the
 * group the step moves stand, in mm in the drawing's axes, with where they get to by the step's end,
 * and how far a turn has turned, for a camera that follows a part of it.
 * A product is somewhere else at each time of the cycle: a shot of a step films it there.
 */
export function tourText(motion: Pick<MotionFile, "belts" | "groups" | "stations" | "steps">, parts: PartBoxes): string {
  const things = carriedThings(motion.groups);
  const movers = [...motion.belts.map((belt) => ({ ...belt, kind: "belt" as const })), ...motion.groups.filter((group) => group.kind !== "carried")];
  const boxes = new Map<string, DrawnBox>();
  for (const one of [...movers, ...things]) {
    const box = boxAround(one.parts, parts);
    if (box) boxes.set(one.id, box);
  }
  const places = placesOf(motion, boxesOf(motion.groups, parts));
  const names = new Map([...movers, ...things].map((one) => [one.id, `${one.name} (${one.id})`]));
  const middleAt = (id: string, t: number) => {
    const box = boxes.get(id);
    return box && movedPoint(places.at(t).get(id)?.move ?? STILL, boxMiddle(box));
  };

  const lines = [`The cycle lasts ${secondsOf(places.cycle)}. Every place is in mm in the drawing's axes.`, "", "What moves, as drawn: its middle, its size and its box (low and high corner)."];
  for (const one of [...things.filter((thing) => thing.copyOf === undefined).map((thing) => ({ ...thing, kind: "carried thing" })), ...movers]) {
    const box = boxes.get(one.id);
    const size = box && box[1].map((high, axis) => high - box[0][axis]!);
    lines.push(`- ${names.get(one.id)}, ${one.kind}: ${box && size ? `middle ${mm(boxMiddle(box))}, size ${mm(size)}, box ${mm(box[0])} to ${mm(box[1])}` : "no box in the part list"}.`);
  }
  for (const copy of things.filter((thing) => thing.copyOf !== undefined)) lines.push(`- ${names.get(copy.id)}, a copy of ${copy.copyOf} that starts at ${copy.at}: the same size.`);

  /** Where a carried thing stands at `start`, and where it got to by `end` if it moved. */
  const thingAt = (id: string, start: number, end: number) => {
    const station = places.stationOf(id, start);
    const [from, to] = [middleAt(id, start), middleAt(id, end)];
    if (!from || !to) return undefined;
    const moved = Math.hypot(...to.map((at, axis) => at - from[axis]!)) >= MOVED;
    const shown = places.thing(id, start)?.shown ?? 1;
    return `${names.get(id)} ${shown < 0.5 ? "away, out of sight" : `${station ? `at ${station} ` : ""}${mm(from)}`}${moved ? ` to ${mm(to)}` : ""}`;
  };
  lines.push("", "As each step starts, in the order they start: the group it moves, and each carried thing, with where it gets to by the step's end.");
  const steps = [...motion.steps].filter((step) => places.times.has(step.id)).sort((a, b) => places.times.get(a.id)!.start - places.times.get(b.id)!.start);
  for (const step of steps) {
    const { start, end } = places.times.get(step.id)!;
    const owner = ownerOf(step);
    const name = names.get(owner) ?? owner;
    const [from, to] = [middleAt(owner, start), middleAt(owner, end)];
    const group = motion.groups.find((found) => found.id === owner);
    // A part of a turn goes round with it, so the facts say how far it has turned, and round what.
    const turn = group?.kind === "turn" ? `, turned ${[start, end].map((t) => `${Math.round(places.position(owner, t) - group.modelledAt)}°`).join(" to ")} from as drawn round the line along ${way(group.axis)} through ${mm(group.origin)}` : "";
    const does = step.do === "run" ? `runs ${name}` : step.do === "pass" ? `passes ${name} on` : `moves ${name}${from && to ? `, its middle ${mm(from)} to ${mm(to)}` : ""}${turn}`;
    const carried = things.flatMap((thing) => thingAt(thing.id, start, end) ?? []);
    lines.push(`- ${secondsOf(start)} to ${secondsOf(end)}, step ${step.id}: ${does}.${carried.length > 0 ? ` ${carried.join("; ")}.` : ""}`);
  }
  if (things.length > 0) lines.push(`- End of the cycle, ${secondsOf(places.cycle)}: ${things.flatMap((thing) => thingAt(thing.id, places.cycle, places.cycle) ?? []).join("; ")}.`);
  return lines.join("\n");
}
