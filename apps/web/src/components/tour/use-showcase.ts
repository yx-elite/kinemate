"use client";

import { carriedThings, dollyOf, type DrawnBox, FIRST_CYCLE, isOfCycle, type MotionFile, motionStamp, moverOf, onLine, sameContents, type SentLine, type ShotCamera, type ShotEnds, type Side, timing, type Timing, type Tour, TOURS_MAX, type TourLook, type Tours, toursOf, type TourShot, type Up } from "@kinemate/schema";
import { type CameraPose, FILM_SHAPE, type PreviewHandle } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { useReducedMotion } from "motion/react";
import { useSearchParams } from "next/navigation";
import { type RefObject, useCallback, useEffect, useEffectEvent, useMemo, useState } from "react";
import { toast } from "sonner";
import { type LookApi, useChoice } from "@/components/look/use-choice";
import type { History } from "@/components/model/use-history";
import { newId } from "@/components/model/views-card";
import type { TourAct } from "@/components/motion/kinora-act";
import { KIND_ICONS } from "@/components/motion/proposal-view";
import { kindOf } from "@/components/motion/timeline/step-facts";
import { round, wordsFor } from "@/components/motion/timeline/words";
import { type FilmLists, hidesAfter } from "@/lib/film-hiding";
import { shotsBefore, withShots } from "@/lib/kinora-shots";
import { sameShots, withSteps } from "@/lib/tour-edits";
import { type Follow, followOf, takenAlong, type When } from "@/lib/tour-follow";
import { changeTour, copyName, newTourName, ofAllCycles, tourName } from "@/lib/tours";
import { autoTour, compass } from "./auto-tour";
import { whenQuiet } from "./quiet";
import { alongWith, inMm } from "./tour-path";
import { useSettled } from "./use-settled";
import { useTour } from "./use-tour";
import { type TourSet, tourSet } from "./tour-set";
import { useTourSet } from "./use-tour-set";

const NO_SHOTS: readonly TourShot[] = [];

type Input = {
  view: RefObject<PreviewHandle | null>;
  /** The motion the page shows, or null while there is none. */
  motion: MotionFile | null;
  /** The cycle of `motion`: its tours are the ones here. The one a module starts with, when absent. */
  cycle?: string;
  /** The saved motion, when `motion` may be a draft of Kinora's. */
  savedMotion?: MotionFile | null;
  /** The saved motion of another cycle, for a change of Kinora's to one of its tours. */
  motionOf?: (cycle: string) => MotionFile | null;
  /** Hears the cycle of a tour that an undo or a redo changed, when it is another one. */
  onOpenCycle?: (cycle: string) => void;
  placement: { up: Up; front: Side };
  /** The module's name, the title of the tour's first shot. */
  name: string;
  /** The tours in look.json, of every cycle, if the builder kept any. */
  saved?: Tours;
  lookApi: LookApi;
  canEdit: boolean;
  history: History;
  /** Whether the 3D view shows the machine, so a tour can be filmed. */
  ready: boolean;
  /** The groups' boxes as drawn, in mm, by group id: a shot's camera follows a group, or a part inside one, from its box. */
  boxes?: ReadonlyMap<string, DrawnBox>;
  /** The fasteners while they hide as a group: the film hides them too. The same list until that changes. */
  fasteners: readonly string[];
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
 * The showcase tours of one cycle of the module, and the one that is open on the Motion page: the builder's shots, or
 * those made from the motion until they change one, the look it shows in, and the player that shows it on
 * the whole stage.
 */
export function useShowcase({ view, motion, cycle = FIRST_CYCLE, savedMotion, motionOf, onOpenCycle, placement, name, saved, lookApi, canEdit, history, ready, boxes, fasteners }: Input) {
  const tours = useMemo(() => ofAllCycles(saved), [saved]);
  /** Which tour is open: the main one, until you open another. */
  const [openId, setOpenId] = useState<string>();
  const choice = useChoice<Tours>(lookApi, "tours", tours, canEdit, history, (was, now) => {
    // What an undo or a redo brought back in another tour shows.
    const changed = now.find((tour) => !sameContents(tour, was.find(({ id }) => id === tour.id)));
    if (!changed) return;
    setOpenId(changed.id);
    if (!isOfCycle(changed, cycle)) onOpenCycle?.(changed.cycle ?? FIRST_CYCLE);
  });
  /** A cycle's tours as they are now, also between two changes, and how they are kept beside those of the other cycles. */
  const newest = (of = cycle) => toursOf({ tours: choice.newest() }, of);
  const beside = (own: Tours, of = cycle): Tours => ofAllCycles([...choice.newest().filter((tour) => !isOfCycle(tour, of)), ...own]);
  const all = useMemo(() => toursOf({ tours: choice.chosen }, cycle), [choice.chosen, cycle]);
  const tour = all.find(({ id }) => id === openId) ?? all[0]!;
  /** Each camera's way, by its shot's step and where it stands: a shot changed in the chat comes as a new object. */
  const [ways] = useState(() => new Map<string, Way>());
  const steps = motion?.steps;
  const times = useMemo(() => timing(steps ?? []), [steps]);
  const timesOf = (of: string) => (of === cycle ? times : timing(motionOf?.(of)?.steps ?? []));
  const { up, front } = placement;
  const auto = useMemo(() => (motion ? autoTour(motion, { up, front }, times, name) : NO_SHOTS), [motion, up, front, times, name]);
  /** The look someone who only watches picked for a tour, for themselves: the builder's shots still come in under it. */
  const [ownLook, setOwnLook] = useState<{ of: string; look: TourLook }>();
  const look: TourLook = (canEdit || ownLook?.of !== tour.id ? undefined : ownLook.look) ?? tour.look ?? "cinema";
  const still = useReducedMotion() ?? false;
  // Each save brings the tour anew: the list is another one only once it holds other parts.
  const listed = tour.hides && JSON.stringify(tour.hides);
  const hides = useMemo(() => (listed ? (JSON.parse(listed) as string[]) : undefined), [listed]);
  const filmed = useTourSet(view, motion, placement, times, { hides, fasteners }, boxes);
  const { settle, follow, hidingOf, framesOf, glassOf } = filmed;
  const own = tour.shots;
  // The tour is known only once the 3D view measured the moving things, as it looks at them and follows them.
  const on = ready && motion !== null && boxes !== undefined;
  const made = useSettled(auto, settle, on && all.some(({ shots }) => shots === undefined), { soon: whenQuiet });
  // The builder's shots stand on the line from the start. Only a change of theirs writes that down.
  const placed = useMemo(() => own && onLine(own, times), [own, times]);
  const line = placed ?? made.shots;
  const settled = () => placed ?? made.now();
  /** When a step starts, or the cycle for no step. */
  const startOf = (step: string | undefined) => times.times.get(step ?? "")?.start ?? 0;
  /** The pose `at` of a camera, set for `seconds` into the cycle, as a shot of `step` keeps it: one that follows a thing is set back to where that stood as the step starts. */
  const poseFor = (at: ShotCamera["start"], follows: string | undefined, seconds: number, step: string | undefined) => (follows === undefined ? at : alongWith(at, follow, follows, seconds, startOf(step)));
  const player = useTour({ view, timing: times, still, framesOf, glassOf, hidingOf });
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
  /** Changes the tour `id`. An `alone` change is one undo step of its own. */
  const change = (id: string, next: Partial<Tour>, alone = false, of = cycle) => choice.change(beside(changeTour(newest(of), id, next), of), alone);
  /** Keeps `next` as the shots of the tour `id`, or the ones made from the motion again for undefined, and `more` of the tour with them. Another cycle's tour goes by the times of that one. */
  const keepShots = (id: string, next: readonly TourShot[] | undefined, alone: boolean, more: Pick<Tour, "hides"> = {}, of = cycle) => {
    const own = newest(of).find((one) => one.id === id)?.shots;
    const saved = of === cycle ? savedMotion : motionOf?.(of);
    const shots = next && own && saved ? withSteps(next, own, onLine(own, timesOf(of)), timing(saved.steps)) : next;
    change(id, { ...more, shots: shots && [...shots] }, alone, of);
  };
  /** The shots of the tour `id` on its line: none once it is gone. */
  const lineOf = (id: string): readonly TourShot[] => {
    const found = all.find((one) => one.id === id);
    return found === tour ? line : !found ? NO_SHOTS : found.shots ? onLine(found.shots, times) : made.shots;
  };
  /** Adds a tour of these `fields` at the end and opens it. Gives its id, or says that there is no room for it. */
  function add(fields: Omit<Tour, "id" | "cycle">): string | undefined {
    const before = newest();
    if (before.length >= TOURS_MAX) return void toast(t("tour.tooMany", { count: TOURS_MAX }));
    const id = newId();
    choice.change(beside([...before, { ...fields, id, ...(cycle !== FIRST_CYCLE && { cycle }) }]), true);
    setOpenId(id);
    return id;
  }
  const [asked, heard] = useAsked();
  const start = useEffectEvent(() => {
    heard();
    play();
  });
  useEffect(() => {
    if (!asked || !on) return;
    // Once the page has drawn, so the stage has its size.
    const frame = requestAnimationFrame(() => start());
    return () => cancelAnimationFrame(frame);
  }, [asked, on]);

  return {
    player,
    motion,
    /** Every tour of the cycle, the main one first, and the one that is open. */
    all,
    tour,
    /** Opens the tour `id`: its shots are on the timeline from then on. */
    open(id: string) {
      if (all.some((one) => one.id === id)) setOpenId(id);
    },
    /** Each of these adds a tour and opens it: a copy of the open one, one made from the motion, one with no shots yet, or one of the `shots` Kinora suggests. */
    addCopy: () => add({ ...tour, name: copyName(tour, all) }),
    addMade: () => add({ name: newTourName(all) }),
    addEmpty: () => add({ name: newTourName(all), shots: [] }),
    addOfKinora(shots: readonly TourShot[]) {
      const name = t("tour.ofKinora");
      return add({ name: all.some((one) => one.name === name) ? copyName({ name }, all) : name, shots: [...shots] });
    },
    rename: (id: string, name: string) => change(id, { name }, true),
    /** Makes the tour `id` the main one: it comes first. */
    setMain: (id: string) => choice.change(beside(newest().toSorted((a, b) => Number(b.id === id) - Number(a.id === id))), true),
    /** Deletes the tour `id`. The only one stays. */
    remove(id: string) {
      const left = newest().filter((one) => one.id !== id);
      if (left.length > 0) choice.change(beside(left), true);
    },
    /** The tours kept for a cycle, or undefined for none. */
    toursIn(of: string): Tours | undefined {
      const own = choice.newest().filter((one) => isOfCycle(one, of));
      return own.length > 0 ? own : undefined;
    },
    /** The cycle `of` came back with the tours `own`. A page that was read again while it was gone lacks them, and its next change would save the tours without them. */
    toursBack(of: string, own: Tours) {
      if (!choice.newest().some((one) => isOfCycle(one, of))) choice.changeAlong(beside(own, of));
    },
    lineOf,
    /** The open tour's shots on its line: the builder's, or those made from the motion. */
    shots: line,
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
    /** What the open tour is filmed from. */
    ...filmed,
    /** What it is filmed from as it is now, and as it would be if the whole tour hid just `parts`. */
    filmed,
    filmedWith: useCallback((parts: readonly string[] | null): TourSet => tourSet({ view, motion, placement: { up, front }, timing: times, boxes, hidden: { hides: parts ?? undefined, fasteners } }), [view, motion, up, front, times, boxes, fasteners]),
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
    play,
    /** Keeps `next` as the open tour's shots. */
    changeShots: (next: readonly TourShot[], alone = false) => keepShots(tour.id, next, alone),
    /** Changes what the open tour hides, as one undo step: `to` gives its lists after it, from how they are kept now. Gives both, or null when nothing changed. */
    changeHiding(to: (before: FilmLists) => FilmLists): { before: FilmLists; after: FilmLists } | null {
      const kept = newest().find(({ id }) => id === tour.id);
      if (!kept) return null;
      const before = { hides: kept.hides, shots: kept.shots };
      const after = to(before);
      if (sameContents(before, after)) return null;
      if (after.shots) keepShots(tour.id, after.shots, true, { hides: after.hides });
      else change(tour.id, after, true);
      return { before, after };
    },
    /** The open tour as it goes with your message to Kinora, with where the camera of each shot stands as the shot starts and ends. Without its shots while the 3D view can't frame them. */
    sent(): SentLine {
      const line = on ? settled() : [];
      const frames = line.length > 0 ? framesOf(line, FILM_SHAPE) : null;
      const shown = (frames ? line : []).map((shot, at): [string, ShotEnds] => {
        const seconds = startOf(shot.step);
        return [shot.id, { start: inMm(frames![at]!(0, seconds)), end: inMm(frames![at]!(1, seconds)) }];
      });
      return { tour: { id: tour.id, name: tourName(tour) }, shots: frames ? [...line] : [], shown: Object.fromEntries(shown) };
    },
    /**
     * Kinora changed the tour `id` in the helper, or you undid its changes there: makes the same change on the
     * shots here, as one undo step, so an edit of yours still on its way stays, and opens that tour. The shots
     * keep the places they come with: the motion here may still be the one from before Kinora added a step.
     * A tour of another cycle changes too, and the one that is open stays.
     */
    took({ tour: id, cycle: of = FIRST_CYCLE, shots: changed, hides: lists = [], made: wrote, undone }: Omit<TourAct, "kind" | "key">) {
      const found = newest(of).find((one) => one.id === id);
      if (!canEdit || !found) return;
      if (of === cycle) setOpenId(id);
      const { shots: kept } = found;
      const whole = lists.length > 0 ? { hides: hidesAfter(found.hides, lists, undone) } : undefined;
      if (undone) {
        const { shots: before } = shotsBefore(kept, changed, wrote, timesOf(of));
        if (whole || (kept && !(before && sameShots(before, kept)))) keepShots(id, before, true, whole, of);
        return;
      }
      if (whole && changed.length === 0) return change(id, whole, true, of);
      const line = kept?.some(({ at }) => at === undefined) ? onLine(kept, timesOf(of)) : (kept ?? wrote ?? (of === cycle ? made.now() : []));
      if (kept || line.length > 0) keepShots(id, withShots(line, changed), true, whole, of);
    },
    /**
     * The cycle `of` of the saved motion, `was`, became `now`, by a change, an undo, a redo or a refused save: in every tour of that cycle, each shot whose camera
     * follows a thing goes along to where that stands now. Back at a motion it stood with before, it stands as it did
     * then. Also on the pages that show no motion, where Kinora may change it.
     *
     * With a draft of Kinora's before or after it (`drafted`), as when you accept one, it stays: you may have set it on
     * the draft or on the saved motion, and its file can't say which. From then on it counts as set by `now`.
     */
    goAlong(was: MotionFile, now: MotionFile, drafted: boolean, of: string) {
      const tours = newest(of);
      if (!canEdit || !tours.some(({ shots }) => shots?.some((shot) => dollyOf(shot)?.follow !== undefined))) return;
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
      const wentAlong = (shot: TourShot): TourShot => {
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
      };
      const next = tours.map((tour) => {
        const shots = tour.shots?.map(wentAlong);
        return shots?.some((shot, at) => shot !== tour.shots![at]) ? { ...tour, shots } : tour;
      });
      if (next.some((tour, at) => tour !== tours[at])) choice.changeAlong(beside(next, of));
    },
    changeLook: (next: TourLook) => (canEdit ? change(tour.id, { look: next }) : setOwnLook({ of: tour.id, look: next })),
  };
}

export type Showcase = ReturnType<typeof useShowcase>;
