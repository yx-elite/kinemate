"use client";

import { blocksOf, carriedThings, type ChangedShot, dollyOf, type FilmHiding, filmOf, loopOf, moverOf, onLine, ownerOf, playheadAt, SAME_PLACE, SHOTS_MAX, shotAt, type ShotCamera, type ShotWalk, TOUR_TITLE_MAX, type TourShot, VIEW_PARTS_MAX, walkOf } from "@kinemate/schema";
import { type CameraPose, FILM_SHAPE, type PreviewHandle, type WalkWay } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { useReducedMotion } from "motion/react";
import { type RefObject, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { newId } from "@/components/model/views-card";
import type { PendingChange } from "@/components/motion/kinora-act";
import { cyclesOf } from "@/components/motion/timeline/camera-layout";
import { shotHiding } from "@/lib/film-hiding";
import { withShots } from "@/lib/kinora-shots";
import { addShot, changeShot, piecesIn, placeShot, roomAt, roomForCopy, sameShots, splitAt, splitShot, type Stretch } from "@/lib/tour-edits";
import { useStored, valueStore } from "@/lib/value-store";
import { type CameraMove, moveOf } from "./camera-moves";
import { whenQuiet } from "./quiet";
import { glassAt, inMm, type Moment, momentOf, oneView, type ShotFrame, shotViews, wayOf } from "./tour-path";
import { type FilmSpeed, useFilmClock } from "./use-film-clock";
import { type PictureEnd, useShotPictures } from "./use-shot-pictures";
import type { Showcase } from "./use-showcase";
import { type Bump, firstWalk, splitWalk, type Spot, spotsOf } from "./walk-edits";

/** What the stage shows: what the tour's camera sees at the playhead, or whatever you look at. */
export type CameraMode = "camera" | "free";

/** Which tour the line holds while a change of Kinora's waits: the one as it is now, or the one as Kinora would make it. */
export type LineVersion = "now" | "kinora";

/** How wide a shot's picture is, in pixels. */
const PICTURE_WIDTH = 160;
/** How many places along its way the chosen shot's path is drawn through. */
const PLACES = 24;
type Shots = readonly TourShot[];
const NO_PARTS: readonly string[] = [];
/** A part's name without the number of its copy, as a film and a warning say it: "Fence Door:1" is "Fence Door". */
const plain = (name: string) => name.replace(/:\d+$/, "");

/** The shot at the playhead, by its id, and whether no shot shows there: the film skips that part. */
type Seen = { id: string | null; gap: boolean };
const NONE_SEEN: Seen = { id: null, gap: false };

/** What the film shows, for those who watch it: it changes while the film plays, and drawing the whole timeline again then would hold the film up. */
const seenStore = () => valueStore(NONE_SEEN, (a, b) => a.id === b.id && a.gap === b.gap);
/** The point of the chosen walk under the pointer or the keys, by its number, on the card and on the machine alike. */
const pointedStore = () => valueStore<number | null>(null);
/** A walk whose whole way is still to show in Free view, by its shot's id: one you just made, or gave a point. */
const unseenStore = () => valueStore<string | null>(null);

type Input = {
  view: RefObject<PreviewHandle | null>;
  showcase: Showcase;
  /** Whether the Motion page shows the machine with its tour. */
  on: boolean;
  /** The part chosen on the stage, and its name. */
  selected: { path: string; name: string } | null;
  /** Counts the clicks beside the machine: each one leaves no shot chosen. */
  clears: number;
  /** What the machine looks like now, such as its light and materials, as text: the pictures are drawn again when it changes. */
  look: string;
  /** A part's name, by its path. */
  nameOf: (path: string) => string;
  /** What a change of Kinora's that waits for an answer does to the shots of which tour, or null while none waits. */
  asked: Pick<PendingChange, "tour" | "shots" | "hides"> | null;
  /** Whether such a change opens by itself on the stage, with its tour: in the window that answers it. */
  leads: boolean;
};

/** The chosen shot's walk: its camera, the way that goes on the floor, and where it goes through things that the shot doesn't look through. */
export type ChosenWalk = { camera: ShotWalk; way: WalkWay; spots: readonly Spot[] };

/** What a shot's framing hangs on, with the parts it hides, and nothing of when it plays. */
const framingOf = ({ parts, step, from, move, camera, hides, shows }: TourShot) => JSON.stringify({ parts, step, from, move, camera, hides, shows });
/** Whether a change of a shot has its camera walk another way than before. */
const walksAnew = ({ before, after }: ChangedShot) => {
  const now = after && walkOf(after);
  return Boolean(now) && JSON.stringify(now) !== JSON.stringify(before && walkOf(before));
};

/**
 * The open tour as a line of the timeline: the shots with their places, the one you chose, which loop of the tour
 * shows, and Camera view, in which the stage shows what the tour's camera sees at the playhead and Play
 * plays the film. Every change goes through `showcase.changeShots`, so Undo takes it back.
 *
 * While a change of Kinora's to it waits for an answer, the line holds the tour as that would make it, to look at
 * and play. Camera view can go back to the tour as it is now, to compare the two.
 */
export function useCameraLine({ view, showcase, on, selected, clears, look, nameOf, asked, leads }: Input) {
  const tourId = showcase.tour.id;
  const waiting = asked?.tour === tourId ? asked.shots : null;
  const { timing, motion, hurry, filmed: filmedNow, filmedWith } = showcase;
  const still = useReducedMotion() ?? false;
  /** The shots as you drag one, before they are kept. A change from elsewhere ends the drag. */
  const [trying, setTrying] = useState<{ shots: Shots; of: Shots } | null>(null);
  const dragging = trying?.of === showcase.shots;
  // It opens in Free view, and leaving the page leaves Camera view.
  const [picked, setMode] = useState<CameraMode>("free");
  const mode = on ? picked : "free";
  /** The tour as the change that waits would make it. */
  const offered = useMemo(() => waiting && timing.cycle > 0 ? onLine(withShots(showcase.shots, waiting), timing) : null, [waiting, showcase.shots, timing]);
  /** The change you went back from in Camera view, to see the tour as it is now. Free view has no way to say so, and shows Kinora's. */
  const [putAside, setPutAside] = useState<readonly ChangedShot[] | null>(null);
  const version: LineVersion = offered && !(putAside === waiting && mode === "camera") ? "kinora" : "now";
  /** What the whole tour hides, when the change that shows is about that. */
  const offeredHides = version === "kinora" ? asked?.hides : undefined;
  const { framesOf, glassOf, hidingOf, walkIn, walksInto } = useMemo(() => (offeredHides ? filmedWith(offeredHides.after) : filmedNow), [offeredHides, filmedWith, filmedNow]);
  // What you drag as the change comes in goes on to where you let go of it.
  const shots = dragging ? trying.shots : version === "kinora" ? offered! : showcase.shots;
  /** The shots Kinora changes, by id, while the line shows them so. */
  const ghosts = useMemo(() => (version === "kinora" && waiting ? new Set(waiting.flatMap(({ id, after }) => (after ? [id] : []))) : null), [version, waiting]);
  const film = useMemo(() => filmOf(shots, timing), [shots, timing]);
  const clock = useFilmClock(view, film, timing);

  const [chosenId, choose] = useState<string | null>(null);
  /** Whether the stage hides what the film hides, in place of the parts you hid for yourself: from Camera view on, also once your hand took the camera, until you ask for Free view. */
  const [asFilm, setAsFilm] = useState(false);
  const [wasOn, setWasOn] = useState(on);
  if (wasOn !== on) {
    setWasOn(on);
    setMode("free");
    setAsFilm(false);
    choose(null);
  }
  /** Whether Free view shows because you moved the view by hand in Camera view. */
  const [moved, setMoved] = useState(false);
  const [clearsSeen, setClearsSeen] = useState(clears);
  if (clearsSeen !== clears) {
    setClearsSeen(clears);
    choose(null);
    setMoved(false);
    // With the note that you moved the view goes what the film hides: Free view is yours again.
    if (mode === "free") setAsFilm(false);
  }
  // A tour made from the motion is looked along first, before you see much of it.
  const { made } = showcase;
  useEffect(() => hurry(made && mode === "camera"), [made, mode, hurry]);
  /** Goes to one of the two views, as you ask for it. */
  const show = (next: CameraMode) => {
    setMoved(false);
    setMode(next);
    setAsFilm(next === "camera");
  };
  /** Whether the tour plays on the whole stage: it holds the camera and the playhead then. */
  const away = showcase.player.state !== null;

  // The pictures are drawn again once the machine looks different.
  const [dressed, setDressed] = useState({ look, framesOf, version: 0 });
  if (dressed.framesOf !== framesOf || dressed.look !== look) setDressed({ look, framesOf, version: dressed.version + 1 });
  const { version: dress } = dressed;

  const chosenAt = shots.findIndex(({ id }) => id === chosenId);
  const chosenShot = chosenAt >= 0 ? shots[chosenAt]! : null;
  const chosenIn = film.shots.find(({ shot }) => shot === chosenShot);
  const framing = chosenShot && framingOf(chosenShot);

  /** Each shot's frame, as the 3D view frames it for the film's picture, and what it looks through: found once, when it first shows, and again once the machine looks different, such as with parts hidden. */
  const known = useRef({ dress, tourId, frames: new Map<string, ShotFrame>(), glass: new Map<string, readonly string[] | null>(), last: new Map<string, readonly string[] | null>() });
  const memory = () => {
    if (known.current.dress !== dress) known.current = { dress, tourId, frames: new Map(), glass: new Map(), last: new Map() };
    if (known.current.tourId !== tourId) Object.assign(known.current, { tourId, last: new Map() });
    return known.current;
  };
  const frameOf = (shot: TourShot): ShotFrame | null => {
    const { frames } = memory();
    const key = framingOf(shot);
    const found = frames.get(key) ?? framesOf([shot], FILM_SHAPE)?.[0];
    if (found) frames.set(key, found);
    return found ?? null;
  };
  /** Where the camera of the film's shot at `at` stands as it gets there, halfway through, and as it ends. */
  const viewsOf = (at: number, frame: ShotFrame) => {
    const frames: ShotFrame[] = [];
    frames[at] = frame;
    return shotViews(film, at, frames, timing, still);
  };
  /** What the way of the film's shot at `at` hangs on: how it is framed, and when it plays. */
  const wayKey = ({ shot, line, arrive, end }: (typeof film.shots)[number]) => [framingOf(shot), playheadAt(line, timing.cycle).toFixed(1), (end - arrive).toFixed(1)].join();
  /** The parts the film's shot at `at` looks through. While you drag something they stay as they were: to find them takes a moment. */
  const glassFor = (at: number): readonly string[] | null => {
    const { shot } = film.shots[at]!;
    if (shot.seeThrough !== "auto") return shot.seeThrough ?? null;
    const { glass, last } = memory();
    const key = wayKey(film.shots[at]!);
    if (dragging && !glass.has(key) && last.has(shot.id)) return last.get(shot.id)!;
    const frame = frameOf(shot);
    if (!glass.has(key) && frame) glass.set(key, glassOf(shot, () => viewsOf(at, frame)));
    const found = glass.get(key) ?? null;
    last.set(shot.id, found);
    return found;
  };

  /** What the film shows now. Null while it has no shots or no model shows. */
  const momentNow = (): Moment | null => {
    const place = clock.place();
    if (!place) return null;
    const { pass, t } = place;
    const at = Math.max(0, shotAt(pass.shots, t));
    const frames: ShotFrame[] = [];
    for (const one of [pass.shots[at - 1], pass.shots[at]]) {
      const frame = one && film.shots[one.index] && frameOf(film.shots[one.index]!.shot);
      if (one && !frame) return null;
      if (one && frame) frames[one.index] = frame;
    }
    return momentOf(pass, t, frames, timing, still);
  };

  /** What the film leaves out at a moment. Where no shot shows, or none can be framed yet, it is what the whole tour hides. */
  const hidingAt = (moment: Moment | null) => hidingOf(moment && !clock.place()?.gap ? film.shots[moment.shot]?.shot : undefined);

  const [seen] = useState(seenStore);
  /** Whether the stage looks through what the film looks through now: in Camera view, and while the tour's camera is drawn on the machine. */
  const glassy = !away && (mode === "camera" || chosenShot !== null || moved);
  /** The parts that are see-through for the shot at the playhead. */
  const glazed = useRef<readonly string[] | null>(null);
  const glaze = (parts: readonly string[] | null) => {
    if (glazed.current === parts || (glazed.current ?? NO_PARTS).join() === (parts ?? NO_PARTS).join()) return;
    glazed.current = parts;
    view.current?.setGlass(parts, "tour");
  };
  const follow = useEffectEvent(() => {
    if (away) return;
    const place = clock.place();
    const at = place ? Math.max(0, shotAt(place.pass.shots, place.t)) : 0;
    const id = place ? (film.shots[place.pass.shots[at]!.index]?.shot.id ?? null) : null;
    const gap = place ? place.gap : true;
    seen.put({ id, gap });
    const moment = glassy || asFilm ? momentNow() : null;
    if (asFilm) view.current?.setFilmHiding(hidingAt(moment));
    if (glassy) glaze(moment && glassAt(moment, glassFor));
  });
  const { onFrame, tell } = clock;
  useEffect(() => onFrame(follow), [onFrame]);
  // A change of the shots, of the mode or of the machine shows at once, and so does the end of the tour on the whole stage.
  useEffect(() => tell(), [tell, film, dress, mode, away, glassy, asFilm, hidingOf]);
  const unglaze = useEffectEvent(() => {
    // The tour on the whole stage has the glass by now.
    if (away) glazed.current = null;
    else glaze(null);
  });
  useEffect(() => {
    if (glassy) return () => unglaze();
  }, [glassy]);
  const hideOwn = useEffectEvent(() => {
    if (!away) view.current?.setFilmHiding(null);
  });
  useEffect(() => {
    if (asFilm) return () => hideOwn();
  }, [asFilm]);
  const { pause, leaveShot } = clock;
  const [unseen] = useState(unseenStore);
  const leaveTour = useEffectEvent(() => {
    leaveShot();
    unseen.put(null);
  });
  useEffect(() => () => leaveTour(), [tourId]);
  const stopFilm = useEffectEvent(() => pause());
  useEffect(() => {
    if (away || !on) stopFilm();
  }, [away, on]);

  /**
   * Keeps `next` as the tour's shots. One that changes nothing leaves a tour made from the motion as it is.
   * While a change of Kinora's waits only a drag that was under way goes in, as you let go: anything else, such
   * as a title you were typing, would change the shots under Kinora's change.
   */
  const keep = (next: Shots) => {
    setTrying(null);
    if (waiting && !dragging) return;
    const was = showcase.settled();
    if (!sameShots(next, was)) showcase.changeShots(next, piecesIn(next) !== piecesIn(was));
  };
  const change = (id: string, next: Partial<TourShot>) => {
    const shots = showcase.settled();
    const shot = shots.find((one) => one.id === id);
    const camera = shot && dollyOf(shot);
    keep(changeShot(shots, id, { ...(camera && "step" in next && { camera: showcase.cameraAt(camera, shot.step, next.step) }), ...next }, timing));
  };

  /** The second of the cycle at which `shot` starts. */
  const startOf = (shot: TourShot) => playheadAt(blockOf(shot.id)?.from ?? 0, timing.cycle);
  /** The two ends of the camera's way through `shot`, in mm in the drawing's axes, as a camera of its own holds them. */
  const endsOf = (shot: TourShot): Pick<ShotCamera, "start" | "end"> | null => {
    const own = dollyOf(shot);
    if (own && (shot.move === "hold" || !oneView(own))) return own;
    // A walk looks at things that move: both ends are as the shot starts.
    const [frame, at] = [frameOf(shot), startOf(shot)];
    return frame && { start: inMm(frame(0, at)), end: inMm(frame(1, at)) };
  };
  /** Makes the view now the start or the end of a shot: the camera then goes from one to the other. The other end stays where it was. */
  const setEnd = (id: string, end: PictureEnd) => {
    const shot = showcase.settled().find((one) => one.id === id);
    const follow = shot && dollyOf(shot)?.follow;
    const here = shot && showcase.viewFor(shot.step, follow);
    const ends = shot && endsOf(shot);
    if (!shot || !here || !ends) return;
    const camera: ShotCamera = { start: ends.start, end: ends.end, ...(follow && { follow }), [end]: here };
    // With both ends in one place it stands there.
    change(id, { camera, ...(oneView(camera) && { move: "hold" }) });
  };

  /** The group that the step of `shot` moves, if it moves one. */
  const movedIn = (shot: Pick<TourShot, "step">): string | undefined => {
    const step = motion?.steps.find(({ id }) => id === shot.step);
    const owner = step && ownerOf(step);
    return motion?.groups.find(({ id }) => id === owner)?.id;
  };
  /** What the camera of `shot` follows when you haven't said: what its step moves, or else the chosen part, or else the first thing that moves. */
  const followFor = (shot: Pick<TourShot, "step">): string | undefined => {
    const owner = movedIn(shot);
    if (owner) return owner;
    if (motion && selected && moverOf(motion.groups, selected.path)) return selected.path;
    return carriedThings(motion?.groups ?? [])[0]?.id ?? motion?.groups[0]?.id;
  };
  /** The walk `shot` starts with: from under where its camera starts, or with `here` from under the view now, to what that looks at. It looks at what the shot is about. */
  const walkFor = (shot: TourShot, here: boolean): ShotWalk | null => {
    const stage = view.current;
    const pose = here ? stage?.pose() : frameOf(shot)?.(0, startOf(shot));
    const [feet, toward] = [pose && stage?.floorUnder(pose.position), pose && stage?.floorUnder(pose.target)];
    if (!stage || !feet || !toward) return null;
    const looks = dollyOf(shot)?.follow ?? movedIn(shot) ?? showcase.shotParts(shot)[0] ?? selected?.path;
    return firstWalk(feet, toward, shot.seconds, looks, (places, tall) => stage.walksInto(places, tall, stage.playhead())[0]?.near);
  };
  /**
   * The fields that make the camera of `shot` do `move`: through its own view when it has one, else as
   * Kinemate frames it. One that follows needs a view of its own: how Kinemate framed it, or with `here` the view now.
   */
  const movedBy = (shot: TourShot, move: CameraMove, here = false): Partial<TourShot> | null => {
    if (move === "walk") {
      const camera = walkFor(shot, here);
      return camera && { camera };
    }
    if (move !== "follow") {
      const own = dollyOf(shot);
      // One that followed a thing stays where it stood as the shot starts, not where it is kept.
      const at = here ? showcase.viewFor(shot.step) : own && showcase.cameraThen(own, shot.step, startOf(shot)).start;
      return here && !at ? null : { move, camera: at ? { start: at, end: at } : undefined };
    }
    const [follow, own] = [followFor(shot), here ? null : endsOf(shot)?.start];
    // The shot starts as it did, and the camera goes with the thing from there.
    const start = own ? showcase.poseFor(own, follow, startOf(shot), shot.step) : showcase.viewFor(shot.step, follow);
    return follow && start ? { camera: { start, end: start, follow } } : null;
  };

  /** Where a new shot would go, at the playhead. Null with no room, or with as many shots as a tour holds. */
  const room = (): Stretch | null => (shots.length < SHOTS_MAX ? roomAt(shots, clock.line(), timing) : null);
  /** Goes to Free view, with the whole way of the walk of the shot `id` on the stage. */
  const showWalk = (id: string) => {
    unseen.put(id);
    show("free");
  };
  /** The same, and says why when there is none. */
  const askRoom = (): Stretch | null => {
    const stretch = room();
    if (stretch) return stretch;
    if (shots.length < SHOTS_MAX) toast(t("tour.noRoom.title"), { description: t("tour.noRoom.about") });
    else toast(t("tour.full.title"), { description: t("tour.full.about", { count: SHOTS_MAX }) });
    return null;
  };
  /** A shot of `title` that you are about to add in the room `stretch`. */
  const newShot = (title: string, { from, to }: Stretch): TourShot => ({ id: newId(), title: plain(title).slice(0, TOUR_TITLE_MAX), from: showcase.sides[8]!, move: "hold", seconds: to - from });
  /** Adds `shot` there, chosen, with the playhead at its start. One that walks opens in Free view, where its way is. */
  const insert = (shot: TourShot, stretch: Stretch) => {
    keep(addShot(showcase.settled(), shot, stretch, timing));
    clock.seek(stretch.from);
    choose(shot.id);
    if (walkOf(shot)) showWalk(shot.id);
    else show("camera");
  };
  const add = (move: CameraMove): boolean => {
    const stretch = room();
    const shot = stretch && newShot(selected?.name ?? t("tour.newShot"), stretch);
    const fields = shot && movedBy(shot, move, true);
    if (!stretch || !fields) return false;
    insert({ ...shot, ...fields }, stretch);
    return true;
  };
  /**
   * Adds a shot of a thing, a part or a group, from the side you look from now: the camera follows it,
   * or holds still. What stands in its way turns see-through. Gives whether there was room for it.
   */
  const filmThing = ({ id, name }: { id: string; name: string }, follows: boolean): boolean => {
    const [stretch, pose] = [askRoom(), view.current?.pose()];
    if (!stretch || !pose) return false;
    const from = pose.position.map((at, axis) => at - pose.target[axis]!) as [number, number, number];
    const follow = follows ? id : undefined;
    const start = showcase.viewFor(undefined, follow, showcase.holdOn(id, from) ?? pose);
    if (!start) return false;
    // The shot is about these parts: they stay solid while it looks through what is in their way.
    const parts = showcase.partsAt(id);
    const about = parts.length > 0 && parts.length <= VIEW_PARTS_MAX && { parts: [...parts] };
    // One the whole tour hides shows in the shot that is about it.
    const shown = shotHiding({}, showcase.tour.hides ?? NO_PARTS, parts, false);
    insert({ ...newShot(name, stretch), ...about, ...shown, camera: { start, end: start, ...(follow && { follow }) }, seeThrough: "auto" }, stretch);
    return true;
  };

  /** The frame of the chosen shot, found again only when what it frames changes, not as you drag it. */
  const chosenFrame = useMemo(() => (on && framing ? dressed.framesOf([JSON.parse(framing) as TourShot], FILM_SHAPE)?.[0] : undefined), [on, framing, dressed]);
  /** The camera's way through the chosen shot, for the 3D view: where it starts and ends, and the places between. */
  const way = useMemo(() => {
    if (!chosenFrame || !chosenIn) return null;
    const { line, arrive, end } = chosenIn;
    const at = (u: number) => chosenFrame(u, playheadAt(line + u * (end - arrive), timing.cycle));
    return { start: at(0), end: at(1), path: Array.from({ length: PLACES + 1 }, (_, n) => at(n / PLACES)) };
  }, [chosenFrame, chosenIn, timing.cycle]);

  const chosenWalk = useMemo(() => (chosenShot ? walkIn(chosenShot) : undefined), [chosenShot, walkIn]);
  /** What the chosen shot's walk goes through, found once nothing moves on the page. Until then, what it went through before. */
  const [met, setMet] = useState<{ id: string; bumps: readonly Bump[] } | null>(null);
  /** What that hangs on, or null with nothing to find: with Auto the shot looks through all of it. */
  const meetsKey = on && !away && showcase.ready && chosenWalk && chosenIn && chosenShot?.seeThrough !== "auto" ? `${dress}|${chosenShot?.id}|${wayKey(chosenIn)}` : null;
  const lookForBumps = useEffectEvent(() => {
    const at = film.shots.findIndex((one) => one === chosenIn);
    const frame = chosenShot && frameOf(chosenShot);
    if (chosenShot && frame && at >= 0) setMet({ id: chosenShot.id, bumps: walksInto(chosenShot, viewsOf(at, frame)) });
  });
  useEffect(() => {
    if (meetsKey !== null) return whenQuiet(() => lookForBumps());
  }, [meetsKey]);
  /** The chosen shot's walk, with the way it goes and where it goes through things that the shot doesn't look through. */
  const walk = useMemo((): ChosenWalk | null => {
    if (!chosenWalk || !chosenShot) return null;
    const way = wayOf(chosenWalk);
    const { seeThrough } = chosenShot;
    const spots = met?.id === chosenShot.id && seeThrough !== "auto" ? spotsOf(met.bumps, way.length, seeThrough ?? NO_PARTS) : [];
    return { camera: chosenWalk, way, spots };
  }, [chosenWalk, chosenShot, met]);
  const [pointed] = useState(pointedStore);

  const pictures = useShotPictures();
  /** The loops the row shows, with one you added that has no shot yet. */
  const [added, setAdded] = useState(1);
  const cycles = Math.max(cyclesOf(shots, timing), added);
  // Another tour starts with none of its shots chosen, on the cycles it has. Two tours may have shots of the same ids.
  const [openId, setOpenId] = useState(tourId);
  if (openId !== tourId) {
    setOpenId(tourId);
    setTrying(null);
    setAdded(1);
    setMet(null);
    choose(null);
  }
  // With the last shot of its last cycle gone, the line stands in the one before it.
  const beyond = !dragging && !clock.playing && clock.cycle > cycles;
  const comeBack = useEffectEvent(() => clock.pickCycle(cycles));
  useEffect(() => {
    if (beyond) comeBack();
  }, [beyond]);
  /** Where a shot stands on the line, covered or not. */
  const blockOf = (id: string) => blocksOf(shots, timing).find(({ shot }) => shot.id === id);

  /** Where a shot stands, in the seconds of its cycle, for as long as the film shows it. */
  const spanOf = (shot: TourShot) => {
    const [shown, block] = [film.shots.find((one) => one.shot === shot), blockOf(shot.id)];
    const from = shown?.line ?? block?.from ?? 0;
    const to = shown ? shown.line + shown.end - shown.arrive : (block?.to ?? from);
    const cycle = loopOf(from, timing.cycle || 1) + 1;
    const zero = (cycle - 1) * timing.cycle;
    return { cycle, from: from - zero, to: to - zero, covered: block?.covered ?? false };
  };

  /** Chooses a shot: the playhead goes to its start, and the stage to what its camera sees. */
  const open = (id: string) => {
    const block = blockOf(id);
    choose(id);
    if (block) clock.seek(Math.max(0, block.from));
    show("camera");
  };
  /**
   * Shows a change of Kinora's as it starts to wait: its shot in Camera view, or a new way to walk on the
   * machine. Of several shots the row shows the first, and the stage stays as it is, unless the film has it.
   */
  const openWaiting = useEffectEvent((changed: readonly ChangedShot[]) => {
    // Of what the whole tour hides: that shows in Camera view.
    if (asked?.hides) return show("camera");
    const first = changed.find(({ after }) => after);
    if (!first) {
      // One that goes: the film shows what comes in its place.
      const gone = blocksOf(showcase.shots, timing).find(({ shot }) => shot.id === changed[0]?.id);
      choose(null);
      if (gone) clock.seek(Math.max(0, gone.from));
      show("camera");
    } else if (changed.length === 1 || mode === "camera") {
      open(first.id);
      if (changed.length === 1 && walksAnew(first)) showWalk(first.id);
    } else {
      const loops = changed.flatMap(({ after }) => (after ? [spanOf(after).cycle] : []));
      if (!loops.includes(clock.cycle)) clock.pickCycle(loops[0]!);
    }
  });
  /** The change that opened by itself: each does so once, not again after the tour played on the whole stage. */
  const opened = useRef<Input["asked"]>(null);
  const openAsked = useEffectEvent((change: NonNullable<Input["asked"]>) => {
    // Its tour first: once that is open, this comes here again.
    if (!waiting) return showcase.open(change.tour);
    opened.current = change;
    openWaiting(waiting);
  });
  useEffect(() => {
    if (!asked || !leads || !on || away || opened.current === asked) return;
    const frame = requestAnimationFrame(() => openAsked(asked));
    return () => cancelAnimationFrame(frame);
  }, [asked, leads, on, away, tourId]);
  /** Shows the other version of the line in Camera view. The playhead stays as far into the chosen shot as it was, wherever that stands there, and goes to one that only the other version has. */
  const setVersion = (next: LineVersion) => {
    if (!offered) return;
    setPutAside(next === "now" ? waiting : null);
    const here = chosenId ? blockOf(chosenId) : undefined;
    const there = blocksOf(next === "kinora" ? offered : showcase.shots, timing).find(({ shot }) => shot.id === chosenId);
    if (!there) return;
    const at = clock.line();
    const into = here ? at - here.from : 0;
    if (here && (into < 0 || at > here.to)) return;
    // Just before its end at the latest: there the next shot, or a gap, shows already.
    const to = there.from + Math.min(into, there.to - there.from - SAME_PLACE);
    if (Math.abs(to - at) > SAME_PLACE) clock.seek(Math.max(0, to));
  };

  return {
    /** The id of the open tour. */
    tourId,
    mode,
    /** Shows what the tour's camera sees, or gives the stage back, with the camera where it is. */
    setMode: show,
    moved,
    asFilm,
    /** What the whole tour hides, as the line shows the tour. */
    hides: offeredHides ? (offeredHides.after ?? undefined) : showcase.tour.hides,
    /** What the film leaves out while a shot is on screen, or with none, as the line shows the tour. */
    hidingOf,
    /** Goes on in Free view from where your hand took the camera. */
    leave() {
      setMode("free");
      setMoved(true);
    },
    /** What the tour's camera sees at the playhead: where it stands, how dark a fade is, and what the film leaves out. Null while there is nothing to see. Read it as often as you like. */
    now(): { pose: CameraPose; dark: number; hiding: FilmHiding } | null {
      const moment = away ? null : momentNow();
      return moment && { pose: moment.pose, dark: moment.dark, hiding: hidingAt(moment) };
    },
    /** What the film shows now, as `useSeen` reads it. */
    seen,
    /** The camera's way through the chosen shot, or null with none chosen. */
    chosen: way,
    chosenShot,
    chosenAt,
    choose,
    open,
    /** Kinora's change that waits: until it is answered, nothing else changes the shots. */
    waiting: offered && waiting,
    /** Whether that change is about what the whole tour hides. */
    wholeWaits: offered !== null && asked?.hides !== undefined,
    version,
    setVersion,
    ghosts,
    /** Whether the stage shows a new way to walk of Kinora's that waits. */
    newWalk: mode === "free" && (waiting?.some((one) => one.id === chosenId && walksAnew(one)) ?? false),
    /** Plays the chosen shot alone, in Camera view. */
    playShot(speed: FilmSpeed) {
      const at = film.shots.findIndex(({ shot }) => shot === chosenShot);
      if (at < 0) return;
      show("camera");
      clock.play(speed, at);
    },
    /** The chosen shot's walk, or null when its camera doesn't walk. */
    walk,
    pointed,
    unseen,
    /** Shows the chosen shot's walk on the machine, in Free view. */
    showWalk: () => chosenShot && showWalk(chosenShot.id),
    /** What a walk goes through at `spot`, in words. */
    spotWords({ paths: [first, ...more] }: Spot): string {
      const thing = plain(nameOf(first!));
      return more.length > 0 ? t("tour.walk.goesThroughMore", { thing, count: more.length }) : t("tour.walk.goesThrough", { thing });
    },
    /** Changes the walk of the chosen shot, from how it is kept: shown while you drag, and kept once `done`. */
    setWalk(change: (walk: ShotWalk) => ShotWalk, done = true) {
      const shots = showcase.settled();
      const shot = shots.find(({ id }) => id === chosenId);
      const walk = shot && walkIn(shot);
      if (!walk) return;
      const changed = changeShot(shots, shot.id, { camera: change(walk) }, timing);
      if (done) keep(changed);
      else setTrying({ shots: changed, of: showcase.shots });
    },
    /** Puts back what you drag, for a drag that was cut short. */
    letGo: () => setTrying(null),
    /** Has the chosen shot look through `paths` too. */
    lookThrough(paths: readonly string[]) {
      if (!chosenShot || chosenShot.seeThrough === "auto") return;
      change(chosenShot.id, { seeThrough: [...new Set([...(chosenShot.seeThrough ?? NO_PARTS), ...paths])].slice(0, VIEW_PARTS_MAX) });
    },
    setStart: () => chosenShot && setEnd(chosenShot.id, "start"),
    setEnd: () => chosenShot && setEnd(chosenShot.id, "end"),

    shots,
    film,
    clock,
    cycle: Math.min(clock.cycle, cycles),
    cycles,
    addCycle() {
      setAdded(cycles + 1);
      clock.pickCycle(cycles + 1);
    },
    askRoom,
    add,
    filmThing,
    change,
    /** Has the camera of a shot do another move. */
    setMove(id: string, move: CameraMove) {
      const shot = showcase.settled().find((one) => one.id === id);
      // The one it has stays as it is, such as the points of a walk.
      const fields = shot && moveOf(shot) !== move && movedBy(shot, move);
      if (!fields) return;
      change(id, fields);
      if (move === "walk") showWalk(id);
    },
    /** Has the camera of a shot that follows a thing follow another one, from where the shot starts now. */
    setFollow(id: string, follow: string) {
      const shot = showcase.settled().find((one) => one.id === id);
      const own = shot && dollyOf(shot);
      if (!own) return;
      const at = startOf(shot);
      const { start, end } = showcase.cameraThen(own, shot.step, at);
      const kept = (pose: ShotCamera["start"]) => showcase.poseFor(pose, follow, at, shot.step);
      change(id, { camera: { start: kept(start), end: kept(end), follow } });
    },
    /** Shows a shot at `at` while you drag it, and keeps it there once `done`. */
    place(id: string, at: { from: number; to?: number }, done: boolean) {
      const next = placeShot(showcase.settled(), id, at, timing);
      if (done) keep(next);
      else setTrying({ shots: next, of: showcase.shots });
    },
    remove(id: string) {
      keep(showcase.settled().filter((shot) => shot.id !== id));
      if (chosenId === id) choose(null);
    },
    spanOf,
    /** Has a shot start at `from` in the loop `cycle`, and last `seconds` when you say so. */
    put(id: string, cycle: number, from: number, seconds?: number) {
      const line = (cycle - 1) * timing.cycle + from;
      keep(placeShot(showcase.settled(), id, { from: line, to: seconds && line + seconds }, timing));
    },
    /** The shot a split at the playhead would cut in two, by its id, or null. */
    splits: () => (shots.length < SHOTS_MAX ? (splitAt(shots, clock.line(), timing)?.shot.id ?? null) : null),
    split() {
      const [from, line, id] = [showcase.settled(), clock.line(), newId()];
      const block = shots.length < SHOTS_MAX ? splitAt(from, line, timing) : null;
      if (!block) return;
      const { shot } = block;
      const u = (line - block.from) / (block.to - block.from);
      const [walks, own] = [walkIn(shot), dollyOf(shot)];
      const follows = own?.follow !== undefined && { follow: own.follow };
      // Beside a thing it follows, a camera only goes from its start to its end, whatever its move says.
      const way: TourShot = own && follows ? { ...shot, move: "hold", camera: { start: own.start, end: own.end } } : shot;
      const stays = way.move === "hold" && (!own || oneView({ start: own.start, end: own.end }));
      // Its camera's way is split where it is now. A walk stops there and sets off again. One that stands still just stays.
      const frame = walks || stays ? null : frameOf(way);
      const [start, middle, end] = frame ? [0, u, 1].map((at) => inMm(frame(at, 0))) : [];
      keep(splitShot(from, line, id, timing, walks ? splitWalk(walks, u) : start && middle && end ? [{ start, end: middle, ...follows }, { start: middle, end, ...follows }] : undefined));
      choose(id);
    },
    canCopy: (id: string) => shots.length < SHOTS_MAX && roomForCopy(shots, id, timing) !== null,
    copy(id: string) {
      const from = showcase.settled();
      const [shot, stretch] = [from.find((one) => one.id === id), roomForCopy(from, id, timing)];
      if (!shot || !stretch) return;
      const copy = { ...shot, id: newId() };
      keep(addShot(from, copy, stretch, timing));
      choose(copy.id);
    },

    pictures,
    /** The shots of a tour made from the motion, each as soon as the 3D view looked along it. */
    looked: showcase.looked,
    /** Whether all its shots are, as those of a tour of your own always are. */
    known: showcase.known,
    /** What the picture of a shot, framed as `framed` says, hangs on, or null while it can't be drawn. */
    pictureKey(shot: TourShot, end: PictureEnd, framed = shot): string | null {
      const { cycle, from, to } = spanOf(shot);
      const at = (cycle - 1) * timing.cycle + (end === "start" ? from : to);
      return on && !away && showcase.ready ? [dress, end, framingOf(framed), JSON.stringify(framed.seeThrough ?? null), at.toFixed(1)].join("|") : null;
    },
    /** Draws that picture, as the shot's camera starts or ends. */
    drawPicture(shot: TourShot, end: PictureEnd, framed = shot): string | undefined {
      const stage = view.current;
      const [frame, block] = [frameOf(framed), blockOf(shot.id)];
      const at = film.shots.findIndex((one) => one.shot === shot);
      if (!stage || !frame || !block || away) return undefined;
      const seconds = playheadAt(end === "start" ? block.from : block.to, timing.cycle);
      const glass = framed.seeThrough !== "auto" ? framed.seeThrough : at >= 0 ? glassFor(at) : null;
      return stage.hiddenAs(hidingOf(framed), () => stage.shotPicture({ pose: frame(end === "start" ? 0 : 1, seconds), at: seconds, glass }, PICTURE_WIDTH));
    },
    /** A picture of the stage as it is now, for the shot you are about to add. */
    drawView(): string | undefined {
      const [stage, pose] = [view.current, view.current?.pose()];
      return stage && pose ? stage.hiddenAs(hidingOf(), () => stage.shotPicture({ pose, at: stage.playhead() }, PICTURE_WIDTH)) : undefined;
    },
  };
}

export type CameraLine = ReturnType<typeof useCameraLine>;

/** What `pick` takes of what the film shows now: only the one who asks is drawn again, once that changes. */
export const useSeen = <T extends string | boolean | null>({ seen }: CameraLine, pick: (seen: Seen) => T): T => useStored(seen, pick);
