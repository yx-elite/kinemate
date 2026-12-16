"use client";

import { type MotionFile, ownerOf, type Side, timing, type Tour, type TourLook, type TourShot, tourStart, tourTimes, type Up } from "@kinemate/schema";
import { type PreviewHandle, shotPose } from "@kinemate/viewer";
import { useReducedMotion } from "motion/react";
import { type RefObject, useCallback, useEffect, useMemo, useState } from "react";
import { useChoice } from "@/components/look/use-choice";
import type { History } from "@/components/model/use-history";
import { round, wordsFor } from "@/components/motion/timeline/words";
import { autoTour, compass } from "./auto-tour";
import { shotBases, useTour } from "./use-tour";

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
};

/**
 * The showcase tour of the Motion page: the builder's shots, or those made from the motion until
 * they change one, the look it shows in, and the player. Its pictures are taken while the Tour
 * card or the camera path shows them.
 */
export function useShowcase({ view, motion, placement, name, saved, lookApi, canEdit, history, ready }: Input) {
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
  const player = useTour({ view, timing: times, up, still, partsOf });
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

  const [cardOpen, setCardOpen] = useState(false);
  const [path, setPath] = useState(false);
  const pictures = usePictures(view, shots, times, up, partsOf, ready && (cardOpen || path) && player.state === null);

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
    pictures,
    partsOf,
    /** The parts a shot frames: its own, or its step's, or none for the whole machine. */
    shotParts: (shot: TourShot) => shot.parts ?? (shot.step ? partsOf(shot.step) : []),
    path,
    setPath,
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
function usePictures(view: RefObject<PreviewHandle | null>, shots: readonly TourShot[], times: ReturnType<typeof timing>, up: Up, partsOf: (step: string) => readonly string[], on: boolean) {
  const [pictures, setPictures] = useState<{ of: readonly TourShot[]; taken: readonly string[] }>({ of: NO_SHOTS, taken: [] });
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => {
      const stage = view.current;
      const bases = stage && shotBases(stage, shots, times, partsOf);
      if (!stage || !bases) return;
      const sky = up === "z" ? [0, 0, 1] : [0, 1, 0];
      const taken = stage.snapshots(
        shots.map((shot, at) => {
          const time = times.times.get(shot.step ?? "");
          return { pose: shotPose(bases[at]!, shot.move, 0.5, sky), at: time ? (time.start + time.end) / 2 : 0 };
        }),
        PICTURE_WIDTH,
      );
      setPictures({ of: shots, taken });
    }, PICTURES_AFTER);
    return () => clearTimeout(timer);
  }, [on, view, shots, times, up, partsOf]);
  // A picture stays with its shot while the others move about, until they are taken again.
  return shots.map((shot) => {
    const at = pictures.of.findIndex((other) => other.id === shot.id);
    return at >= 0 && pictures.of[at] === shot ? pictures.taken[at] : undefined;
  });
}
