"use client";

import { SharedFile, timing, type TourShot, USUAL_VIDEO, type VideoChoices, type VisualStyle } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { fixed } from "@/components/motion/timeline/words";
import { useSavedChoices } from "@/components/saved-choices";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { timeLeft } from "@/lib/time-left";
import { formatOf } from "./film-format";
import { camerasOf, tourSeconds } from "./film-plan";
import type { Recorder } from "./film-preview";
import { useSaveFile } from "./use-save-file";
import type { Share } from "./use-share";

/** The video's own choices that stand under Advanced. */
const ADVANCED = ["quality", "frames", "colours"] as const satisfies (keyof VideoChoices)[];

/** How far the recording is. */
export type Made = { made: number; all: number; left?: string };

/**
 * Everything behind the Share window's video, on top of what a video shares with the HTML file: the
 * version, the file's name, the fasteners, the watermark and the background. What you choose is kept for
 * next time, but not the camera: its views belong to one machine. `recorder` is the preview's, which
 * films what it shows. `on` says a video is what you make now: what makes one loads only then.
 */
export function useVideo({ workspaceId, moduleId, share, recorder, on }: { workspaceId: string; moduleId: string; share: Share; recorder: RefObject<Recorder | null>; on: boolean }) {
  const saved = useSavedChoices();
  const kept = saved.choices.video;
  /** The camera you picked. At first it is the main tour, once that is known. */
  const [picked, setPicked] = useState<string>();
  /** Whether this computer has no graphics chip: it draws every film shaded. */
  const [plain, setPlain] = useState(false);
  const newest = useRef(share);
  useEffect(() => {
    newest.current = share;
  });
  const [made, setMade] = useState<Made>({ made: 0, all: 0 });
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
  const { shape, quality, frames } = kept;
  /** The style of the Look page, which the film has too until you choose another one, and the style it has now. */
  const own: VisualStyle = set?.style ?? "shaded";
  const shown = plain ? "shaded" : kept.style === "own" ? own : kept.style;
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

  const { saving, save, stopSaving } = useSaveFile(JSON.stringify([share.asked, share.fileName, kept, camera?.value]), async (signal) => {
    setMade({ made: 0, all: 0 });
    // The film shows what you chose last only once the helper answered, and once its machine is there.
    while (!newest.current.answered || !recorder.current?.ready) {
      if (newest.current.answered && newest.current.why) throw new Error(newest.current.why);
      await new Promise((done) => setTimeout(done, 50));
      signal.throwIfAborted();
    }
    const video = await recorder.current.record({
      format,
      signal,
      onMade(made, all, worked) {
        // The first pictures build what the rest use again, so they say little of how long it takes.
        setMade({ made, all, left: worked > 1500 ? timeLeft(((all - made) * worked) / made / 1000) : undefined });
      },
    });
    return api.postBytes(`${moduleApi(workspaceId, moduleId, "share/video")}?${new URLSearchParams({ name: share.fileName })}`, SharedFile, video, signal);
  });

  return {
    set,
    choices: kept,
    camera,
    /** All cameras, as the options of a menu: the tours, with how long each one is, and then the ones that stand still. */
    cameras: cameras.flatMap((one, at) => [...(at > 0 && !one.shots && cameras[at - 1]!.shots ? (["line"] as const) : []), { value: one.value, label: one.label, ...(one.shots && { detail: t("when.seconds", { seconds: fixed(secondsOf(one.shots), 0) }) }) }]),
    timing: times,
    seconds,
    tellTourSeconds: (found: number) => setCut({ of: camera?.shots, skips: kept.skips, seconds: found }),
    style: { own, shown, plain },
    tellPlain: setPlain,
    format,
    /** Why a video can't be made with these choices here. */
    cannot,
    made,
    choose: (change: Partial<VideoChoices>) => saved.choose({ video: { ...kept, ...change } }),
    chooseCamera: setPicked,
    changed: ADVANCED.filter((field) => kept[field] !== USUAL_VIDEO[field]).length,
    /** Puts what stands under Advanced back to the usual. */
    reset: () => saved.choose({ video: { ...kept, ...Object.fromEntries(ADVANCED.map((field) => [field, USUAL_VIDEO[field]])) } }),
    saving,
    save,
    stopSaving,
  };
}
export type Video = ReturnType<typeof useVideo>;
