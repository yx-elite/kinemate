"use client";

import { blocksOf, carriedThings, filmOf, moverOf, ownerOf, playheadAt, SHOTS_MAX, shotAt, type ShotCamera, TOUR_TITLE_MAX, type TourShot } from "@kinemate/schema";
import { type CameraPose, FILM_SHAPE, type PreviewHandle } from "@kinemate/viewer";
import { useReducedMotion } from "motion/react";
import { type RefObject, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { newId } from "@/components/model/views-card";
import { cyclesOf } from "@/components/motion/timeline/camera-layout";
import type { CameraMove } from "./camera-moves";
import { addShot, changeShot, placeShot, roomAt, roomForCopy, sameShots, splitAt, splitShot, type Stretch } from "./tour-edits";
import { glassAt, inMm, type Moment, momentOf, oneView, type ShotFrame, shotViews } from "./tour-path";
import { type FilmSpeed, useFilmClock } from "./use-film-clock";
import { type PictureEnd, useShotPictures } from "./use-shot-pictures";
import type { Showcase } from "./use-showcase";

/** What the stage shows: what the tour's camera sees at the playhead, or whatever you look at. */
export type CameraMode = "camera" | "free";

/** How wide a shot's picture is, in pixels. */
const PICTURE_WIDTH = 160;
/** How many places along its way the chosen shot's path is drawn through. */
const PLACES = 24;
const NO_PARTS: readonly string[] = [];

type Shots = readonly TourShot[];

/** The shot at the playhead, by its id, and whether no shot shows there: the film skips that part. */
type Seen = { id: string | null; gap: boolean };
const NONE_SEEN: Seen = { id: null, gap: false };

/** What the film shows, for those who watch it: it changes while the film plays, and drawing the whole timeline again then would hold the film up. */
function seenStore() {
  let seen = NONE_SEEN;
  const watchers = new Set<() => void>();
  return {
    now: () => seen,
    watch(watcher: () => void) {
      watchers.add(watcher);
      return () => void watchers.delete(watcher);
    },
    put(next: Seen) {
      if (seen.id === next.id && seen.gap === next.gap) return;
      seen = next;
      for (const watcher of watchers) watcher();
    },
  };
}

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
};

/** What a shot's framing hangs on, and nothing of when it plays. */
const framingOf = ({ parts, step, from, move, camera }: TourShot) => JSON.stringify({ parts, step, from, move, camera });

/**
 * The tour as a line of the timeline: the shots with their places, the one you chose, which loop of the tour
 * shows, and Camera view, in which the stage shows what the tour's camera sees at the playhead and Play
 * plays the film. Every change goes through `showcase.changeShots`, so Undo takes it back.
 */
export function useCameraLine({ view, showcase, on, selected, clears, look }: Input) {
  const { timing, framesOf, glassOf, motion, hurry } = showcase;
  const still = useReducedMotion() ?? false;
  /** The shots as you drag one, before they are kept. A change from elsewhere ends the drag. */
  const [trying, setTrying] = useState<{ shots: Shots; of: Shots } | null>(null);
  const dragging = trying?.of === showcase.shots;
  const shots = dragging ? trying.shots : showcase.shots;
  const film = useMemo(() => filmOf(shots, timing), [shots, timing]);
  const clock = useFilmClock(view, film, timing);

  // It opens in Free view, and leaving the page leaves Camera view.
  const [asked, setMode] = useState<CameraMode>("free");
  const [chosenId, choose] = useState<string | null>(null);
  const [wasOn, setWasOn] = useState(on);
  if (wasOn !== on) {
    setWasOn(on);
    setMode("free");
    choose(null);
  }
  /** Whether Free view shows because you moved the view by hand in Camera view. */
  const [moved, setMoved] = useState(false);
  const [clearsSeen, setClearsSeen] = useState(clears);
  if (clearsSeen !== clears) {
    setClearsSeen(clears);
    choose(null);
    setMoved(false);
  }
  const mode = on ? asked : "free";
  // A tour made from the motion is looked along first, before you see much of it.
  useEffect(() => hurry(mode === "camera"), [mode, hurry]);
  /** Goes to one of the two views, as you ask for it. */
  const show = (next: CameraMode) => {
    setMoved(false);
    setMode(next);
  };
  /** Whether the tour plays on the whole stage: it holds the camera and the playhead then. */
  const away = showcase.player.state !== null;

  // The pictures are drawn again once the machine looks different.
  const [dressed, setDressed] = useState({ look, framesOf, version: 0 });
  if (dressed.framesOf !== framesOf || dressed.look !== look) setDressed({ look, framesOf, version: dressed.version + 1 });
  const { version } = dressed;

  const chosenAt = shots.findIndex(({ id }) => id === chosenId);
  const chosenShot = chosenAt >= 0 ? shots[chosenAt]! : null;
  const chosenIn = film.shots.find(({ shot }) => shot === chosenShot);
  const framing = chosenShot && framingOf(chosenShot);

  /** Each shot's frame, as the 3D view frames it for the film's picture, and what it looks through: found once, when it first shows, and again once the machine looks different, such as with parts hidden. */
  const known = useRef({ version, frames: new Map<string, ShotFrame>(), glass: new Map<string, readonly string[] | null>() });
  const memory = () => {
    if (known.current.version !== version) known.current = { version, frames: new Map(), glass: new Map() };
    return known.current;
  };
  const frameOf = (shot: TourShot): ShotFrame | null => {
    const { frames } = memory();
    const key = framingOf(shot);
    const found = frames.get(key) ?? framesOf([shot], FILM_SHAPE)?.[0];
    if (found) frames.set(key, found);
    return found ?? null;
  };
  /** The parts the film's shot at `at` looks through. */
  const glassFor = (at: number): readonly string[] | null => {
    const { shot, line, arrive, end } = film.shots[at]!;
    if (shot.seeThrough !== "auto") return shot.seeThrough ?? null;
    const { glass } = memory();
    const key = [framingOf(shot), playheadAt(line, timing.cycle).toFixed(1), (end - arrive).toFixed(1)].join();
    const frame = frameOf(shot);
    if (!glass.has(key) && frame) {
      const frames: ShotFrame[] = [];
      frames[at] = frame;
      glass.set(key, glassOf(shot, () => shotViews(film, at, frames, timing, still)));
    }
    return glass.get(key) ?? null;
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
    const id = place ? film.shots[place.pass.shots[at]!.index]!.shot.id : null;
    const gap = place?.gap ?? false;
    seen.put({ id, gap });
    if (glassy) {
      const moment = momentNow();
      glaze(moment && glassAt(moment, glassFor));
    }
  });
  const { onFrame, tell } = clock;
  useEffect(() => onFrame(follow), [onFrame]);
  // A change of the shots, of the mode or of the machine shows at once, and so does the end of the tour on the whole stage.
  useEffect(() => tell(), [tell, film, version, mode, away, glassy]);
  const unglaze = useEffectEvent(() => {
    // The tour on the whole stage has the glass by now.
    if (away) glazed.current = null;
    else glaze(null);
  });
  useEffect(() => {
    if (glassy) return () => unglaze();
  }, [glassy]);
  const { pause } = clock;
  const stopFilm = useEffectEvent(() => pause());
  useEffect(() => {
    if (away || !on) stopFilm();
  }, [away, on]);

  /** Keeps `next` as the tour's shots. One that changes nothing leaves a tour made from the motion as it is. */
  const keep = (next: Shots) => {
    setTrying(null);
    if (!sameShots(next, showcase.settled())) showcase.changeShots(next);
  };
  const change = (id: string, next: Partial<TourShot>) => {
    const shots = showcase.settled();
    const { camera, step } = shots.find((shot) => shot.id === id) ?? {};
    keep(changeShot(shots, id, { ...(camera && "step" in next && { camera: showcase.cameraAt(camera, step, next.step) }), ...next }, timing));
  };

  /** The two ends of the camera's way through `shot`, in mm in the drawing's axes, as a camera of its own holds them. */
  const endsOf = (shot: TourShot): Pick<ShotCamera, "start" | "end"> | null => {
    if (shot.camera && (shot.move === "hold" || !oneView(shot.camera))) return shot.camera;
    const frame = frameOf(shot);
    return frame && { start: inMm(frame(0, 0)), end: inMm(frame(1, 0)) };
  };
  /** Makes the view now the start or the end of a shot: the camera then goes from one to the other. The other end stays where it was. */
  const setEnd = (id: string, end: PictureEnd) => {
    const shot = showcase.settled().find((one) => one.id === id);
    const here = shot && showcase.viewFor(shot.step, shot.camera?.follow);
    const ends = shot && endsOf(shot);
    if (!shot || !here || !ends) return;
    const camera: ShotCamera = { start: ends.start, end: ends.end, ...(shot.camera?.follow && { follow: shot.camera.follow }), [end]: here };
    // With both ends in one place it stands there.
    change(id, { camera, ...(oneView(camera) && { move: "hold" }) });
  };

  /** What the camera of `shot` follows when you haven't said: what its step moves, or else the chosen part, or else the first thing that moves. */
  const followFor = (shot: Pick<TourShot, "step">): string | undefined => {
    const step = motion?.steps.find(({ id }) => id === shot.step);
    const owner = step && ownerOf(step);
    if (motion?.groups.some(({ id }) => id === owner)) return owner;
    if (motion && selected && moverOf(motion.groups, selected.path)) return selected.path;
    return carriedThings(motion?.groups ?? [])[0]?.id ?? motion?.groups[0]?.id;
  };
  /**
   * The fields that make the camera of `shot` do `move`: through its own view when it has one, else as
   * Kinemate frames it. One that follows needs a view of its own: how Kinemate framed it, or with `here` the view now.
   */
  const movedBy = (shot: TourShot, move: CameraMove, here = false): Partial<TourShot> | null => {
    if (move !== "follow") {
      const at = here ? showcase.viewFor(shot.step) : shot.camera?.start;
      return here && !at ? null : { move, camera: at ? { start: at, end: at } : undefined };
    }
    const follow = followFor(shot);
    const ends = here ? null : endsOf(shot);
    const start = ends?.start ?? showcase.viewFor(shot.step, follow);
    return follow && start ? { camera: { start, end: start, follow } } : null;
  };

  /** Where a new shot would go, at the playhead. Null with no room, or with as many shots as a tour holds. */
  const room = (): Stretch | null => (shots.length < SHOTS_MAX ? roomAt(shots, clock.line(), timing) : null);
  const add = (move: CameraMove): boolean => {
    const [stretch, id] = [room(), newId()];
    if (!stretch) return false;
    const shot: TourShot = { id, title: selected?.name.slice(0, TOUR_TITLE_MAX) ?? "New shot", from: showcase.sides[8]!, move: "hold", seconds: 1 };
    const fields = movedBy(shot, move, true);
    if (!fields) return false;
    keep(addShot(showcase.settled(), { ...shot, ...fields }, stretch, timing));
    clock.seek(stretch.from);
    choose(id);
    show("camera");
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

  const pictures = useShotPictures();
  /** The loops the row shows, with one you added that has no shot yet. */
  const [added, setAdded] = useState(1);
  const cycles = Math.max(cyclesOf(shots, timing), added);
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
    const cycle = Math.max(1, Math.floor((from + 1e-6) / (timing.cycle || 1)) + 1);
    const zero = (cycle - 1) * timing.cycle;
    return { cycle, from: from - zero, to: to - zero, covered: block?.covered ?? false };
  };

  return {
    mode,
    /** Shows what the tour's camera sees, or gives the stage back, with the camera where it is. */
    setMode: show,
    moved,
    /** Goes on in Free view from where your hand took the camera. */
    leave() {
      setMode("free");
      setMoved(true);
    },
    /** What the tour's camera sees at the playhead: where it stands, and how dark a fade is. Null while there is nothing to see. Read it as often as you like. */
    now: (): { pose: CameraPose; dark: number } | null => (away ? null : momentNow()),
    /** Hears each time that changes, in the same turn as the playhead moves. */
    onFrame,
    /** What the film shows now, as `useSeen` reads it. */
    seen,
    /** The camera's way through the chosen shot, or null with none chosen. */
    chosen: way,
    chosenShot,
    chosenAt,
    choose,
    /** Chooses a shot: the playhead goes to its start, and the stage to what its camera sees. */
    open(id: string) {
      const block = blockOf(id);
      choose(id);
      if (block) clock.seek(Math.max(0, block.from));
      show("camera");
    },
    /** Plays the chosen shot alone, in Camera view. */
    playShot(speed: FilmSpeed) {
      const at = film.shots.findIndex(({ shot }) => shot === chosenShot);
      if (at < 0) return;
      show("camera");
      clock.play(speed, at);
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
    room,
    add,
    change,
    /** Has the camera of a shot do another move. */
    setMove(id: string, move: CameraMove) {
      const shot = showcase.settled().find((one) => one.id === id);
      const fields = shot && movedBy(shot, move);
      if (fields) change(id, fields);
    },
    /** Shows a shot at `at` while you drag it, and keeps it there once `done`. */
    place(id: string, at: { from: number; to?: number }, done: boolean) {
      const next = placeShot(showcase.settled(), id, at, timing);
      if (done) keep(next);
      else setTrying({ shots: next, of: showcase.shots });
    },
    remove(id: string) {
      const left = showcase.settled().filter((shot) => shot.id !== id);
      if (left.length === 0) return;
      keep(left);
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
      // Its camera's way is split where it is now, so nobody sees the cut until you change a half. One that stands still just stays.
      const frame = shot.camera?.follow === undefined && shot.move !== "hold" ? frameOf(shot) : null;
      const u = (line - block.from) / (block.to - block.from);
      const [start, middle, end] = frame ? [0, u, 1].map((at) => inMm(frame(at, 0))) : [];
      keep(splitShot(from, line, id, timing, start && middle && end ? [{ start, end: middle }, { start: middle, end }] : undefined));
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
      return on && !away && showcase.ready ? [version, end, framingOf(framed), JSON.stringify(framed.seeThrough ?? null), at.toFixed(1)].join("|") : null;
    },
    /** Draws that picture, as the shot's camera starts or ends. */
    drawPicture(shot: TourShot, end: PictureEnd, framed = shot): string | undefined {
      const stage = view.current;
      const [frame, block] = [frameOf(framed), blockOf(shot.id)];
      const at = film.shots.findIndex((one) => one.shot === shot);
      if (!stage || !frame || !block || away) return undefined;
      const seconds = playheadAt(end === "start" ? block.from : block.to, timing.cycle);
      const glass = framed.seeThrough !== "auto" ? framed.seeThrough : at >= 0 ? glassFor(at) : null;
      return stage.shotPicture({ pose: frame(end === "start" ? 0 : 1, seconds), at: seconds, glass }, PICTURE_WIDTH);
    },
    /** A picture of the stage as it is now, for the shot you are about to add. */
    drawView(): string | undefined {
      const [stage, pose] = [view.current, view.current?.pose()];
      return stage && pose ? stage.shotPicture({ pose, at: stage.playhead() }, PICTURE_WIDTH) : undefined;
    },
  };
}

export type CameraLine = ReturnType<typeof useCameraLine>;

/** What `pick` takes of what the film shows now: only the one who asks is drawn again, once that changes. */
export const useSeen = <T extends string | boolean | null>({ seen }: CameraLine, pick: (seen: Seen) => T): T =>
  useSyncExternalStore(
    seen.watch,
    () => pick(seen.now()),
    () => pick(NONE_SEEN),
  );
