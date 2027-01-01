"use client";

import { Mark } from "@kinemate/design";
import { uiColors } from "@kinemate/design/tokens";
import type { DrawnBox, FilmSet, Timing, VideoChoices, VisualStyle } from "@kinemate/schema";
import { liveStyle } from "@kinemate/schema";
import { backdropOf, type Drawn, type PreviewHandle, type PreviewState, type Rays } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import { type CSSProperties, type Ref, useCallback, useEffect, useEffectEvent, useImperativeHandle, useRef, useState } from "react";
import { loadRays } from "@/components/look/use-can-trace";
import { useSettled } from "@/components/tour/use-settled";
import { useTourSet } from "@/components/tour/use-tour-set";
import { Button } from "@/components/ui/button";
import { useHeldDark } from "@/hooks/use-dark";
import { moduleApi } from "@/lib/hrefs";
import { type FilmFormat, ratioOf } from "./film-format";
import { createDresser, type FilmCamera, type FilmPlan, stillFilm, tourFilm } from "./film-plan";
import { PlaybackView } from "./playback-view";

/** Records or estimates the film on show, sharing one ray tracer between both. */
export type Recorder = {
  /** Whether the film is ready to record or estimate, or never will be. */
  ready: boolean;
  /** Runs 3 spread test pictures and returns warm seconds per picture. */
  estimate: (job: { format: FilmFormat; samples: number; onStep: (done: number, all: number) => void; signal: AbortSignal }) => Promise<number>;
  record: (job: { format: FilmFormat; raysSamples?: number; onMade: (made: number, all: number, worked: number, latestMs?: number) => void; signal: AbortSignal }) => Promise<Blob>;
};

const NO_SHOTS: readonly never[] = [];

/** Waits until the camera stands still, after a glide or a drag that runs out. */
async function stands(stage: PreviewHandle) {
  let before: string;
  let now = "";
  do {
    before = now;
    await new Promise((done) => setTimeout(done, 50));
    now = JSON.stringify(stage.pose());
  } while (now !== before);
}

type Props = {
  workspaceId: string;
  moduleId: string;
  set: FilmSet;
  video: VideoChoices;
  /** How the film is drawn. A ray traced film shows live as Realistic while choosing. */
  style: VisualStyle;
  /** Says whether this computer has no graphics chip, and so draws every film shaded. */
  onPlain: (plain: boolean) => void;
  /** Tells when the 3D preview and tour are ready for estimating or recording. */
  onReady?: (ready: boolean) => void;
  camera: FilmCamera;
  timing: Timing;
  /** Says how long the film of the tour is, in seconds, now that the 3D view knows where its camera cuts. */
  onTourSeconds: (seconds: number) => void;
  /** Nothing can be changed now: it records, or the video is saved. */
  closed: boolean;
  ref: Ref<Recorder>;
};

/**
 * The film itself, small, in the video's shape: the same picture the video gets, only live. A camera
 * that stands still is yours to frame: drag to turn, scroll to zoom. While it records, it shows each
 * picture as it is made.
 */
export function FilmPreview({ workspaceId, moduleId, set, video, style: visual, onPlain, onReady, camera, timing, onTourSeconds, closed, ref }: Props) {
  const { playback, revision } = set;
  const tour = camera.shots !== undefined;
  const { shots = NO_SHOTS } = camera;
  const own = !(tour && camera.made);
  const { motion, watermark } = playback;
  const view = useRef<PreviewHandle>(null);
  const frame = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLParagraphElement>(null);
  const dim = useRef<HTMLDivElement>(null);
  const raysPreview = useRef<HTMLCanvasElement>(null);
  const plan = useRef<FilmPlan>(null);
  const busy = useRef(false);
  /** Shared ray tracer kept warm across estimating and recording. */
  const sharedRays = useRef<Promise<Rays> | null>(null);
  /** The last recording or estimate, until it has really ended: one you cancelled still closes cleanly. */
  const last = useRef<Promise<unknown>>(Promise.resolve());
  const plain = useRef(false);
  /** Where the film stands, in seconds: a choice that changes how it looks goes on from there. */
  const at = useRef(0);
  const [state, setState] = useState<PreviewState>("loading");
  const [raysShown, setRaysShown] = useState(false);
  const [boxes, setBoxes] = useState<ReadonlyMap<string, DrawnBox>>();
  /** The shape the 3D view has now: a camera frames the machine for it. */
  const [ratio, setRatio] = useState("");
  /** The camera and the shape you framed the shot for: another one starts afresh. */
  const [framedFor, setFramedFor] = useState<string>();
  const shot = `${camera.value} ${ratio}`;
  const framed = framedFor === shot;
  const onMiddles = useCallback((_: unknown, found: ReadonlyMap<string, DrawnBox>) => setBoxes(found), []);
  const onDrawn = useCallback((drawn: Drawn) => {
    plain.current = drawn.plain;
    onPlain(drawn.plain);
  }, [onPlain]);
  const calm = useReducedMotion() ?? false;
  // A film keeps the theme of its first picture to the last, whatever the page does meanwhile.
  const pageDark = useHeldDark(closed);
  const dark = video.colours === "own" ? pageDark : video.colours === "dark";
  const backdrop = backdropOf(playback.background, dark, visual);
  const ready = state === "ready";
  const { skips } = video;
  const saved = tour ? undefined : camera.view;
  const { placement } = playback;

  useEffect(() => {
    // Heard after the 3D view, which watches its own box, took its new size.
    const watch = new ResizeObserver(([{ contentRect }]) => setRatio((contentRect.width / contentRect.height).toFixed(1)));
    watch.observe(frame.current!);
    return () => watch.disconnect();
  }, []);

  const goToCamera = () => (saved ? view.current?.goTo(saved) : view.current?.showWhole());
  const frameAnew = useEffectEvent(goToCamera);
  useEffect(() => {
    if (ready) frameAnew();
  }, [ready, shot]);
  useEffect(() => {
    at.current = 0;
  }, [camera.value]);

  const from = useTourSet(view, motion, placement, timing, { hides: camera.hides, fasteners: playback.hidden }, boxes);
  // The groups are measured as the machine opens: until then a camera has nothing to follow.
  const made = useSettled(shots, from.settle, ready && !own, { shape: video.shape });
  const going = own ? shots : made.shots;
  /** Whether the film is known: a tour Kinemate made is, once the 3D view looked along it. */
  const known = own || made.done;
  const previewReady = ready && known;
  const tellReady = useEffectEvent((isReady: boolean) => onReady?.(isReady));
  useEffect(() => {
    tellReady(previewReady);
  }, [previewReady]);

  // Free the WebGPU tracer once style leaves Ray traced or the dialog closes.
  const releaseRays = useCallback(() => {
    const mine = sharedRays.current;
    sharedRays.current = null;
    if (mine) void mine.then((made) => made.dispose(), () => undefined);
  }, []);
  useEffect(() => {
    if (visual !== "raytraced") releaseRays();
  }, [visual, releaseRays]);
  useEffect(() => releaseRays, [releaseRays]);
  const showRays = raysShown && closed;

  const acquireRays = () => {
    if (!sharedRays.current) {
      const canvas = document.createElement("canvas");
      sharedRays.current = loadRays().then((mod) => mod.createRays(canvas));
      sharedRays.current.catch(() => {
        sharedRays.current = null;
      });
    }
    return sharedRays.current;
  };

  const tellSeconds = useEffectEvent(onTourSeconds);
  // Plays the film round and round.
  useEffect(() => {
    const stage = view.current;
    if (!ready || !known || !stage) return;
    const film = tour ? tourFilm(from, motion, going, timing, { skips, calm }) : stillFilm(motion, timing, Number(video.cycles));
    // The video never leaves a camera move out: only this preview does, for you.
    plan.current = tour && calm ? tourFilm(from, motion, going, timing, { skips }) : film;
    if (tour && film) tellSeconds(film.seconds);
    if (!film || film.seconds === 0) return;
    let dress = createDresser(stage);
    let before = performance.now();
    const play = (now: number) => {
      next = requestAnimationFrame(play);
      if (busy.current) {
        // The video hid other parts and turned others to glass: tell all of it again after.
        dress = createDresser(stage);
        return;
      }
      const moment = film.at(at.current % film.seconds);
      stage.setPlayhead(moment.playhead);
      if (moment.pose) stage.steer(moment.pose);
      dress(moment);
      dim.current?.style.setProperty("opacity", String(moment.dark));
      at.current = (at.current % film.seconds) + Math.min((now - before) / 1000, 0.1);
      before = now;
    };
    let next = requestAnimationFrame(play);
    return () => {
      cancelAnimationFrame(next);
      dress();
      stage.steer(null);
    };
  }, [ready, known, tour, from, motion, going, timing, calm, skips, video.cycles, ratio]);

  const drawPreviewFrame = (source: HTMLCanvasElement) => {
    const dst = raysPreview.current;
    if (!dst) return;
    const scale = Math.min(1, 960 / Math.max(source.width, source.height));
    const [w, h] = [Math.max(1, Math.round(source.width * scale)), Math.max(1, Math.round(source.height * scale))];
    if (dst.width !== w || dst.height !== h) {
      dst.width = w;
      dst.height = h;
    }
    dst.getContext("2d", { alpha: false })?.drawImage(source, 0, 0, w, h);
    setRaysShown(true);
  };

  const runEstimate: Recorder["estimate"] = async (job) => {
    // One you stopped while it waited its turn must not make a ray tracer that nobody lets go.
    job.signal.throwIfAborted();
    const [stage, film] = [view.current, plan.current];
    if (!stage || !film || film.seconds <= 0) throw new Error(t("share.video.no3d"));
    const [{ estimateRaysFilm }, tracer] = await Promise.all([import("./record-film"), acquireRays()]);
    job.signal.throwIfAborted();
    busy.current = true;
    try {
      if (!tour) await stands(stage);
      return await estimateRaysFilm({ stage, plan: film, tracer, ...job });
    } catch (error) {
      if (!job.signal.aborted) releaseRays();
      throw error;
    } finally {
      busy.current = false;
    }
  };

  const film: Recorder["record"] = async ({ raysSamples, ...job }) => {
    job.signal.throwIfAborted();
    const [stage, box, film] = [view.current, frame.current, plan.current];
    if (!stage || !box || !film) throw new Error(t("share.video.no3d"));
    const { recordFilm } = await import("./record-film");
    const rays = raysSamples !== undefined ? { tracer: await acquireRays(), samples: raysSamples, onFrame: drawPreviewFrame } : undefined;
    job.signal.throwIfAborted();
    // The last recording's picture must not show until this one has its first.
    setRaysShown(false);
    busy.current = true;
    try {
      dim.current?.style.setProperty("opacity", "0");
      if (!tour) await stands(stage);
      return await recordFilm({ stage, plan: film, frame: box, mark: mark.current, fine: !plain.current, rays, ...job });
    } catch (error) {
      if (rays && !job.signal.aborted) releaseRays();
      throw error;
    } finally {
      busy.current = false;
    }
  };
  useImperativeHandle(ref, () => ({
    ready: state === "failed" || previewReady,
    estimate(job) {
      const mine = last.current.then(() => runEstimate(job));
      last.current = mine.catch(() => undefined);
      return mine;
    },
    record(job) {
      const mine = last.current.then(() => film(job));
      last.current = mine.catch(() => undefined);
      return mine;
    },
  }));

  const still = ready && !tour && !closed;
  const ground = dark ? `color-mix(in oklab, ${uiColors.dark.surface} 45%, var(--km-carbon))` : uiColors.light.hover;
  const shades = backdrop.dark ? uiColors.dark : uiColors.light;
  const wide = ratioOf(video.shape);
  // As big as fits, in the video's own shape.
  const style = { width: `round(min(100cqw, ${wide} * 100cqh), 2px)`, aspectRatio: wide, "--fill-stage": ground, ...backdrop.style } as CSSProperties;
  return (
    <div className="group/film relative grid size-full place-items-center p-3 [container-type:size]">
      <div ref={frame} style={style} className="film-frame stage-floor relative overflow-clip [container-type:size]" onPointerDown={() => still && setFramedFor(shot)} onWheel={() => still && setFramedFor(shot)}>
        {!ready && (
          <p role="status" className="on-stage absolute inset-0 grid place-items-center text-xs text-muted-foreground">
            {t(state === "failed" ? "share.video.no3d" : "share.video.opening")}
          </p>
        )}
        <div className={cn("absolute inset-0 transition-opacity duration-300", !ready && "opacity-0")}>
          <PlaybackView
            ref={view}
            src={`/api/${moduleApi(workspaceId, moduleId, `revisions/${revision}/model/model.glb`)}`}
            label={t(still ? "share.video.filmToFrame" : "share.video.film")}
            playback={playback}
            style={liveStyle(visual)}
            backdrop={backdrop}
            onMiddles={onMiddles}
            onState={setState}
            onDrawn={onDrawn}
            className={cn("size-full touch-none", still ? "cursor-grab active:cursor-grabbing" : "pointer-events-none")}
          />
        </div>
        <canvas ref={raysPreview} aria-hidden className={cn("pointer-events-none absolute inset-0 z-20 size-full transition-opacity duration-150", !showRays && "opacity-0")} />
        <div ref={dim} aria-hidden className="pointer-events-none absolute inset-0 bg-carbon opacity-0" />
        {watermark && (
          // Its plate is in the video's own colours, so it can be read whatever moves behind it.
          <p
            ref={mark}
            style={{ color: shades.ink, backgroundColor: `color-mix(in srgb, ${shades.surface} 65%, transparent)`, borderRadius: "1.2cqmin" }}
            className="pointer-events-none absolute right-[2.4cqmin] bottom-[2.4cqmin] flex h-[4.8cqmin] items-center gap-[0.9cqmin] px-[1.5cqmin] text-[2.4cqmin] leading-none whitespace-nowrap [&>svg]:size-[2.8cqmin]"
          >
            <Mark theme={backdrop.dark ? "dark" : "light"} size={12} decorative />
            <span>{t("share.video.madeWith")}</span>
          </p>
        )}
      </div>
      {still && (
        <div className={cn("veil absolute top-5 left-5 flex h-7 items-center px-2.5 text-xs transition-opacity", !framed && "pointer-events-none opacity-0 group-hover/film:opacity-100")}>
          {framed ? (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="px-0 text-xs"
              onClick={() => {
                setFramedFor(undefined);
                goToCamera();
              }}
            >
              {t("share.video.resetFraming")}
            </Button>
          ) : (
            t("share.video.toFrame")
          )}
        </div>
      )}
    </div>
  );
}
