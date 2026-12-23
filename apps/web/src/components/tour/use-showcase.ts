"use client";

import { carriedThings, type DrawnBox, type MotionFile, moverOf, onLine, type ShotCamera, type Side, timing, type Tour, type TourLook, type TourShot, type Up } from "@kinemate/schema";
import type { PreviewHandle } from "@kinemate/viewer";
import { useReducedMotion } from "motion/react";
import { useSearchParams } from "next/navigation";
import { type RefObject, useCallback, useEffect, useEffectEvent, useMemo, useState } from "react";
import { useChoice } from "@/components/look/use-choice";
import type { History } from "@/components/model/use-history";
import { round, wordsFor } from "@/components/motion/timeline/words";
import { autoTour, compass } from "./auto-tour";
import { whenQuiet } from "./quiet";
import { alongWith, inMm } from "./tour-path";
import { useSettled } from "./use-settled";
import { useTour } from "./use-tour";
import { useTourSet } from "./use-tour-set";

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
  /** Whether the 3D view shows the machine, so a tour can be filmed. */
  ready: boolean;
  /** The groups' boxes as drawn, in mm, by group id: a shot's camera follows a group, or a part inside one, from its box. */
  boxes?: ReadonlyMap<string, DrawnBox>;
};

/** What the address says to play the tour with on the Motion page, as the tour's button on Model and Look does. */
export const TOUR_PLAY = "tour=play";

/** Whether the address asks to play the tour, until `done`: what it asked then leaves it in place, so a reload or Back doesn't play it again. */
function useAsked(): [boolean, () => void] {
  const [heard, setHeard] = useState(false);
  const asked = useSearchParams().get("tour") === "play";
  if (!asked && heard) setHeard(false);
  const done = useCallback(() => {
    setHeard(true);
    const next = new URL(window.location.href);
    next.searchParams.delete("tour");
    window.history.replaceState(null, "", next);
  }, []);
  return [asked && !heard, done];
}

/**
 * The showcase tour of the Motion page: the builder's shots, or those made from the motion until
 * they change one, the look it shows in, and the player that shows it on the whole stage.
 */
export function useShowcase({ view, motion, placement, name, saved, lookApi, canEdit, history, ready, boxes }: Input) {
  const choice = useChoice<Tour>(lookApi, "tour", saved, canEdit, history);
  const steps = motion?.steps;
  const times = useMemo(() => timing(steps ?? []), [steps]);
  const { up, front } = placement;
  const auto = useMemo(() => (motion ? autoTour(motion, { up, front }, times, name) : NO_SHOTS), [motion, up, front, times, name]);
  /** The look someone who only watches picked, for themselves: the builder's shots still come in under it. */
  const [ownLook, setOwnLook] = useState<TourLook>();
  const look: TourLook = (canEdit ? undefined : ownLook) ?? choice.chosen.look ?? "cinema";
  const still = useReducedMotion() ?? false;
  const { shotParts, framesOf, settle, glassOf, follow } = useTourSet(view, motion, placement, times, boxes);
  const own = choice.chosen.shots;
  // The tour is known only once the 3D view measured the moving things, as it looks at them and follows them.
  const on = ready && motion !== null && boxes !== undefined;
  const made = useSettled(auto, settle, on && own === undefined, { soon: whenQuiet });
  // The builder's shots stand on the line from the start. Only a change of theirs writes that down.
  const placed = useMemo(() => own && onLine(own, times), [own, times]);
  const shots = placed ?? made.shots;
  const settled = () => placed ?? made.now();
  /** When a step starts, or the cycle for no step. */
  const startOf = (step: string | undefined) => times.times.get(step ?? "")?.start ?? 0;
  const player = useTour({ view, timing: times, still, framesOf, glassOf });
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
  /** Plays the tour on the whole stage, from its shot of the id `first`, or from its start. */
  const play = (first?: string) => player.play(settled(), first);
  const [asked, heard] = useAsked();
  const canPlay = on && shots.length > 0;
  const start = useEffectEvent(() => {
    heard();
    play();
  });
  useEffect(() => {
    if (!asked || !canPlay) return;
    // Once the page has drawn, so the stage has its size.
    const frame = requestAnimationFrame(() => start());
    return () => cancelAnimationFrame(frame);
  }, [asked, canPlay]);

  return {
    player,
    motion,
    /** The tour's shots on its line: the builder's, or those made from the motion. */
    shots,
    /** The same, with a tour made from the motion looked along by the 3D view: what a change starts from. */
    settled,
    /** Whether the 3D view can frame them: it shows the machine and measured what moves. */
    ready: on,
    /** Whether those are the ones in `shots`. */
    known: own !== undefined || made.done,
    /** The shots of a tour made from the motion, each as soon as it is looked along. */
    looked: made.looked,
    /** Whether that happens right now, a shot at a time, instead of once nothing moves on the page. */
    hurry: made.rush,
    /** The builder's own shots as they are kept, or undefined for a tour made from the motion. */
    own,
    look,
    /** Whether the shots are those made from the motion. */
    made: own === undefined,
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
    framesOf,
    glassOf,
    /**
     * Where the camera stands now, in mm in the drawing's axes, as a pose for a shot's own camera. For one
     * that follows `follow`, it is set back to where that stood as the shot's step starts. Null while no
     * model shows.
     */
    viewFor(step: string | undefined, follows?: string): ShotCamera["start"] | null {
      const stage = view.current;
      const pose = stage?.pose();
      if (!stage || !pose) return null;
      return follows ? alongWith(inMm(pose), follow, follows, stage.playhead(), startOf(step)) : inMm(pose);
    },
    /** The camera of a shot of the step `was`, for the step `now` in its place: one that follows something goes along to where that stands as the other step starts. */
    cameraAt({ start, end, follow: follows }: ShotCamera, was: string | undefined, now: string | undefined): ShotCamera {
      if (follows === undefined) return { start, end };
      const at = (pose: ShotCamera["start"]) => alongWith(pose, follow, follows, startOf(was), startOf(now));
      return { start: at(start), end: at(end), follow: follows };
    },
    shotParts,
    play,
    /** Keeps `next` as the tour's shots, or the ones made from the motion again for null. */
    changeShots: (next: readonly TourShot[] | null) => choice.change(next ? { ...choice.chosen, shots: [...next] } : choice.chosen.look ? { look: choice.chosen.look } : {}),
    changeLook: (next: TourLook) => (canEdit ? choice.change({ ...choice.chosen, look: next }) : setOwnLook(next)),
  };
}

export type Showcase = ReturnType<typeof useShowcase>;
