import { AWAY, type Belt, type DrawnBox, EMPTY_MOTION, GROUND, type Group, type MotionChange, type MotionFile, type Up } from "@kinemate/schema";
import type { MoveArrow } from "@kinemate/viewer";

// A move you make by hand on the Motion page: a slide, a turn or a belt, from parts you pick. It
// becomes a group or a belt in motion.json, as Kinora's findings do, through the same change and
// Undo. Its steps come after, on the timeline. See docs/motion.md.

type Vec3 = [number, number, number];

/** What a move you make can be. */
export type MoveKind = "slide" | "turn" | "belt";

/** How far a new slide goes, in mm, and a new turn, in degrees, until you type your own. */
export const FIRST_TRAVEL: Record<Exclude<MoveKind, "belt">, number> = { slide: 100, turn: 90 };

/**
 * A move as its card holds it while you make it. `axis` is the way it slides or carries, or the
 * axis it turns about, in the drawing's frame and of length 1. A turn goes about it through
 * `pivot`, in mm, or through the middle of its parts while that is null. `travel` is how far it
 * goes, in mm or degrees, and `drawnAt` where the drawing shows it on that travel. `speed` is a
 * belt's, in mm/s, or 0 for none.
 */
export type MoveDraft = { name: string; parts: readonly string[]; kind: MoveKind; axis: Vec3; pivot: Vec3 | null; travel: number; drawnAt: number; speed: number };

/** The way up in the drawing, as an axis of length 1. */
export const upAxis = (up: Up): Vec3 => (up === "z" ? [0, 0, 1] : [0, 1, 0]);

/** A new slide of the part at `path`, named `name`, going up: the first thing most hand-made moves are. */
export const draftOf = (path: string, name: string, up: Up): MoveDraft => ({ name, parts: [path], kind: "slide", axis: upAxis(up), pivot: null, travel: FIRST_TRAVEL.slide, drawnAt: 0, speed: 0 });

/**
 * `draft` as another kind of move: a slide and a turn start again from their own first travel, as mm
 * and degrees don't mix. A belt runs across the floor, so one that would go up runs along the longer
 * side of its parts' box as drawn (`box`) instead.
 */
export function asKind(draft: MoveDraft, kind: MoveKind, box: DrawnBox | null, up: Up): MoveDraft {
  if (kind === draft.kind) return draft;
  if (kind === "belt") {
    const upright = upAxis(up).findIndex((part) => part === 1);
    const floor = [0, 1, 2].filter((side) => side !== upright);
    const longer = box ? floor.reduce((best, side) => (box[1][side]! - box[0][side]! > box[1][best]! - box[0][best]! ? side : best)) : floor[0]!;
    const goesUp = Math.abs(draft.axis[upright]!) === 1;
    return { ...draft, kind, ...(goesUp && { axis: [0, 1, 2].map((side) => (side === longer ? 1 : 0)) as Vec3 }) };
  }
  return { ...draft, kind, travel: FIRST_TRAVEL[kind], drawnAt: 0 };
}

/** `direction` of length 1, with the noise of a picked face taken out: a part under 1e-4 is 0, and a direction that close to an axis is that axis. */
export function snapped(direction: readonly number[]): Vec3 {
  const length = Math.hypot(...direction);
  const unit = direction.map((part) => part / length);
  const square = unit.findIndex((part) => Math.abs(part) > 1 - 1e-4);
  if (square !== -1) return unit.map((part, at) => (at === square ? Math.sign(part) : 0)) as Vec3;
  const kept = unit.map((part) => (Math.abs(part) < 1e-4 ? 0 : part));
  const again = Math.hypot(...kept);
  return kept.map((part) => Number((part / again).toFixed(6)) + 0) as Vec3;
}

/** The axis `direction` lies along, such as "+X" or "−Z", or null for a slanted one. */
export function axisName(direction: Vec3): string | null {
  const square = direction.findIndex((part) => Math.abs(part) === 1);
  return square === -1 ? null : `${direction[square]! > 0 ? "+" : "−"}${"XYZ"[square]}`;
}

/** A short name for a new belt or group, from the name people read: free among `taken`. */
export function idFor(name: string, taken: ReadonlySet<string>): string {
  const base =
    name
      .normalize("NFKD")
      // The marks over letters, such as on "é", which came apart from them.
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 36)
      .replace(/-+$/, "") || "move";
  const free = (id: string) => !taken.has(id) && id !== GROUND && id !== AWAY;
  if (free(base)) return base;
  for (let n = 2; ; n++) if (free(`${base}-${n}`)) return `${base}-${n}`;
}

/** Whether `path` is `other`, or a part or sub-assembly inside it. */
const within = (path: string, other: string) => path === other || path.startsWith(`${other}/`);

/**
 * Why the part or sub-assembly at `path` can't join a move made of `parts` in `motion`, or null when
 * it can: it moves with a belt or group already, or holds one that moves on its own, or it is in
 * the move already through the sub-assembly it is in.
 */
export function cantJoin(path: string, parts: readonly string[], motion: MotionFile | null, nameOf: (path: string) => string): string | null {
  for (const mover of motion ? [...motion.belts, ...motion.groups] : []) {
    if (mover.parts.some((part) => within(path, part))) return `${nameOf(path)} moves with ${mover.name} already.`;
    if (mover.parts.some((part) => within(part, path))) return `${nameOf(path)} holds parts of ${mover.name}, which moves on its own.`;
  }
  const holder = parts.find((part) => part !== path && within(path, part));
  return holder ? `${nameOf(path)} is in ${nameOf(holder)}, which is in this move already.` : null;
}

/** `parts` with the one at `path` taken away, or added: in place of the parts of it that were there. */
export function toggled(parts: readonly string[], path: string): string[] {
  if (parts.includes(path)) return parts.filter((part) => part !== path);
  return [...parts.filter((part) => !within(part, path)), path];
}

/** The middle of a box, in mm. */
const middleOf = ([low, high]: DrawnBox): Vec3 => [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2];

/** How long `box` is along `direction`, of length 1, in mm. */
const lengthAlong = ([low, high]: DrawnBox, direction: Vec3) => direction.reduce((sum, part, axis) => sum + Math.abs(part) * (high[axis]! - low[axis]!), 0);

/** One tenth of a millimetre or degree: what a number in motion.json is rounded to. */
const round = (value: number) => Math.round(value * 10) / 10;

/**
 * The belt or group `draft` makes, with the short name `id`, for parts whose box as drawn is `box`.
 * A belt's top is the top of its parts, along the drawing's `up`. Kept by you, so it is sure.
 */
export function madeOf(draft: MoveDraft, id: string, box: DrawnBox, up: Up): Belt | Group {
  const finding = { id, name: draft.name.trim() || "Move", parts: [...draft.parts], evidence: "Made by hand on the Motion page.", sure: "high" as const };
  if (draft.kind === "belt") return { ...finding, direction: draft.axis, surface: round(box[1][up === "z" ? 2 : 1]), ...(draft.speed > 0 && { speed: draft.speed }) };
  const mover = { axis: draft.axis, travel: draft.travel, modelledAt: Math.min(draft.drawnAt, draft.travel) };
  return draft.kind === "slide" ? { ...finding, kind: "slide", ...mover } : { ...finding, kind: "turn", ...mover, origin: (draft.pivot ?? middleOf(box)).map(round) as Vec3 };
}

/** The change that adds `made` to `motion`, a belt or a group, after the ones there. */
export function adding(motion: MotionFile | null, made: Belt | Group): MotionChange {
  const { belts, groups, stations } = motion ?? EMPTY_MOTION;
  return "direction" in made ? { change: "found", belts: [...belts, made], groups, stations } : { change: "found", belts, groups: [...groups, made], stations };
}

/** Every short name a belt, group, copy or step of `motion` has. */
export function namesIn(motion: MotionFile | null): Set<string> {
  if (!motion) return new Set();
  const copies = motion.groups.flatMap((group) => (group.kind === "carried" ? (group.copies ?? []).map((copy) => copy.id) : []));
  return new Set([...motion.belts, ...motion.groups, ...motion.steps].map((found) => found.id).concat(copies));
}

/**
 * The motion to show while you make `draft`, and the arrow that shows its way on its parts: the
 * whole stroke of a slide or turn from where it is drawn, or for a belt an arrow as long as the belt,
 * across its middle. A belt shows as a slide meanwhile, so it gets the same arrow.
 */
export function previewOf(motion: MotionFile | null, draft: MoveDraft, id: string, box: DrawnBox, up: Up): { motion: MotionFile; arrow: MoveArrow } {
  const long = Math.max(lengthAlong(box, draft.axis), 1);
  const shown = draft.kind === "belt" ? (madeOf({ ...draft, kind: "slide", travel: long, drawnAt: long / 2 }, id, box, up) as Group) : (madeOf(draft, id, box, up) as Group);
  const base = motion ?? EMPTY_MOTION;
  return { motion: { ...base, groups: [...base.groups, shown] }, arrow: { group: id, from: 0, to: draft.kind === "belt" ? long : draft.travel, at: 0 } };
}
