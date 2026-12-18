"use client";

import { carriedThings, type DrawnBox, type MotionFile, moverOf, ownerOf, type ShotCamera, type Side, timing, type Tour, type TourLook, type TourShot, tourStart, tourTimes, type Up } from "@kinemate/schema";
import type { CameraPose, PreviewHandle } from "@kinemate/viewer";
import { useReducedMotion } from "motion/react";
import { useSearchParams } from "next/navigation";
import { type RefObject, useCallback, useEffect, useMemo, useState } from "react";
import { useChoice } from "@/components/look/use-choice";
import type { History } from "@/components/model/use-history";
import { round, wordsFor } from "@/components/motion/timeline/words";
import { autoTour, compass } from "./auto-tour";
import { followOf, type Measure, type ShotFrame, shotFrames } from "./tour-path";
import { useTour } from "./use-tour";

/** How long after the last change to the shots their pictures are taken again, in ms. */
const PICTURES_AFTER = 300;
/** How wide each picture of a shot is, in CSS pixels. */
const PICTURE_WIDTH = 120;
const NO_SHOTS: readonly TourShot[] = [];

type Input = {
  view: RefObject<PreviewHandle | null>;
  /** The motion the page shows, or null while there is none. */
  motion: MotionFile | null;
  placement: { up: Up; front: Side };
  /** The module's name, the title of the tour's first shot. */
  name: string;
  /** The tour in look.json, if the builder made one. */
  saved?: Tour;
  lookApi: string;
  canEdit: boolean;
  history: History;
  /** Whether the 3D view shows the machine, so it can take the shots' pictures. */
  ready: boolean;
  /** The groups' boxes as drawn, in mm, by group id: a shot's camera follows a group, or a part inside one, from its box. */
  boxes?: ReadonlyMap<string, DrawnBox>;
};

/** What the address says to open the tour's card with on the Motion page, as the tour's button on Model and Look does. */
export const TOUR_OPEN = "tour=open";

/**
 * The tour's card, open or shut. It opens when the address asks with `?tour=open`, which then leaves
 * the address in place, so a reload or Back doesn't open it again. It shuts when you leave Motion.
 */
function useCardOpen() {
  const address = useSearchParams();
  const asked = address.get("tour") === "open";
  const onMotion = address.get("view") === "motion";
  const [open, setOpen] = useState(asked);
  const [was, setWas] = useState({ asked, onMotion });
  if (was.asked !== asked || was.onMotion !== onMotion) {
    setWas({ asked, onMotion });
    if (asked) setOpen(true);
    else if (!onMotion) setOpen(false);
  }
  useEffect(() => {
    if (!asked) return;
    const next = new URL(window.location.href);
    next.searchParams.delete("tour");
    window.history.replaceState(null, "", next);
  }, [asked]);
  return [open, setOpen] as const;
}

/** Where the 3D view shows the parts at `paths` now, for a camera that follows a part. */
const measureIn =
  (view: RefObject<PreviewHandle | null>): Measure =>
  (paths) => {
    const stage = view.current;
    const middle = stage?.middleOf(paths);
    return stage && middle ? { middle, seconds: stage.playhead() } : null;
  };

/**
 * The showcase tour of the Motion page: the builder's shots, or those made from the motion until
 * they change one, the look it shows in, and the player. Its pictures are taken while the Tour
 * card or the camera path shows them.
 */
export function useShowcase({ view, motion, placement, name, saved, lookApi, canEdit, history, ready, boxes }: Input) {
  const choice = useChoice<Tour>(lookApi, "tour", saved, canEdit, history);
  const steps = motion?.steps;
  const times = useMemo(() => timing(steps ?? []), [steps]);
  const { up, front } = placement;
  const auto = useMemo(() => (motion ? autoTour(motion, { up, front }, times, name) : NO_SHOTS), [motion, up, front, times, name]);
  const shots = choice.chosen.shots ?? auto;
  const look: TourLook = choice.chosen.look ?? "cinema";
  /** The parts of the thing a step moves. */
  const partsOf = useCallback(
    (id: string): readonly string[] => {
      const step = motion?.steps.find((candidate) => candidate.id === id);
      if (!step || !motion) return [];
      const owner = ownerOf(step);
      return [...motion.belts, ...motion.groups].find((mover) => mover.id === owner)?.parts ?? [];
    },
    [motion],
  );
  const still = useReducedMotion() ?? false;
  // Worked out once for each cycle, never on each render: the page renders on every frame while
  // the cycle plays or the camera turns, and a long line takes a while to work out.
  const follow = useMemo(() => (motion && boxes ? followOf(motion, boxes, measureIn(view)) : undefined), [motion, boxes, view]);
  /** The frame of each of `of`, as the 3D view frames it now: null while no model shows. */
  const framesOf = (of: readonly TourShot[]) => {
    const stage = view.current;
    return stage && shotFrames(stage, of, times, partsOf, up === "z" ? [0, 0, 1] : [0, 1, 0], follow);
  };
  /** The parts a shot frames: its own, or its step's, or none for the whole machine. */
  const shotParts = (shot: TourShot) => shot.parts ?? (shot.step ? partsOf(shot.step) : []);
  /** The parts a shot looks at: what its camera follows, a group or a part inside one, or else what it frames. */
  const lookedAt = (shot: TourShot): readonly string[] => {
    const id = shot.camera?.follow;
    if (id === undefined) return shotParts(shot);
    const group = motion?.groups.find((found) => found.id === id);
    return group ? group.parts : motion && moverOf(motion.groups, id) ? [id] : [];
  };
  /** The parts a shot draws see-through: those it chose, or with `auto` those in the way of what it looks at, from where its camera stands at `views`. */
  const glassOf = (shot: TourShot, views: () => { pose: CameraPose; at: number }[]) => {
    const wanted = shot.seeThrough;
    if (wanted !== "auto") return wanted ?? null;
    const paths = lookedAt(shot);
    return view.current?.inTheWayOf(views().map((one) => ({ ...one, paths }))) ?? null;
  };
  const player = useTour({ view, timing: times, still, framesOf, glassOf });
  const length = useMemo(() => tourTimes(shots, times, tourStart(shots, times)).length, [shots, times]);
  const words = useMemo(() => (motion ? wordsFor(motion, motion.steps) : null), [motion]);
  const stepList = useMemo(
    () =>
      [...(steps ?? [])]
        .filter((step) => times.times.has(step.id))
        .sort((a, b) => times.times.get(a.id)!.start - times.times.get(b.id)!.start)
        .map((step) => {
          const { start, end } = times.times.get(step.id)!;
          return { id: step.id, label: words?.what(step) ?? step.id, detail: `${round(start)} to ${round(end)} s` };
        }),
    [steps, times, words],
  );
  const stepWords = useCallback((id: string) => stepList.find((step) => step.id === id)?.label, [stepList]);
  const sides = useMemo(() => compass(up, front), [up, front]);
  /** What a shot's camera can follow: the carried things first, then the slides and turns. */
  const followable = useMemo(
    () => (motion ? [...carriedThings(motion.groups).map(({ id, name }) => ({ value: id, label: name })), ...motion.groups.flatMap((group) => (group.kind === "carried" ? [] : [{ value: group.id, label: group.name }]))] : []),
    [motion],
  );

  const [cardOpen, setCardOpen] = useCardOpen();
  const [path, setPath] = useState(false);
  const pictures = usePictures(view, shots, times, framesOf, ready && (cardOpen || path) && player.state === null);

  return {
    player,
    shots,
    look,
    /** Whether the shots are those made from the motion. */
    made: choice.chosen.shots === undefined,
    length,
    timing: times,
    steps: stepList,
    stepWords,
    sides,
    /**
     * What a shot's camera can follow: the carried things and the slides and turns, then the part it
     * follows `now` and the part `selected` on the stage, each with the group that moves it, when one does.
     */
    followChoices(now: string | undefined, selected: { path: string; name: string } | null) {
      const parts = [...(now ? [{ path: now, name: now.split("/").at(-1) ?? now }] : []), ...(selected ? [selected] : [])];
      const listed = new Set(followable.map(({ value }) => value));
      return [
        ...followable,
        ...parts.flatMap(({ path, name }) => {
          const group = motion && !listed.has(path) ? moverOf(motion.groups, path) : undefined;
          listed.add(path);
          return group ? [{ value: path, label: name, detail: group.name }] : [];
        }),
      ];
    },
    pictures,
    framesOf,
    /**
     * Where the camera stands now, in mm in the drawing's axes, as a pose for the camera of `shot`:
     * for one that follows something, set back to where that stood as the shot's step starts.
     * Null while no model shows.
     */
    viewFor(shot: TourShot): ShotCamera["start"] | null {
      const stage = view.current;
      const pose = stage?.pose();
      if (!stage || !pose) return null;
      const id = shot.camera?.follow;
      const [now, then] = id && follow ? [follow(id, stage.playhead()), follow(id, times.times.get(shot.step ?? "")?.start ?? 0)] : [null, null];
      const mm = (point: readonly number[]) => [0, 1, 2].map((axis) => Math.round((point[axis]! - (now && then ? now[axis]! - then[axis]! : 0)) * 1000)) as [number, number, number];
      return { position: mm(pose.position), target: mm(pose.target) };
    },
    shotParts,
    path,
    setPath,
    cardOpen,
    setCardOpen,
    /** Plays the tour from shot `from`. */
    play: (from = 0) => player.play(shots, from),
    /** Keeps `next` as the tour's shots, or the ones made from the motion again for null. */
    changeShots: (next: readonly TourShot[] | null) => choice.change(next ? { ...choice.chosen, shots: [...next] } : choice.chosen.look ? { look: choice.chosen.look } : {}),
    changeLook: (next: TourLook) => choice.change({ ...choice.chosen, look: next }),
  };
}

export type Showcase = ReturnType<typeof useShowcase>;

/**
 * A picture of each shot, as its camera sees it halfway through its move with the cycle halfway
 * through its step, taken while `on`, shortly after the shots last changed. Undefined until taken.
 */
function usePictures(view: RefObject<PreviewHandle | null>, shots: readonly TourShot[], times: ReturnType<typeof timing>, framesOf: (shots: readonly TourShot[]) => ShotFrame[] | null, on: boolean) {
  const [pictures, setPictures] = useState<{ of: readonly TourShot[]; taken: readonly string[] }>({ of: NO_SHOTS, taken: [] });
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => {
      const stage = view.current;
      const frames = framesOf(shots);
      if (!stage || !frames) return;
      const taken = stage.snapshots(
        shots.map((shot, at) => {
          const time = times.times.get(shot.step ?? "");
          const middle = time ? (time.start + time.end) / 2 : 0;
          return { pose: frames[at]!(0.5, middle), at: middle };
        }),
        PICTURE_WIDTH,
      );
      setPictures({ of: shots, taken });
    }, PICTURES_AFTER);
    return () => clearTimeout(timer);
  }, [on, view, shots, times, framesOf]);
  // A picture stays with its shot while the others move about, until they are taken again.
  return shots.map((shot) => {
    const at = pictures.of.findIndex((other) => other.id === shot.id);
    return at >= 0 && pictures.of[at] === shot ? pictures.taken[at] : undefined;
  });
}
