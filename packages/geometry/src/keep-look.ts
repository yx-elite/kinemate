import { cyclesOf, FIRST_CYCLE, type LookFile, type Materials, type MotionStep, ownerOf, type SavedMotion, type SavedView, type SectionCut, type Tour, type TourShot, VIEW_PARTS_MAX } from "@kinemate/schema";
import { dot, isStill, type Move, movedPoint, type Point, turned } from "@kinemate/schema/moves";
import type { KeptMotion, Revisions } from "./keep-motion.ts";
import { pointAfter, round } from "./part-fates.ts";

/**
 * Puts a look on the parts of a newer revision. A part that is gone leaves its list, and one that is hidden
 * stays hidden, wherever it is now. A camera follows what it shows, and else the whole machine. What a thing
 * that moves is told apart by, its id, stays.
 */
export function keepLook(revisions: Revisions, kept: KeptMotion, look: LookFile, motion: SavedMotion | null): LookFile {
  const { older, find, say } = kept;
  const { materials, fasteners, views, tours, ...rest } = look;
  /** A list under its key, or nothing when it is empty: a file has no empty list. */
  const list = <Key extends string>(key: Key, paths: readonly string[]) => (paths.length > 0 ? { [key]: paths } : {}) as Partial<Record<Key, string[]>>;
  const saidOf = <What extends string>(what: What, paths: readonly string[] = []) => paths.map((path) => [path, what] as const);
  /** The new names of what a view or a shot shows. Of a sub-assembly that came apart, the biggest pieces, as many as fit. */
  const shown = (paths: readonly string[] | undefined) => {
    const now = [...say(new Map(saidOf("shown", paths))).keys()];
    return now.length > VIEW_PARTS_MAX ? now.sort((a, b) => kept.newer.under(b).length - kept.newer.under(a).length).slice(0, VIEW_PARTS_MAX) : now;
  };
  /** The new names of what a tour or a shot of it hides, and shows again. */
  const hidden = ({ hides, shows }: Pick<TourShot, "hides" | "shows">) => {
    const now = [...say(new Map<string, "hidden" | "shown">([...saidOf("hidden", hides), ...saidOf("shown", shows)]), "hidden")];
    const only = (what: string) => now.flatMap(([path, is]) => (is === what ? [path] : []));
    return { ...list("hides", only("hidden")), ...list("shows", only("shown")) };
  };
  /** What a camera looks at or goes with: a thing that moves, by its id, or a part, by its path. */
  const seen = (what: string) => (older.under(what).length > 0 ? (find(what) ?? shown([what])[0]) : what);

  const view = ({ parts, cut, ...saved }: SavedView): SavedView => {
    // A saved view is in metres.
    const went = kept.wentWith(parts ?? []).map((value, at) => (at % 4 === 3 ? value / 1000 : value));
    return { ...saved, position: pointAfter(went, saved.position, 6), target: pointAfter(went, saved.target, 6), ...list("parts", shown(parts)), ...(cut && { cut: cutAfter(went, cut) }) };
  };
  /** A shot of a tour whose cycle has these `steps`. */
  const shotAmong = (steps: readonly MotionStep[]) => ({ parts, camera, seeThrough, hides, shows, ...saved }: TourShot): TourShot => {
    const step = steps.find(({ id }) => id === saved.step);
    const follow = camera && "start" in camera ? camera.follow : undefined;
    // A walk stays on its floor.
    const went = kept.wentWith(camera && "points" in camera ? [] : follow !== undefined ? [follow] : (parts ?? (step ? [ownerOf(step)] : [])));
    const pose = ({ position, target }: { position: Point; target: Point }) => ({ position: pointAfter(went, position), target: pointAfter(went, target) });
    const following = follow && seen(follow);
    return {
      ...saved,
      from: sideAfter(went, saved.from),
      ...list("parts", shown(parts)),
      ...hidden({ hides, shows }),
      ...(seeThrough === "auto" ? { seeThrough } : list("seeThrough", shown(seeThrough))),
      ...(camera && {
        camera:
          "start" in camera
            ? { start: pose(camera.start), end: pose(camera.end), ...(following && { follow: following }) }
            : { ...camera, points: camera.points.map(({ at, looks }) => { const now = looks && seen(looks); return { at: pointAfter(went, at), ...(now && { looks: now }) }; }) },
      }),
    };
  };
  const stepsOf = ({ cycle = FIRST_CYCLE }: Pick<Tour, "cycle">) => cyclesOf(motion).find(({ id }) => id === cycle)?.steps ?? [];
  return {
    ...rest,
    ...(materials && { materials: { ...materials, ...(materials.byPart && { byPart: byPartNow(kept, materials.byPart) }) } }),
    ...(fasteners && { fasteners: marksNow(revisions, kept, fasteners) }),
    ...(views && { views: views.map(view) }),
    ...(tours && { tours: tours.map(({ shots, hides, ...tour }) => ({ ...tour, ...hidden({ hides }), ...(shots && { shots: shots.map(shotAmong(stepsOf(tour))) }) })) }),
  };
}

/** The side a shot looks from after `move`, as the nearest face, edge or corner of the view cube. */
function sideAfter(move: Move, from: TourShot["from"]): TourShot["from"] {
  const way = turned(move, from);
  const most = Math.max(...way.map(Math.abs));
  return way.map((value) => Math.round(value / most) + 0) as TourShot["from"];
}

/** A cut after `move`: its way turned, and its plane where a point on it went. */
function cutAfter(move: Move, { normal, at }: SectionCut): SectionCut {
  if (isStill(move)) return { normal, at };
  const way = turned(move, normal);
  return { normal: [...way], at: round(dot(movedPoint(move, [normal[0] * at, normal[1] * at, normal[2] * at]), way), 6) };
}

/** A part's material goes to every copy of its shape, so when the copy it was chosen on is gone, another one that is still there keeps it. */
function byPartNow({ older, fates, say }: KeptMotion, byPart: NonNullable<Materials["byPart"]>): NonNullable<Materials["byPart"]> {
  const from = say(new Map(Object.keys(byPart).map((path) => [path, path])));
  const names = Map.groupBy(from.keys(), (path) => from.get(path)!);
  /** Copies that are still there of the parts at `path`, with no choice of their own. */
  const copiesOf = (path: string) => {
    const shapes = new Set(older.under(path).map((part) => older.part.get(part)!.shape));
    return [...shapes].flatMap((shape) => [...fates.values()].find(({ old, now }) => now && old.shape === shape)?.now?.path ?? []).filter((copy) => !from.has(copy));
  };
  // The last choice for a shape shows, a sub-assembly's before a part's (`inDrawingOrder` in the viewer). One that
  // came apart is a choice for parts now, so they are written in that order.
  const depth = (path: string) => (older.part.has(path) ? Infinity : path.split("/").length);
  const now = new Map<string, NonNullable<Materials["byPart"]>[string]>();
  for (const path of Object.keys(byPart).sort((a, b) => (depth(a) === depth(b) ? 0 : depth(a) - depth(b)))) {
    for (const name of names.get(path) ?? copiesOf(path)) {
      now.delete(name);
      now.set(name, byPart[path]!);
    }
  }
  return Object.fromEntries(now);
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
