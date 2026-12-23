import { type DrawnBox, moverOf, ownerOf, type PlayedMotion, type Timing, type TourShot, type Up } from "@kinemate/schema";
import type { CameraPose, PreviewHandle } from "@kinemate/viewer";
import type { RefObject } from "react";
import { type Follow, followOf, type ShotFrame, shotFrames } from "./tour-path";

type View = RefObject<PreviewHandle | null>;

export type TourSet = {
  /** The parts a shot frames: its own, or its step's, or none for the whole machine. */
  shotParts: (shot: TourShot) => readonly string[];
  /** The frame of each of `shots`, as the 3D view frames it now: null while no model shows. */
  framesOf: (shots: readonly TourShot[]) => ShotFrame[] | null;
  /** The parts a shot draws see-through: those it chose, or with `auto` those in the way of what it looks at, from where its camera stands at `views`. */
  glassOf: (shot: TourShot, views: () => { pose: CameraPose; at: number }[]) => readonly string[] | null;
  /** Where what a camera follows stands, once the 3D view measured the groups' `boxes`. */
  follow: Follow | undefined;
};

/** What a tour of the machine in `view` is filmed from: which parts each shot shows, where its camera stands, and what it looks through. */
export function tourSet({ view, motion, up, timing, boxes }: { view: View; motion: PlayedMotion | null; up: Up; timing: Timing; boxes?: ReadonlyMap<string, DrawnBox> }): TourSet {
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
  return {
    shotParts,
    framesOf(shots) {
      const stage = view.current;
      return stage && shotFrames(stage, shots, timing, partsOf, up === "z" ? [0, 0, 1] : [0, 1, 0], follow);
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
