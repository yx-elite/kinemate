"use client";

import { carriedThings, dollyOf, type DrawnBox, type MotionFile, motionStamp, moverOf, onLine, sameContents, type SentLine, type ShotCamera, type ShotEnds, type Side, timing, type Timing, type Tour, type TourLook, type TourShot, type Up } from "@kinemate/schema";
import { type CameraPose, FILM_SHAPE, type PreviewHandle } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { useReducedMotion } from "motion/react";
import { useSearchParams } from "next/navigation";
import { type RefObject, useCallback, useEffect, useEffectEvent, useMemo, useState } from "react";
import { useChoice } from "@/components/look/use-choice";
import type { History } from "@/components/model/use-history";
import type { TourAct } from "@/components/motion/kinora-act";
import { KIND_ICONS } from "@/components/motion/proposal-view";
import { kindOf } from "@/components/motion/timeline/step-facts";
import { round, wordsFor } from "@/components/motion/timeline/words";
import { shotsBefore, withShots } from "@/lib/kinora-shots";
import { sameShots, withSteps } from "@/lib/tour-edits";
import { type Follow, followOf, takenAlong, type When } from "@/lib/tour-follow";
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
  /** The saved motion, when `motion` may be a draft of Kinora's. */
  savedMotion?: MotionFile | null;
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

/**
 * The way of a camera that follows a thing: how it was set, and by which motion, and where it `stood` with each motion
 * since, by its fingerprint. A new motion takes it along from how it was set, so no rounding adds up.
 */
type Way = { set: { camera: ShotCamera; motion: MotionFile }; stood: Map<string, ShotCamera> };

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
export function useShowcase({ view, motion, savedMotion, placement, name, saved, lookApi, canEdit, history, ready, boxes }: Input) {
  const choice = useChoice<Tour>(lookApi, "tour", saved, canEdit, history);
  /** Each camera's way, by its shot's step and where it stands: a shot changed in the chat comes as a new object. */
  const [ways] = useState(() => new Map<string, Way>());
  const steps = motion?.steps;
  const times = useMemo(() => timing(steps ?? []), [steps]);
  const { up, front } = placement;
  const auto = useMemo(() => (motion ? autoTour(motion, { up, front }, times, name) : NO_SHOTS), [motion, up, front, times, name]);
  /** The look someone who only watches picked, for themselves: the builder's shots still come in under it. */
  const [ownLook, setOwnLook] = useState<TourLook>();
  const look: TourLook = (canEdit ? undefined : ownLook) ?? choice.chosen.look ?? "cinema";
  const still = useReducedMotion() ?? false;
  const { shotParts, framesOf, settle, glassOf, walkIn, walksInto, holdOn, partsAt, sky, follow } = useTourSet(view, motion, placement, times, boxes);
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
  /** The pose `at` of a camera, set for `seconds` into the cycle, as a shot of `step` keeps it: one that follows a thing is set back to where that stood as the step starts. */
  const poseFor = (at: ShotCamera["start"], follows: string | undefined, seconds: number, step: string | undefined) => (follows === undefined ? at : alongWith(at, follow, follows, seconds, startOf(step)));
  const player = useTour({ view, timing: times, still, framesOf, glassOf });
  const words = useMemo(() => (motion ? wordsFor(motion, motion.steps) : null), [motion]);
  const stepList = useMemo(
    () =>
      [...(steps ?? [])]
        .filter((step) => times.times.has(step.id))
        .sort((a, b) => times.times.get(a.id)!.start - times.times.get(b.id)!.start)
        .map((step) => {
          const { start, end } = times.times.get(step.id)!;
          return { id: step.id, label: words?.what(step) ?? step.id, icon: motion ? KIND_ICONS[kindOf(motion, step)] : undefined, detail: t("common.times.to", { from: round(start), to: round(end) }) };
        }),
    [motion, steps, times, words],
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
  /** Keeps `next` as the tour's shots, or the ones made from the motion again for null. An `alone` change is one undo step of its own. */
  const changeShots = (next: readonly TourShot[] | null, alone = false) => {
    const { look } = choice.newest();
    const shots = next && own && placed && savedMotion ? withSteps(next, own, placed, timing(savedMotion.steps)) : next;
    choice.change({ ...(look && { look }), ...(shots && { shots: [...shots] }) }, alone);
  };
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
    /** What a point of a walk can look at, besides straight ahead: the part `selected` on the stage, what the walk looks at already, and then all that a camera can follow. */
    lookChoices(used: readonly string[], selected: { path: string; name: string } | null) {
      const listed = new Set(followable.map(({ value }) => value));
      const parts = [...(selected ? [{ value: selected.path, label: selected.name }] : []), ...used.map((path) => ({ value: path, label: path.split("/").at(-1) ?? path }))];
      return [...parts.filter(({ value }) => !listed.has(value) && listed.add(value)), ...followable];
    },
    framesOf,
    glassOf,
    walkIn,
    walksInto,
    holdOn,
    partsAt,
    sky,
    poseFor,
    /** Where a camera stands, now or at `pose`, as a shot of `step` whose own camera may follow a thing keeps it. Null while no model shows. */
    viewFor(step: string | undefined, follows?: string, pose: CameraPose | null = view.current?.pose() ?? null): ShotCamera["start"] | null {
      const stage = view.current;
      return stage && pose && poseFor(inMm(pose), follows, stage.playhead(), step);
    },
    /** The camera of a shot of the step `was`, for the step `now` in its place: one that follows something goes along to where that stands as the other step starts. */
    cameraAt: (camera: ShotCamera, was: string | undefined, now: string | undefined) => takenAlong(camera, { follow, seconds: startOf(was) }, { follow, seconds: startOf(now) }),
    /** The camera of a shot of `step` as it stands `seconds` into the cycle: one that follows something went along with it by then. */
    cameraThen: (camera: ShotCamera, step: string | undefined, seconds: number) => takenAlong(camera, { follow, seconds: startOf(step) }, { follow, seconds }),
    shotParts,
    play,
    changeShots,
    /** The tour as it goes with your message to Kinora, with where the camera of each shot stands as the shot starts and ends. Undefined while the 3D view can't frame it. */
    sent(): SentLine | undefined {
      const line = on ? settled() : [];
      const frames = line.length > 0 ? framesOf(line, FILM_SHAPE) : null;
      if (!frames) return undefined;
      const shown = line.map((shot, at): [string, ShotEnds] => {
        const seconds = startOf(shot.step);
        return [shot.id, { start: inMm(frames[at]!(0, seconds)), end: inMm(frames[at]!(1, seconds)) }];
      });
      return { shots: [...line], shown: Object.fromEntries(shown) };
    },
    /**
     * Kinora changed the tour in the helper, or you undid its changes there: makes the same change on the
     * shots here, as one undo step, so an edit of yours still on its way stays. The shots keep the places
     * they come with: the motion here may still be the one from before Kinora added a step.
     */
    took({ shots: changed, made: wrote, undone }: Pick<TourAct, "shots" | "made" | "undone">) {
      if (!canEdit) return;
      const { shots: kept } = choice.newest();
      if (undone) {
        const { shots: before } = shotsBefore(kept, changed, wrote, times);
        if (kept && !(before && sameShots(before, kept))) changeShots(before ?? null, true);
        return;
      }
      const line = kept?.some(({ at }) => at === undefined) ? onLine(kept, times) : (kept ?? wrote ?? settled());
      if (line.length > 0) changeShots(withShots(line, changed), true);
    },
    /**
     * The saved motion `was` became `now`, by a change, an undo, a redo or a refused save: each shot whose camera
     * follows a thing goes along to where that stands now. Back at a motion it stood with before, it stands as it did
     * then. Also on the pages that show no motion, where Kinora may change it.
     *
     * With a draft of Kinora's before or after it (`drafted`), as when you accept one, it stays: you may have set it on
     * the draft or on the saved motion, and its file can't say which. From then on it counts as set by `now`.
     */
    goAlong(was: MotionFile, now: MotionFile, drafted: boolean) {
      const tour = choice.newest();
      if (!canEdit || !tour.shots?.some((shot) => dollyOf(shot)?.follow !== undefined)) return;
      const measure = (paths: readonly string[]) => view.current?.measure(paths) ?? null;
      const known = new Map<MotionFile, { times: Timing["times"]; follow: Follow }>();
      /** The moment the step `step` of `motion` starts, or its cycle with none. */
      const startIn = (motion: MotionFile, step: string | undefined): When => {
        const drawn = () => new Map(motion.groups.flatMap(({ id, parts }) => {
          const box = boxes?.get(id) ?? measure(parts);
          return box ? [[id, box] as const] : [];
        }));
        const { times, follow } = known.get(motion) ?? { times: timing(motion.steps).times, follow: followOf(motion, drawn(), (path) => measure([path])) };
        known.set(motion, { times, follow });
        return { follow, seconds: times.get(step ?? "")?.start ?? 0 };
      };
      const [before, after] = [was, now].map(motionStamp) as [string, string];
      const shots = tour.shots.map((shot) => {
        const camera = dollyOf(shot);
        const thing = camera?.follow;
        if (!camera || thing === undefined) return shot;
        const nameOf = (one: ShotCamera) => JSON.stringify([shot.step, one]);
        const way: Way = ways.get(nameOf(camera)) ?? { set: { camera, motion: was }, stood: new Map([[before, camera]]) };
        ways.set(nameOf(camera), way);
        let along = way.stood.get(after) ?? (drafted ? camera : undefined);
        if (!along) {
          const [from, to] = [startIn(way.set.motion, shot.step), startIn(now, shot.step)];
          // With no place known for the thing, such as before the machine shows, the camera stays as it is.
          if (![from, to].every(({ follow, seconds }) => follow?.(thing, seconds))) return shot;
          along = takenAlong(way.set.camera, from, to);
        }
        if (drafted) way.set = { camera: along, motion: now };
        way.stood.set(after, along);
        ways.set(nameOf(along), way);
        return sameContents(along, camera) ? shot : { ...shot, camera: along };
      });
      if (shots.some((shot, at) => shot !== tour.shots![at])) choice.changeAlong({ ...tour, shots });
    },
    changeLook: (next: TourLook) => (canEdit ? choice.change({ ...choice.newest(), look: next }) : setOwnLook(next)),
  };
}

export type Showcase = ReturnType<typeof useShowcase>;
