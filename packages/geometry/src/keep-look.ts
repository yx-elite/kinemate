import { type LookFile, type Materials, type MotionStep, newPaths, ownerOf, type SavedView, type SectionCut, type TourShot } from "@kinemate/schema";
import { dot, isStill, type Move, movedPoint, type Point, turned } from "@kinemate/schema/moves";
import { findAll, type KeptMotion, type Revisions } from "./keep-motion.ts";
import { pointAfter, round } from "./part-fates.ts";

/**
 * Puts a look on the parts of a newer revision. A part that is gone leaves its list. A camera follows
 * what it shows, and else the whole machine. What a thing that moves is told apart by, its id, stays.
 */
export function keepLook(revisions: Revisions, kept: KeptMotion, look: LookFile, steps: readonly MotionStep[]): LookFile {
  const find = newPaths(kept.match);
  const { materials, fasteners, views, tours, ...rest } = look;
  const listed = <Key extends string>(key: Key, paths: readonly string[] | undefined) => {
    const now = findAll(find, paths);
    return (now ? { [key]: now } : {}) as Partial<Record<Key, string[]>>;
  };
  /** What a camera looks at or goes with: a thing that moves, by its id, or a part, by its path. */
  const shown = (what: string) => (kept.older.under(what).length > 0 ? find(what) : what);

  const view = ({ parts, cut, ...saved }: SavedView): SavedView => {
    // A saved view is in metres.
    const went = kept.wentWith(parts ?? []).map((value, at) => (at % 4 === 3 ? value / 1000 : value));
    return { ...saved, position: pointAfter(went, saved.position, 6), target: pointAfter(went, saved.target, 6), ...listed("parts", parts), ...(cut && { cut: cutAfter(went, cut) }) };
  };
  const shot = ({ parts, camera, seeThrough, hides, shows, ...saved }: TourShot): TourShot => {
    const step = steps.find(({ id }) => id === saved.step);
    const follow = camera && "start" in camera ? camera.follow : undefined;
    // A walk stays on its floor.
    const went = kept.wentWith(camera && "points" in camera ? [] : follow !== undefined ? [follow] : (parts ?? (step ? [ownerOf(step)] : [])));
    const pose = ({ position, target }: { position: Point; target: Point }) => ({ position: pointAfter(went, position), target: pointAfter(went, target) });
    const following = follow === undefined ? null : shown(follow);
    return {
      ...saved,
      ...listed("parts", parts),
      ...listed("hides", hides),
      ...listed("shows", shows),
      ...(seeThrough === "auto" ? { seeThrough } : listed("seeThrough", seeThrough)),
      ...(camera && {
        camera:
          "start" in camera
            ? { start: pose(camera.start), end: pose(camera.end), ...(following !== null && { follow: following }) }
            : { ...camera, points: camera.points.map(({ at, looks }) => { const now = looks === undefined ? null : shown(looks); return { at: pointAfter(went, at), ...(now !== null && { looks: now }) }; }) },
      }),
    };
  };
  return {
    ...rest,
    ...(materials && { materials: { ...materials, ...(materials.byPart && { byPart: byPartNow(kept, materials.byPart) }) } }),
    ...(fasteners && { fasteners: marksNow(revisions, kept, fasteners) }),
    ...(views && { views: views.map(view) }),
    ...(tours && { tours: tours.map(({ shots, hides, ...tour }) => ({ ...tour, ...listed("hides", hides), ...(shots && { shots: shots.map(shot) }) })) }),
  };
}

/** A cut after `move`: its way turned, and its plane where a point on it went. */
function cutAfter(move: Move, { normal, at }: SectionCut): SectionCut {
  if (isStill(move)) return { normal, at };
  const way = turned(move, normal);
  return { normal: [...way], at: round(dot(movedPoint(move, [normal[0] * at, normal[1] * at, normal[2] * at]), way), 6) };
}

/** A part's material goes to every copy of its shape, so when the copy it was chosen on is gone, another one that is still there keeps it. */
function byPartNow({ older, fates, match }: KeptMotion, byPart: NonNullable<Materials["byPart"]>): NonNullable<Materials["byPart"]> {
  const find = newPaths(match);
  const now = Object.fromEntries(Object.entries(byPart).flatMap(([path, choice]) => { const is = find(path); return is ? [[is, choice]] : []; }));
  for (const [path, choice] of Object.entries(byPart)) {
    if (find(path)) continue;
    const shapes = new Set(older.under(path).map((part) => older.part.get(part)!.shape));
    for (const shape of shapes) {
      const copy = [...fates.values()].find(({ old, now: is }) => is && old.shape === shape)?.now;
      if (copy) now[copy.path] ??= choice;
    }
  }
  return now;
}

/** The answers about fasteners go by a part's name, so a part with a new name takes its answer along. */
function marksNow({ before, after }: Revisions, { fates }: KeptMotion, marks: NonNullable<LookFile["fasteners"]>): NonNullable<LookFile["fasteners"]> {
  const now = new Map(Object.entries(marks));
  for (const { old, now: is } of fates.values()) {
    const [was, name] = [before.shapes[old.shape]!.name, is && after.shapes[is.shape]!.name];
    if (name !== undefined && !now.has(name) && now.has(was)) now.set(name, now.get(was)!);
  }
  // Built from entries, so a name such as "__proto__" is kept as a name too.
  return Object.fromEntries(now);
}
