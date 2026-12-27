import { isDeepStrictEqual } from "node:util";
import { above, AWAY, boxesOf, filmHides, GROUND, liveStyle, type LookFile, type MotionFile, type Placement, Playback, type PlayedGroup, type PlayedMotion, type PlayedStep, playedOf, type SavedView, type ShareRequest, type Start, toursOf } from "@kinemate/schema";
import type { DrawnPart } from "./model.ts";
import { createRenamer, type Rename } from "./renamer.ts";

/**
 * What there is to share of a machine: how it moves, looks and stands, and the paths of its
 * fasteners. `version` is the saved version that keeps it, if any.
 */
export type MachineToShare = { name: string; version?: string; machine: { motion: MotionFile | null; look: LookFile }; placement: Placement; fasteners: readonly string[] };

/** What you chose for the file, the parts that stay out of it, and the id of the saved view it opens on, or null for the whole machine. */
export type Asked = Omit<ShareRequest, "version">;

/**
 * What the player gets about a machine. Only what `Playback` lists goes out: no reasons, no
 * approvals, no names of people and, through `rename`, no names of parts, belts or groups. The names
 * of the saved views go along, because the customer picks one by it.
 */
export function playbackOf(machine: MachineToShare, asked: Asked, rename: Rename): Playback {
  const { opens, choices } = asked;
  const { name, version, machine: { motion, look }, placement } = machine;
  // Every path is renamed, whatever was chosen, so a machine's stand-ins stay the same from choice to choice.
  const moves = motion && withoutNames(playedOf(motion), rename);
  const { byColour, byPart } = look.materials ?? {};
  const materials = look.materials && { byColour, byPart: byPart && Object.fromEntries(Object.entries(byPart).map(([path, choice]) => [rename(path), choice])) };
  // The id of a view says when it was saved, so each gets a number instead.
  const views = (look.views ?? []).map(({ parts, ...view }, at): SavedView => ({ ...view, id: `v${at + 1}`, ...(parts && { parts: parts.map(rename) }) }));
  // Only what shows: the look also keeps the colour and the factory you chose before.
  const { backdrop, colour, factory } = look.background ?? {};
  const background = look.background && { backdrop, ...(backdrop === "colour" && { colour }), ...(backdrop === "factory" && { factory }) };
  const asInLook = choices.background === "look";
  return Playback.parse({
    format: 1,
    name,
    version,
    placement,
    motion: choices.motion ? moves : null,
    plays: choices.plays,
    ...(choices.colours !== "own" && { theme: choices.colours }),
    style: choices.style === "own" ? look.style?.visual && liveStyle(look.style.visual) : choices.style,
    light: look.light,
    quality: look.quality,
    ...(asInLook && { background }),
    // The grid belongs to the page's own stage. A studio, a factory or a colour brings its own floor, or none.
    grid: asInLook && (backdrop ?? "page") === "page",
    materials,
    views: choices.views ? views : [],
    opens: opens === null ? undefined : views[(look.views ?? []).findIndex((view) => view.id === opens)],
    hidden: leftOut(machine, asked).map(rename),
    watermark: choices.watermark,
  });
}

/**
 * What stays out of the file, by its path: the parts you leave out, and the fasteners unless you want them.
 * A sub-assembly among them stands for everything in it, also a fastener you want.
 */
export const leftOut = ({ machine: { look }, fasteners }: MachineToShare, { leaveOut, choices }: Asked): readonly string[] =>
  filmHides(leaveOut === "tour" ? toursOf(look)[0]! : { hides: leaveOut }, undefined, choices.fasteners ? [] : fasteners).hides;

/**
 * `playback` for a file with only the parts `left` of `all` in its model: it names no other one. Where a
 * carried thing stops is worked out from the size of everything on it, so a group that is smaller without the
 * parts that stay out says how big it was. The motion stays the same, and of those parts nothing goes out.
 */
export function withOnly(playback: Playback, all: readonly DrawnPart[], left: readonly DrawnPart[]): Playback {
  const { motion, materials, views, opens } = playback;
  const there = new Set(left.flatMap(({ path }) => [path, ...above(path)]));
  const staying = (paths: readonly string[]) => paths.filter((path) => there.has(path));
  /** The same for a list that is left out when nothing is in it. */
  const some = (paths: readonly string[] = []) => (staying(paths).length > 0 ? staying(paths) : undefined);
  const groups = motion?.groups ?? [];
  const [whole, smaller] = [boxesOf(groups, all), boxesOf(groups, left)];
  const boxFor = ({ id }: PlayedGroup) => (isDeepStrictEqual(whole.get(id), smaller.get(id)) ? undefined : whole.get(id));
  const byPart = materials?.byPart && Object.fromEntries(Object.entries(materials.byPart).filter(([path]) => there.has(path)));
  return Playback.parse({
    ...playback,
    motion: motion && {
      ...motion,
      belts: motion.belts.map((belt) => ({ ...belt, parts: staying(belt.parts) })),
      groups: groups.map((group) => ({ ...group, parts: staying(group.parts), box: boxFor(group) })),
      steps: motion.steps.map((step) => ({ ...step, glass: some(step.glass) })),
    },
    materials: materials && { ...materials, byPart },
    views: views.map((view) => ({ ...view, parts: some(view.parts) })),
    opens: opens && { ...opens, parts: some(opens.parts) },
    // What is not in the file needs no hiding.
    hidden: [],
  });
}

/**
 * The same cycle with a stand-in for every name and every short id: Kinora makes the ids from the
 * names, such as "stopper-acme". Places a thing can be that are no name of anyone stay as they are.
 */
function withoutNames({ belts, groups, stations, steps }: PlayedMotion, rename: Rename): PlayedMotion {
  // Never the same as "ground" or "away".
  const short = createRenamer("n");
  const id = (name: string) => (name === GROUND || name === AWAY ? name : short(name));
  const held = <T extends { on?: string }>(found: T) => ({ ...found, ...(found.on !== undefined && { on: id(found.on) }) });
  const named = <T extends { id: string; name: string; parts: string[]; on?: string }>(found: T) => ({ ...held(found), id: id(found.id), name: id(found.id), parts: found.parts.map(rename) });
  const group = (found: PlayedGroup): PlayedGroup => {
    if (found.kind === "carried") return { ...named(found), copies: found.copies?.map((copy) => ({ ...held(copy), id: id(copy.id), name: undefined, at: short(copy.at) })) };
    const pinnedTo = found.pinnedTo && { ...found.pinnedTo, group: id(found.pinnedTo.group) };
    return found.kind === "turn" ? { ...named(found), pinnedTo, drivenBy: found.drivenBy && { ...found.drivenBy, belt: id(found.drivenBy.belt) } } : { ...named(found), pinnedTo };
  };
  const start = (found: Start): Start => ("after" in found ? { ...found, after: id(found.after) } : "with" in found ? { ...found, with: id(found.with) } : found);
  const step = (found: PlayedStep): PlayedStep => {
    const same = { id: id(found.id), start: start(found.start), glass: found.glass?.map(rename) };
    if (found.do === "move") return { ...found, ...same, group: id(found.group) };
    if (found.do === "run") return { ...found, ...same, belt: id(found.belt), to: found.to && short(found.to) };
    return { ...found, ...same, thing: id(found.thing), to: id(found.to), at: found.at && short(found.at) };
  };
  return { belts: belts.map(named), groups: groups.map(group), stations: stations.map(({ name, at }) => ({ name: short(name), at })), steps: steps.map(step) };
}
