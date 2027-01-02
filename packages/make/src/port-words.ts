import type { MakePlan } from "@kinemate/schema";
import { direction, point, type Vec } from "./matrix.ts";
import { type ProfileNeed, profilesFor } from "./profiles.ts";
import { type Part, partOf, resolveSoFar, sizesOf } from "./resolve.ts";
import { type TubeNeed, tubeList, tubesFor } from "./steel.ts";
import { stockWords } from "./stock.ts";

/** What Kinora can ask: parts of the plan by their ids, and parts of the list she thinks of using. */
export type PortsAsked = { parts?: string[]; stock?: { item: string; with?: Record<string, string | number>; need?: ProfileNeed & TubeNeed }[] };

const at = (v: Vec) => `(${v.map((value) => Number(value.toFixed(2))).join(", ")})`;

/** One part's ports in its own frame: which way each faces, where its spots are, and its holes. */
const ownWords = ({ box, ports, air }: Part) => [
  `  outer box ${at(box.from)} to ${at(box.to)}`,
  ...ports.map(({ name, out, at: middle, spots, hole, fit }) => {
    const drilled = hole && `${hole.long ? "a slot" : spots.length > 1 ? `${spots.length} holes` : "a hole"} ${hole.thread ?? `d ${Number(hole.d.toFixed(2))}`}${hole.depth === null ? " right through" : `, ${Number(hole.depth.toFixed(2))} deep`}${hole.head ? `, counterbore d ${hole.head.d} x ${hole.head.depth}` : ""}`;
    return `  ${name}: ${[`at ${at(middle)}, out ${at(out)}`, drilled, spots.length > 1 && `spots ${spots.map(at).join(" ")}`, fit && `fit ${Number(fit.d.toFixed(2))} ${fit.zone}`].filter(Boolean).join("; ")}`;
  }),
  ...(air ? [`  air connections ${air.thread}: ${air.ports.map(({ name, at: spot, out }) => `${name} at ${at(spot)}, out ${out}`).join("; ")}`] : []),
];

/** Where the ports of what she asked for are, so she never has to put a part in the plan to find out. */
export function portWords(plan: MakePlan | null, { parts = [], stock = [] }: PortsAsked): string {
  const sizes = sizesOf(plan ?? { sizes: [], derived: [] });
  const read = <T>(work: () => T): T | string => {
    try {
      return work();
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  };
  const said = new Set<string>();
  const listed = stock.flatMap(({ item, with: chosen, need }) => {
    if (item === "tube") return need ? ["steel tubes, those that fit best first:", ...tubesFor(need).map((row) => `  ${row}`)] : tubeList();
    if (need) return item === "profile" ? ["profile, those that fit best first:", ...profilesFor(need).map((row) => `  ${row}`)] : [`${item}: \`need\` is for profiles and tubes only`];
    // Nothing chosen yet: what there is to choose from. Two parts of one kind are said once.
    const words = chosen && Object.keys(chosen).length > 0 ? "" : stockWords(item);
    if (words) return words.split(/\n(?=\w)/).flatMap((one) => (said.has(one) ? [] : (said.add(one), [one])));
    const part = read(() => partOf({ id: "it", name: item, kind: "bought", does: item, colour: "steel", stock: { item, with: chosen ?? {} }, places: [{ port: "it", on: "ground" }] }, sizes));
    return [`${item} ${JSON.stringify(chosen ?? {})}, in its own frame:`, ...(typeof part === "string" ? [`  ${part}`] : ownWords(part))];
  });
  const placed = plan && resolveSoFar(plan).machine;
  const planned = parts.flatMap((id) => {
    const found = plan?.parts.find((part) => part.id === id);
    if (!found) return [`${id}: there is no such part in the plan${plan ? "" : ", because there is no plan yet"}`];
    const part = placed?.parts.find((one) => one.id === id) ?? read(() => partOf(found, sizes));
    if (typeof part === "string") return [`${id}: ${part}`];
    const stands = part.copies.slice(0, 4).flatMap((copy) => [`  ${copy.id} in the machine, at rest:`, ...part.ports.map((port) => `    ${port.name}: at ${at(point(copy.place, port.at))}, out ${at(direction(copy.place, port.out))}${port.spots.length > 1 ? `; spots ${port.spots.map((spot) => at(point(copy.place, spot))).join(" ")}` : ""}`)]);
    return [`${id}, in its own frame:`, ...ownWords(part), ...(stands.length > 0 ? stands : ["  Not placed: the plan can't be placed yet."])];
  });
  return [...listed, ...planned].join("\n") || "Name parts of the plan in `parts`, or parts of the list in `stock`.";
}
