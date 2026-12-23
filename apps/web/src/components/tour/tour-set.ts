import { carriedThings, type DrawnBox, moverOf, ownerOf, type Places, type PlayedMotion, placesOf, type Side, type StepTime, type Timing, type TourShot, type Up, VIEW_PARTS_MAX } from "@kinemate/schema";
import type { CameraPose, PreviewHandle } from "@kinemate/viewer";
import type { RefObject } from "react";
import { sidesFromFront } from "./auto-tour";
import { clearShot, type Follow, followOf, type ShotFrame, shotFrames, withCuts } from "./tour-path";

type View = RefObject<PreviewHandle | null>;

export type TourSet = {
  /** The parts a shot frames: its own, or its step's, or none for the whole machine. */
  shotParts: (shot: TourShot) => readonly string[];
  /** The frame of each of `shots`, as the 3D view frames it now, for its own box or for a picture of the shape `picture`: null while no model shows. */
  framesOf: (shots: readonly TourShot[], picture?: number) => ShotFrame[] | null;
  /**
   * Has the 3D view look along the tour `shots` Kinemate made, in small steps, so the page can draw in
   * between: gives them each from a side with a clear view, and with a cut in place of each glide
   * that would fly past a part. The first steps each give the next shot as it will be, but for the way
   * into it. Null while no model shows.
   */
  settle: (shots: readonly TourShot[]) => Generator<TourShot | undefined, TourShot[] | null>;
  /** The parts a shot draws see-through: those it chose, or with `auto` those in the way of what it looks at, from where its camera stands at `views`. */
  glassOf: (shot: TourShot, views: () => { pose: CameraPose; at: number }[]) => readonly string[] | null;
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

/** What a tour of the machine in `view` is filmed from: which parts each shot shows, where its camera stands, and what it looks through. */
export function tourSet({ view, motion, placement: { up, front }, timing, boxes }: { view: View; motion: PlayedMotion | null; placement: { up: Up; front: Side }; timing: Timing; boxes?: ReadonlyMap<string, DrawnBox> }): TourSet {
  const follow =
    motion && boxes
      ? followOf(motion, boxes, (paths) => {
          const stage = view.current;
          const middle = stage?.middleOf(paths);
          return stage && middle ? { middle, seconds: stage.playhead() } : null;
        })
      : undefined;
  /** The parts of the thing a step moves. */
  const partsOf = (id: string): readonly string[] => {
    const step = motion?.steps.find((candidate) => candidate.id === id);
    if (!step || !motion) return [];
    const owner = ownerOf(step);
    return [...motion.belts, ...motion.groups].find((mover) => mover.id === owner)?.parts ?? [];
  };
  const shotParts = (shot: TourShot) => shot.parts ?? (shot.step ? partsOf(shot.step) : []);
  /** The parts a shot looks at: what its camera follows, a group or a part inside one, or else what it frames. */
  const lookedAt = (shot: TourShot): readonly string[] => {
    const id = shot.camera?.follow;
    if (id === undefined) return shotParts(shot);
    const group = motion?.groups.find((found) => found.id === id);
    return group ? group.parts : motion && moverOf(motion.groups, id) ? [id] : [];
  };
  const sky = up === "z" ? [0, 0, 1] : [0, 1, 0];
  const framesOf: TourSet["framesOf"] = (shots, picture) => view.current && shotFrames(view.current, shots, timing, partsOf, sky, follow, picture);
  return {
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
        const [stage, time] = [view.current, timing.times.get(shot.step ?? "")];
        const sides = [shot.from, ...sidesFromFront(up, front).filter((side) => side.join() !== shot.from.join())];
        const full = time ? loaded(shot, time) : shot;
        const looked = stage && time ? clearShot(stage, full, sides, { paths: shotParts(full), time, moving, sky }) : shot;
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
      return yield* withCuts(clear, frames, timing, (way, seconds) => view.current?.fliesPast(way, seconds) ?? false);
    },
    glassOf(shot, views) {
      const wanted = shot.seeThrough;
      if (wanted !== "auto") return wanted ?? null;
      const paths = lookedAt(shot);
      return view.current?.inTheWayOf(views().map((one) => ({ ...one, paths }))) ?? null;
    },
    follow,
  };
}
