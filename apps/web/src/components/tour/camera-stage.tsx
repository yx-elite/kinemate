"use client";

import type { FilmHiding, TourLook } from "@kinemate/schema";
import { type CameraPose, filmFrame, type Frame, frameToward, type PreviewHandle, sameFrame } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type RefObject, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { CameraOnMachine } from "./camera-on-machine";
import { FilmFrame, frameStyle } from "./film-frame";
import { HidingNote } from "./film-hiding";
import { tourPlaying } from "./tour-meta";
import { type CameraLine, type LineVersion, useSeen } from "./use-camera-line";
import type { FilmHidingState } from "./use-film-hiding";
import { WalkOnMachine } from "./walk-on-machine";

/** Where the tour's camera stands at the playhead, how dark its picture is there, from 0 to 1, in a fade, and what the film leaves out. */
export type CameraNow = { pose: CameraPose; dark: number; hiding: FilmHiding };

/** The camera of the chosen shot: where it starts and ends, and the way between them. */
export type ChosenCamera = { start: CameraPose; end: CameraPose; path: readonly CameraPose[] };

/** How much the note about a view you moved takes over the small picture. */
const NOTE_ROOM = 48;
/** How far under the bar at the top a camera's sign stands, so its label stays clear of it. */
const CAMERA_ROOM = 12;

type Props = {
  view: RefObject<PreviewHandle | null>;
  camera: CameraLine;
  /** What the note over the film says after a change of what that hides. */
  said: FilmHidingState["said"];
  /** The look the film's words show in. */
  look: TourLook;
  /** Which way is up in the machine's own frame. */
  sky: readonly number[];
  /** How many pixels of each side of the stage lie under panels, cards and bars. */
  area: { left: number; right: number; top: number; bottom: number };
  canEdit: boolean;
  /** How tall Kinora's card with its change stands over the foot of the stage, in pixels: 0 while none does. */
  asks: number;
  /** Whether you write to Kinora in the bar at the foot of the stage, which is wide then. */
  writing: boolean;
  /** How far down the small picture in Free view stands, and how wide it is. None while null. */
  picture: { top: number; width: number } | null;
};

/** The two tours to compare while a change of Kinora's waits. */
const versions = (): readonly { value: LineVersion; label: string }[] => [
  { value: "now", label: t("tour.camera.films.now") },
  { value: "kinora", label: t("tour.camera.films.kinora") },
];

/**
 * The tour's camera on the 3D stage. In Camera view the largest film picture that fits between the cards
 * shows what the tour shows at the playhead, with the scene going on round it, dimmed. In Free view the
 * chosen shot's camera is drawn on the machine, with the way of one that walks on the floor, and a small picture shows what the tour's camera sees. With no
 * shot chosen the machine is all there is.
 * When you move the view by hand in Camera view, it goes on from there in Free view, and a note offers to
 * set the shot to it or to go back. While a change of Kinora's waits, the film shows it, and a choice at its
 * top goes back to the tour as it is now. There a note says where a part you just hid is hidden, too.
 *
 * Put it right over the 3D view, under the cards, and take it away while the tour plays. It draws in step
 * with the 3D view and never renders React per frame.
 */
export function CameraStage({ view, camera, said, look, sky, area: { left, right, top, bottom }, canEdit, asks, writing, picture }: Props) {
  const { mode, now, chosen, walk, moved, shots } = camera;
  const box = useRef<HTMLDivElement>(null);
  const film = useRef<HTMLDivElement>(null);
  const size = useSize(box);
  const frame = useMemo(() => size && filmFrame(size, { left, right, top, bottom }), [size, left, right, top, bottom]);
  useHeldCamera({ view, film, frame, on: mode === "camera", now, onTurned: camera.leave });
  const gap = useSeen(camera, (seen) => seen.gap);
  const showing = useSeen(camera, (seen) => seen.id);
  const at = shots.findIndex(({ id }) => id === showing);
  // Kinora's card or bar would stand over half of the film's words.
  const shot = gap || asks > 0 || writing ? undefined : shots[at];
  const onBack = () => camera.setMode("camera");
  const edits = canEdit && !camera.waiting;
  // A new walk of Kinora's shows whole again as a panel or card beside it comes or goes, such as the chat.
  const { newWalk, unseen, chosenShot } = camera;
  const showAgain = useEffectEvent(() => {
    if (chosenShot && newWalk) unseen.put(chosenShot.id);
  });
  useEffect(() => showAgain(), [left, right, asks]);

  return (
    <div ref={box} className="pointer-events-none absolute inset-0 overflow-clip">
      <AnimatePresence>
        {mode === "camera" && frame && (
          <FilmFrame ref={film} words={shot ? { id: shot.id, n: at + 1, title: shot.title, words: shot.words, look } : null} gap={gap} onAddShot={edits ? () => camera.add("hold") : undefined}>
            {camera.waiting ? <Segmented floats label={t("tour.camera.film")} value={camera.version} onChange={camera.setVersion} choices={versions()} /> : <AnimatePresence>{said && <HidingNote said={said} />}</AnimatePresence>}
          </FilmFrame>
        )}
      </AnimatePresence>
      <AnimatePresence>{mode === "free" && walk && <WalkOnMachine key="walk" view={view} line={camera} walk={walk} sky={sky} beside={{ left, right, top, bottom: bottom + asks }} canEdit={edits} />}</AnimatePresence>
      <AnimatePresence>{mode === "free" && (chosen || moved) && <CameraOnMachine key="machine" view={view} now={now} chosen={walk ? null : chosen} way={chosen?.path} shot={camera.chosenShot?.id} fit={moved ? undefined : (poses) => view.current?.fitCameras(poses, { left, right, top: top + CAMERA_ROOM, bottom: bottom + asks }) ?? false} walks={walk !== null} open={{ left, right: (size?.width ?? 0) - right }} gap={gap} picture={picture && { ...picture, top: picture.top + (moved ? NOTE_ROOM : 0) }} onBack={onBack} />}</AnimatePresence>
      <AnimatePresence>{mode === "free" && moved && <MovedNote left={left} right={right} top={top} onSet={edits && chosen && !walk ? { start: camera.setStart, end: camera.setEnd } : undefined} onBack={onBack} />}</AnimatePresence>
      <AnimatePresence>
        {mode === "free" && said && (
          <div key="said" style={{ left, right, top: top + (moved ? NOTE_ROOM : 0) }} className="absolute flex justify-center">
            <HidingNote said={said} />
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Holds the 3D view at the tour's camera while `on`, with its picture in `frame`, and then gives it back.
 * The frame glides as the cards beside it open and fold, the film's edge with it.
 */
function useHeldCamera({ view, film, frame, on, now, onTurned }: { view: Props["view"]; film: RefObject<HTMLDivElement | null>; frame: Frame | null; on: boolean; now: CameraLine["now"]; onTurned: () => void }) {
  const still = useReducedMotion() ?? false;
  /** While it holds the camera: where the frame is on its way, how dark the picture is, and whether your hand took the camera. */
  const held = useRef<{ frame: Frame | null; dark: number; taken: boolean }>({ frame: null, dark: 0, taken: false });

  const hold = useEffectEvent((seconds: number) => {
    const [stage, before] = [view.current, held.current];
    if (!stage || before.taken) return;
    if (!frame) {
      // The cards leave no room for the picture.
      before.frame = null;
      return stage.steer(null);
    }
    const next = before.frame && !still ? frameToward(before.frame, frame, seconds) : frame;
    const at = now();
    const dark = at?.dark ?? 0;
    // Only what changed: the page works out its look anew each time.
    if (!sameFrame(before.frame, next)) for (const [name, value] of Object.entries(frameStyle(next))) film.current?.style.setProperty(name, value);
    if (dark !== before.dark) film.current?.style.setProperty("--film-dark", String(dark));
    Object.assign(before, { frame: next, dark });
    stage.steer(at?.pose ?? null, next);
  });
  const taken = useEffectEvent(() => {
    held.current.taken = true;
    onTurned();
  });

  useEffect(() => {
    const stage = view.current;
    if (!on || !stage) return;
    held.current = { frame: null, dark: 0, taken: false };
    stage.watchTaken(() => taken());
    const stop = stage.eachFrame((seconds) => hold(seconds));
    return () => {
      stop();
      stage.watchTaken();
      // A tour that starts to play has the camera by now.
      if (!tourPlaying()) stage.steer(null);
    };
  }, [on, view]);
}

/** How big the box of `ref` is, once it is on the page. */
function useSize(ref: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setSize({ width: entry!.contentRect.width, height: entry!.contentRect.height }));
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, [ref]);
  return size;
}

/** Says that you moved the view and not the shot, with the ways on from there: set the shot to it, or go back. */
function MovedNote({ left, right, top, onSet, onBack }: { left: number; right: number; top: number; onSet?: { start: () => void; end: () => void }; onBack: () => void }) {
  const reduced = useReducedMotion() ?? false;
  const away = { opacity: 0, y: reduced ? 0 : -6 };
  return (
    <motion.div initial={away} animate={{ opacity: 1, y: 0 }} exit={away} transition={{ duration: 0.2 }} style={{ left, right, top }} className="absolute flex justify-center">
      <div role="status" className="menu on-stage pointer-events-auto flex h-9 items-center gap-1 pr-1 pl-3 text-(length:--fs-row) whitespace-nowrap">
        <span className="pr-2">
          {t("tour.camera.moved")}
          <span className="@max-[960px]/stage:hidden"> {t("tour.camera.movedShot")}</span>
        </span>
        {onSet && (
          <>
            <Button variant="raised" size="sm" onClick={onSet.start}>
              {t("tour.camera.setStart")}
            </Button>
            <Button variant="raised" size="sm" onClick={onSet.end}>
              {t("tour.camera.setEnd")}
            </Button>
          </>
        )}
        <Button size="sm" onClick={onBack}>
          {t("tour.camera.back")}
        </Button>
      </div>
    </motion.div>
  );
}
