"use client";

import { RAYS_SAMPLES, SharedFile, timing, type TourShot, USUAL_VIDEO, type VideoChoices, type VisualStyle } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { useCanTrace } from "@/components/look/use-can-trace";
import { fixed } from "@/components/motion/timeline/words";
import { useSavedChoices } from "@/components/saved-choices";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { timeLeft } from "@/lib/time-left";
import { formatOf } from "./film-format";
import { camerasOf, tourSeconds } from "./film-plan";
import type { Recorder } from "./film-preview";
import { emaPerFrame, estimateFilmSeconds, quickerHint, resolveVideoStyle } from "./rays-estimate";
import { useSaveFile } from "./use-save-file";
import type { Share } from "./use-share";

/** The video's own choices that stand under Advanced. */
const ADVANCED = ["quality", "frames", "colours"] as const satisfies (keyof VideoChoices)[];
const ADVANCED_RAYS = [...ADVANCED, "raysQuality"] as const satisfies (keyof VideoChoices)[];

/** Wait this long after the last choice before running the 3 test pictures, so clicking around never heats the chip. */
const ESTIMATE_DEBOUNCE_MS = 1000;

/** How far the recording is. `workedMs` is elapsed active time, for the stop confirmation. */
export type Made = { made: number; all: number; left?: string; workedMs: number };

/** Status of the 3-picture ray traced time estimate. */
export type RaysEstimate =
  | { state: "idle" }
  | { state: "estimating"; done: number; all: number }
  | { state: "ready"; seconds: number; perFrame: number; coldStart: number }
  | { state: "failed" };

/**
 * Everything behind the Share window's video, on top of what a video shares with the HTML file: the
 * version, the file's name, the fasteners, the watermark and the background. What you choose is kept for
 * next time, but not the camera: its views belong to one machine. `recorder` is the preview's, which
 * films what it shows. `on` says a video is what you make now: what makes one loads only then.
 */
export function useVideo({ workspaceId, moduleId, share, recorder, on }: { workspaceId: string; moduleId: string; share: Share; recorder: RefObject<Recorder | null>; on: boolean }) {
  const saved = useSavedChoices();
  const kept = saved.choices.video;
  const canTrace = useCanTrace();
  const noRays = canTrace === false;
  /** The camera you picked. At first it is the main tour, once that is known. */
  const [picked, setPicked] = useState<string>();
  /** Whether this computer has no graphics chip: it draws every film shaded. */
  const [plain, setPlain] = useState(false);
  /** Whether the 3D preview and its tour are ready for estimating. */
  const [previewReady, setPreviewReady] = useState(false);
  const newest = useRef(share);
  useEffect(() => {
    newest.current = share;
  });
  const [made, setMade] = useState<Made>({ made: 0, all: 0, workedMs: 0 });
  const set = share.preview?.film;
  const motion = set?.playback.motion;
  const times = useMemo(() => timing(motion?.steps ?? []), [motion]);
  const cameras = useMemo(() => (set ? camerasOf(set, times, kept.speed, share.moves) : []), [set, times, kept.speed, share.moves]);
  // Another version may not have the tour or the view.
  const camera = cameras.find(({ value }) => value === picked) ?? cameras[0];
  /** How long the tour of the shots `of` is once the preview knows where its camera cuts: a cut takes no time. */
  const [cut, setCut] = useState({ of: camera?.shots, skips: kept.skips, seconds: 0 });
  const secondsOf = (shots: readonly TourShot[]) => (cut.of === shots && cut.skips === kept.skips && cut.seconds > 0 ? cut.seconds : tourSeconds(shots, times, kept.skips));
  const seconds = !camera ? 0 : camera.shots ? secondsOf(camera.shots) : times.cycle * Number(kept.cycles);
  const { shape, quality, frames, raysQuality } = kept;
  /** The style of the Look page, which the film has too until you choose another one, and the style it has now. */
  const own: VisualStyle = set?.style ?? "shaded";
  // A computer that can't trace falls back to Realistic without changing the saved setting.
  const shown: VisualStyle = resolveVideoStyle({ own, choice: kept.style, plain, noRays });
  const isRays = shown === "raytraced";
  const format = useMemo(() => formatOf({ shape, quality, frames }), [shape, quality, frames]);

  /** Whether this browser can make each format it was asked about. */
  const [able, setAble] = useState<{ format: typeof format; can: boolean; any: boolean }>();
  useEffect(() => {
    if (!on) return;
    let live = true;
    void import("./record-film").then(async ({ canRecord }) => {
      const [can, any] = await Promise.all([canRecord(format), canRecord(formatOf(USUAL_VIDEO))]);
      if (live) setAble({ format, can, any });
    });
    return () => {
      live = false;
    };
  }, [on, format]);
  const cannot = able?.format !== format || able.can ? undefined : able.any ? t("share.video.tooMuch", { quality: quality === "2160" ? "4K" : "1080p", frames }) : t("share.video.noVideo");

  /** Cached per-frame ray tracing speed for the current scene & resolution/quality. Changing fps/speed/cycles reuses it without re-tracing. */
  const [measured, setMeasured] = useState<{ key: string; perFrame: number; coldStart: number } | { key: string; step: { done: number; all: number } } | { key: string; failed: true }>();
  const costKey = JSON.stringify([share.preview?.machine, share.asked.choices.background, share.asked.choices.fasteners, set?.playback.background, set?.playback.hidden.length, kept.colours, shape, quality, raysQuality, camera?.value]);

  const estimateAbort = useRef<AbortController | null>(null);
  const emaRef = useRef<number | undefined>(undefined);

  const { saving, save, stopSaving } = useSaveFile(JSON.stringify([share.asked, share.fileName, kept, camera?.value]), async (signal) => {
    // Stop any running estimate right away so recording can take the shared ray tracer immediately.
    estimateAbort.current?.abort();
    setMade({ made: 0, all: 0, workedMs: 0 });
    emaRef.current = measured && "perFrame" in measured && measured.key === costKey ? measured.perFrame : undefined;
    // The film shows what you chose last only once the helper answered, and once its machine is there.
    while (!newest.current.answered || !recorder.current?.ready) {
      if (newest.current.answered && newest.current.why) throw new Error(newest.current.why);
      await new Promise((done) => setTimeout(done, 50));
      signal.throwIfAborted();
    }
    const video = await recorder.current.record({
      format,
      raysSamples: isRays ? RAYS_SAMPLES[raysQuality] : undefined,
      signal,
      onMade(made, all, worked, latestMs) {
        if (isRays) {
          if (latestMs !== undefined && made > 1) emaRef.current = emaPerFrame(emaRef.current, latestMs / 1000);
          else if (latestMs !== undefined && emaRef.current === undefined) emaRef.current = latestMs / 1000;
          const left = emaRef.current !== undefined && made < all ? timeLeft((all - made) * emaRef.current) : undefined;
          setMade({ made, all, left, workedMs: worked });
          return;
        }
        // The first pictures build what the rest use again, so they say little of how long it takes.
        setMade({ made, all, left: worked > 1500 && made > 0 ? timeLeft(((all - made) * worked) / made / 1000) : undefined, workedMs: worked });
      },
    });
    return api.postBytes(`${moduleApi(workspaceId, moduleId, "share/video")}?${new URLSearchParams({ name: share.fileName })}`, SharedFile, video, signal);
  });

  const making = saving.at === "saving";
  const alreadyMeasured = measured && "perFrame" in measured && measured.key === costKey;
  useEffect(() => {
    if (!on || !isRays || !canTrace || !previewReady || !share.answered || making || saving.at === "saved" || seconds <= 0 || alreadyMeasured) return;
    const stop = new AbortController();
    estimateAbort.current = stop;
    const timer = setTimeout(() => {
      if (stop.signal.aborted || !recorder.current?.ready) return;
      setMeasured({ key: costKey, step: { done: 1, all: 3 } });
      void recorder.current
        .estimate({
          format: formatOf({ shape, quality, frames: "24" }),
          samples: RAYS_SAMPLES[raysQuality],
          signal: stop.signal,
          onStep(done, all) {
            if (!stop.signal.aborted) setMeasured({ key: costKey, step: { done, all } });
          },
        })
        .then(
          ({ perFrame, coldStart }) => {
            if (!stop.signal.aborted) setMeasured({ key: costKey, perFrame, coldStart });
          },
          () => {
            if (!stop.signal.aborted) setMeasured({ key: costKey, failed: true });
          },
        );
    }, ESTIMATE_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      stop.abort();
      if (estimateAbort.current === stop) estimateAbort.current = null;
    };
  }, [on, isRays, canTrace, previewReady, share.answered, making, saving.at, seconds, costKey, alreadyMeasured, recorder, shape, quality, raysQuality]);

  const estimate: RaysEstimate = useMemo(() => {
    if (!isRays || !canTrace || seconds <= 0) return { state: "idle" };
    if (!measured || measured.key !== costKey) return { state: "estimating", done: 1, all: 3 };
    if ("failed" in measured) return { state: "failed" };
    if ("step" in measured) return { state: "estimating", done: measured.step.done, all: measured.step.all };
    // The shared tracer is already warm once the 3 test pictures finish; include coldStart only if someone hasn't warmed it.
    return {
      state: "ready",
      seconds: estimateFilmSeconds({ seconds, fps: Number(frames), perFrame: measured.perFrame, start: 0 }),
      perFrame: measured.perFrame,
      coldStart: measured.coldStart,
    };
  }, [isRays, canTrace, seconds, measured, costKey, frames]);

  const hint = useMemo(() => (estimate.state === "ready" ? quickerHint(kept, estimate.seconds, estimate.perFrame, seconds) : null), [estimate, kept, seconds]);

  const advancedFields = isRays ? ADVANCED_RAYS : ADVANCED;

  return {
    set,
    choices: kept,
    camera,
    /** All cameras, as the options of a menu: the tours, with how long each one is, and then the ones that stand still. */
    cameras: cameras.flatMap((one, at) => [...(at > 0 && !one.shots && cameras[at - 1]!.shots ? (["line"] as const) : []), { value: one.value, label: one.label, ...(one.shots && { detail: t("when.seconds", { seconds: fixed(secondsOf(one.shots), 0) }) }) }]),
    timing: times,
    seconds,
    tellTourSeconds: (found: number) => setCut({ of: camera?.shots, skips: kept.skips, seconds: found }),
    style: { own, shown, plain, noRays, isRays },
    tellPlain: setPlain,
    tellReady: setPreviewReady,
    format,
    /** Why a video can't be made with these choices here. */
    cannot,
    estimate,
    hint,
    made,
    choose: (change: Partial<VideoChoices>) => saved.choose({ video: { ...kept, ...change } }),
    chooseCamera: setPicked,
    changed: advancedFields.filter((field) => kept[field] !== USUAL_VIDEO[field]).length,
    /** Puts what stands under Advanced back to the usual. */
    reset: () => saved.choose({ video: { ...kept, ...Object.fromEntries(ADVANCED_RAYS.map((field) => [field, USUAL_VIDEO[field]])) } }),
    saving,
    save,
    stopSaving,
  };
}
export type Video = ReturnType<typeof useVideo>;
