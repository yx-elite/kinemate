import { carriedThings, dollyOf, type DrawnBox, type FilmHiding, filmHides, inside, ownerOf, type Places, type PlayedMotion, placesOf, type ShotWalk, type Side, type StepTime, type Timing, type TourShot, type Up, VIEW_PARTS_MAX, walkOf } from "@kinemate/schema";
import type { CameraPose, PreviewHandle } from "@kinemate/viewer";
import type { RefObject } from "react";
import { type Follow, followOf } from "@/lib/tour-follow";
import { sidesFromFront } from "./auto-tour";
import { clearShot, heldPose, movedWith, onFloor, type ShotFrame, shotFrames, type ShotView, wayOf, withCuts } from "./tour-path";
import { type Bump, bumpsOf, looksAt, tallOf } from "./walk-edits";

type View = RefObject<PreviewHandle | null>;

/** A shot as its camera gets there, halfway through, and as it ends. */
type Views = readonly ShotView[];

export type TourSet = {
  /** What the film leaves out while `shot` is on screen: the one sum that every film and every picture of a shot goes by. */
  hidingOf: (shot?: TourShot) => FilmHiding;
  /** The parts a shot frames: its own, or its step's, or none for the whole machine. */
  shotParts: (shot: TourShot) => readonly string[];
  /** The frame of each of `shots`, as the 3D view frames it now, for its own box or for a picture of the shape `picture`: null while no model shows. What the tour hides moves no camera. */
  framesOf: (shots: readonly TourShot[], picture?: number) => ShotFrame[] | null;
  /**
   * Has the 3D view look along the tour `shots` Kinemate made, in small steps, so the page can draw in
   * between: gives them each from a side with a clear view, and with a cut in place of each glide
   * that would fly past a part. The first steps each give the next shot as it will be, but for the way
   * into it. Null while no model shows.
   */
  settle: (shots: readonly TourShot[]) => Generator<TourShot | undefined, TourShot[] | null>;
  /** The parts a shot draws see-through: those it chose, or with `auto` those in the way of what it looks at, from where its camera stands at `views`, and what it walks through. */
  glassOf: (shot: TourShot, views: () => Views) => readonly string[] | null;
  /** The walk of a shot whose camera walks, with its points on the floor as the machine stands on it now. */
  walkIn: (shot: TourShot) => ShotWalk | undefined;
  /** What the camera of a shot that walks goes through, from where it stands at `views`. */
  walksInto: (shot: TourShot, views: Views) => Bump[];
  /**
   * Where a camera that holds still stands to show a thing now, from the direction `from`: a group or a
   * carried thing by its id, a copy too, or a part or sub-assembly by its path. Null while it doesn't show.
   */
  holdOn: (id: string, from: readonly [number, number, number]) => CameraPose | null;
  /** The parts of a group or a carried thing by its id, or a part or sub-assembly by its path. A copy has none of its own. */
  partsAt: (id: string) => readonly string[];
  /** Which way is up in the machine's own frame. */
  sky: readonly number[];
  /** Where what a camera follows stands, once the 3D view measured the groups' `boxes`. */
  follow: Follow | undefined;
};

/** The parts of all that stands on `holder` at `t` seconds, such as a pallet on a belt and the cartons on it. A copy has no parts of its own. */
function ridersOf(motion: PlayedMotion, places: Places, holder: string, t: number): string[] {
  return carriedThings(motion.groups).flatMap(({ id, parts, copyOf }) => {
    const place = places.thing(id, t);
    return place?.on === holder && place.shown > 0 ? [...(copyOf === undefined ? parts : []), ...ridersOf(motion, places, id, t)] : [];
  });
}

/** The machine a tour is filmed from: where it shows, its cycle, how it stands and the groups' boxes, once the 3D view measured them. */
export type FilmedFrom = { view: View; motion: PlayedMotion | null; placement: { up: Up; front: Side }; timing: Timing; boxes?: ReadonlyMap<string, DrawnBox> };

/** What a tour hides in every shot, and the `fasteners` that hide as a group, by a switch that is no tour's own. */
export type TourHides = { hides?: readonly string[]; fasteners: readonly string[] };

/** What a tour of the machine in `view` is filmed from: which parts each shot shows, where its camera stands, what it looks through and what it leaves out. */
export function tourSet({ view, motion, placement: { up, front }, timing, boxes, hidden: { hides, fasteners } }: FilmedFrom & { hidden: TourHides }): TourSet {
  const known = new WeakMap<TourShot, FilmHiding>();
  const whole = filmHides({ hides }, undefined, fasteners);
  const hidingOf: TourSet["hidingOf"] = (shot) => {
    if (!shot?.hides && !shot?.shows) return whole;
    const found = known.get(shot) ?? filmHides({ hides }, shot, fasteners);
    known.set(shot, found);
    return found;
  };
  /** Runs `run` with the machine as the film shows it in `shot`. */
  const inShot = <T,>(shot: TourShot, run: () => T): T => (view.current ? view.current.hiddenAs(hidingOf(shot), run) : run());
  const follow = motion && boxes ? followOf(motion, boxes, (path) => view.current?.measure([path]) ?? null) : undefined;
  /** The parts of the thing a step moves. */
  const partsOf = (id: string): readonly string[] => {
    const step = motion?.steps.find((candidate) => candidate.id === id);
    if (!step || !motion) return [];
    const owner = ownerOf(step);
    return [...motion.belts, ...motion.groups].find((mover) => mover.id === owner)?.parts ?? [];
  };
  const shotParts = (shot: TourShot) => shot.parts ?? (shot.step ? partsOf(shot.step) : []);
  const carried = carriedThings(motion?.groups ?? []);
  const partsAt: TourSet["partsAt"] = (id) => (carried.some((thing) => thing.id === id && thing.copyOf !== undefined) ? [] : (motion?.groups.find((group) => group.id === id)?.parts ?? [id]));
  /** What a shot looks at in each of its `views`: what its camera follows, or else what it frames. One that walks straight ahead looks at nothing, so that view goes. */
  const looking = (shot: TourShot, views: Views) => {
    const [walk, follows] = [walkOf(shot), dollyOf(shot)?.follow];
    if (!walk) return views.map((one) => ({ ...one, paths: follows === undefined ? shotParts(shot) : partsAt(follows) }));
    return views.flatMap((one) => {
      const looks = looksAt(walk, one.u);
      return looks === undefined ? [] : [{ ...one, paths: partsAt(looks) }];
    });
  };
  const walkIn: TourSet["walkIn"] = (shot) => {
    const [stage, walk] = [view.current, walkOf(shot)];
    return stage && walk ? onFloor(stage, walk) : walk;
  };
  /** The parts that the points of a walk look at. */
  const lookedAt = ({ points }: ShotWalk) => points.flatMap(({ looks }) => (looks === undefined ? [] : partsAt(looks)));
  const walksInto: TourSet["walksInto"] = (shot, views) => {
    const [stage, walk] = [view.current, walkIn(shot)];
    if (!stage || !walk) return [];
    const [first, half, last] = views.map(({ at }) => at);
    return inShot(shot, () => bumpsOf(wayOf(walk), [first!, half!, last!], (places, at) => stage.walksInto(places, tallOf(walk.eye), at, lookedAt(walk))));
  };
  const sky = up === "z" ? [0, 0, 1] : [0, 1, 0];
  /** Runs `run` with only the fasteners hidden. Cameras are placed so: none of them moves as the film hides another part, also one that its shot is about. */
  const placing = <T,>(run: (stage: PreviewHandle) => T): T | undefined => {
    const stage = view.current;
    return stage?.hiddenAs({ hides: fasteners, shows: [] }, () => run(stage));
  };
  const framesOf: TourSet["framesOf"] = (shots, picture) => placing((stage) => shotFrames(stage, shots, timing, partsOf, sky, follow, picture)) ?? null;
  return {
    hidingOf,
    shotParts,
    framesOf,
    *settle(shots) {
      const moving = motion ? [...motion.belts, ...motion.groups].flatMap(({ parts }) => parts) : [];
      const places = motion && placesOf(motion, boxes);
      /** `shot` with what its belt carries in the picture too: a pallet is often far bigger than the belt under it. */
      const loaded = (shot: TourShot, { start, end }: StepTime): TourShot => {
        const step = motion?.steps.find(({ id }) => id === shot.step);
        const riders = motion && places && step?.do === "run" ? ridersOf(motion, places, step.belt, (start + end) / 2) : [];
        const parts = [...shotParts(shot), ...riders];
        return riders.length > 0 && parts.length <= VIEW_PARTS_MAX ? { ...shot, parts } : shot;
      };
      const clear: TourShot[] = [];
      for (const shot of shots) {
        const time = timing.times.get(shot.step ?? "");
        const sides = [shot.from, ...sidesFromFront(up, front).filter((side) => side.join() !== shot.from.join())];
        const full = time ? loaded(shot, time) : shot;
        const looked = (time && placing((stage) => clearShot(stage, full, sides, { paths: shotParts(full), time, moving, sky }))) ?? shot;
        clear.push(looked);
        yield looked;
      }
      const frames: ShotFrame[] = [];
      for (const shot of clear) {
        const [frame] = framesOf([shot]) ?? [];
        if (!frame) return null;
        frames.push(frame);
        yield;
      }
      return yield* withCuts(clear, frames, timing, (way, seconds) => placing((stage) => stage.fliesPast(way, seconds)) ?? false);
    },
    glassOf(shot, views) {
      const wanted = shot.seeThrough;
      if (wanted !== "auto") return wanted ?? null;
      if (!view.current) return null;
      const [from, walk] = [views(), walkOf(shot)];
      // What it looks at anywhere on its way stays solid, also where it walks through it.
      const solid = walk ? lookedAt(walk) : [];
      const { current: stage } = view;
      const met = [...inShot(shot, () => stage.inTheWayOf(looking(shot, from))), ...walksInto(shot, from).map(({ path }) => path)];
      return [...new Set(met)].filter((path) => !solid.some((part) => inside(path, part)));
    },
    walkIn,
    walksInto,
    holdOn(id, from) {
      const stage = view.current;
      if (!stage) return null;
      const copied = carried.find((thing) => thing.id === id)?.copyOf;
      const pose = placing(() => heldPose(stage, partsAt(copied ?? id), from, sky)) ?? null;
      if (!pose || copied === undefined) return pose;
      // A copy looks as the thing it copies does, from where the copy stands.
      const [there, own] = [copied, id].map((thing) => follow?.(thing, stage.playhead()));
      return there && own ? movedWith(pose, there, own) : pose;
    },
    partsAt,
    sky,
    follow,
  };
}
