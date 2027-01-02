import { boxesOf, type Group, inside, type MotionFile, moverOf, type PartsFile, placesOf } from "@kinemate/schema";
import { type Move, STILL } from "@kinemate/schema/moves";

/** The machine a person gave: its part list, and the motion it has, if any. */
export type GivenMachine = { revision: string; name: string; /** The STEP file on this computer, and the worker's fast copy of it. */ files: { step: string; copy: string }; parts: PartsFile; motion: MotionFile | null };
/** What the Python side needs to play the cycle: which group moves each part, and how each group stands at each moment, before the change and after. */
export type Played = { movers: Record<string, number>; poses: { at: number; was: Move[]; now: Move[] }[] };

/** How often a moving step is looked at, and the most moments of a cycle. */
const [LOOKS, MOST] = [8, 160];

/** Every leaf part that one of `paths` names: itself, or the sub-assembly it is in. */
export const leavesOf = (paths: readonly string[], parts: PartsFile["parts"]): string[] => parts.flatMap(({ path }) => (paths.some((one) => inside(path, one)) ? [path] : []));

/** What moves parts: the groups, and the belts that ride on one. */
export const moversOf = (motion: MotionFile) => [...motion.groups, ...motion.belts.filter((belt) => belt.on !== undefined)];

/** The motion with some steps that end somewhere else. */
export const withEnds = (motion: MotionFile, ends: readonly { step: string; to: number }[]): MotionFile => ({
  ...motion,
  steps: motion.steps.map((step) => {
    const end = ends.find((one) => one.step === step.id);
    return end && step.do === "move" ? { ...step, to: end.to } : step;
  }),
});

/** Plays the cycle as it was, and with the change, at the moments worth a look. */
export function played(machine: GivenMachine, ends: readonly { step: string; to: number }[]): Played {
  const { motion, parts } = machine;
  if (!motion) return { movers: {}, poses: [{ at: 0, was: [], now: [] }] };
  const groups = moversOf(motion);
  const movers = Object.fromEntries(
    parts.parts.flatMap(({ path }) => {
      const mover = moverOf(groups, path);
      return mover ? [[path, groups.indexOf(mover)]] : [];
    }),
  );
  const boxes = boxesOf(motion.groups, parts.parts);
  const was = placesOf(motion, boxes);
  const now = ends.length > 0 ? placesOf(withEnds(motion, ends), boxes) : was;
  const moments = new Set([0]);
  for (const { start, end } of was.times.values()) for (let k = 0; k <= LOOKS; k++) moments.add(Number((start + ((end - start) * k) / LOOKS).toFixed(3)));
  const all = [...moments].sort((a, b) => a - b);
  const every = Math.ceil(all.length / MOST);
  /** A thing that is away is put far off, so it runs into nothing. */
  const stand = (places: typeof was, t: number) => {
    const at = places.at(t);
    return groups.map((group): Move => {
      const place = at.get(group.id);
      return place && place.shown < 0.5 ? [1, 0, 0, 1e6, 0, 1, 0, 0, 0, 0, 1, 0] : (place?.move ?? STILL);
    });
  };
  return { movers, poses: all.filter((_, k) => k % every === 0).map((at) => ({ at, was: stand(was, at), now: stand(now, at) })) };
}

const r = (value: number) => Math.round(value * 10) / 10;
const box = ([low, high]: PartsFile["parts"][number]["box"]) => [0, 1, 2].map((k) => `${r(low[k]!)}..${r(high[k]!)}`).join(" | ");

/** The machine in words for Kinora: what moves, the cycle, and the parts that are no fasteners, with the box of each. */
export function machineWords({ name, parts, motion }: GivenMachine): string {
  const groups = motion ? moversOf(motion) : [];
  const screws = (shape: string) => parts.shapes[shape]?.fastener != null;
  const plain = parts.parts.filter((part) => !screws(part.shape));
  const small = parts.parts.length - plain.length;
  const line = ({ path, box: one }: (typeof parts.parts)[number]) => `${path} | ${box(one)}${groups.length > 0 ? ` | ${moverOf(groups, path)?.id ?? "-"}` : ""}`;
  const listed = plain.length <= MOST_LISTED ? plain.map(line) : foldersOf(parts.parts);
  return [
    `The machine "${name}": ${parts.parts.length} parts, ${small} of them fasteners, which find_parts lists.`,
    motion ? motionWords(motion) : "It has no motion yet, so only its drawn place can be checked.",
    plain.length <= MOST_LISTED ? `The other parts: path | x | y | z from..to as drawn, in mm${groups.length > 0 ? " | what moves it" : ""}` : "It has too many parts to list. Its sub-assemblies, with the number of parts in each (find_parts shows what is in them):",
    ...listed,
  ].join("\n");
}
const MOST_LISTED = 220;

/** The sub-assemblies, two levels deep, with how many parts are in each. */
function foldersOf(parts: PartsFile["parts"]): string[] {
  const count = new Map<string, number>();
  for (const { path } of parts) {
    const names = path.split("/");
    for (let k = 1; k <= Math.min(3, names.length - 1); k++) {
      const folder = names.slice(0, k).join("/");
      count.set(folder, (count.get(folder) ?? 0) + 1);
    }
  }
  return [...count].slice(0, 200).map(([folder, n]) => `${folder} | ${n} parts`);
}

/** Parts whose path has every one of `words` in it, one line each. */
export function findParts({ parts, motion }: GivenMachine, words: string): string {
  const asked = words.toLowerCase().split(/\s+/).filter(Boolean);
  const found = parts.parts.filter(({ path }) => asked.every((word) => path.toLowerCase().includes(word)));
  const groups = motion ? moversOf(motion) : [];
  const shown = found.slice(0, 80).map(({ path, box: one }) => `${path} | ${box(one)} | ${moverOf(groups, path)?.id ?? "-"}`);
  return found.length === 0 ? "No part has these words in its path." : `${found.length} parts${found.length > shown.length ? `, the first ${shown.length}` : ""}:\n${shown.join("\n")}`;
}

const axis = (v: readonly number[]) => `(${v.map((one) => Math.round(one * 1000) / 1000).join(", ")})`;
const groupWords = (group: Group): string => {
  const parts = group.parts.slice(0, 12).join("; ");
  if (group.kind === "carried") return `- ${group.id}: "${group.name}", carried. Parts: ${parts}`;
  const where = group.kind === "slide" ? `slides along ${axis(group.axis)}, travel ${group.travel} mm` : `turns about ${axis(group.axis)} through ${axis(group.origin)}, travel ${group.travel} degrees`;
  return `- ${group.id}: "${group.name}", ${where}, drawn at ${group.modelledAt}${group.on ? `, mounted on ${group.on}` : ""}. Parts: ${parts}`;
};

function motionWords(motion: MotionFile): string {
  const steps = motion.steps.map((step) => `- ${step.id}: ${step.do === "move" ? `${step.group} to ${step.to}` : step.do === "run" ? `belt ${step.belt} runs` : `${step.thing} goes to ${step.to}`}`);
  return ["What moves:", ...motion.groups.map(groupWords), ...motion.belts.map((belt) => `- ${belt.id}: belt "${belt.name}"`), "The cycle's steps:", ...steps].join("\n");
}
