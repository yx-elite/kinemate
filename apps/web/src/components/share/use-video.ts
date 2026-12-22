"use client";

import { SharedFile, timing, USUAL_VIDEO, type VideoChoices } from "@kinemate/schema";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { useSavedChoices } from "@/components/saved-choices";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { timeLeft } from "@/lib/time-left";
import { formatOf } from "./film-format";
import { shotsOf, tourSeconds } from "./film-plan";
import { type Recorder, START, TOUR } from "./film-preview";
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
  const [picked, setPicked] = useState(TOUR);
  const newest = useRef(share);
  useEffect(() => {
    newest.current = share;
  });
  const [made, setMade] = useState<Made>({ made: 0, all: 0 });
  const set = share.preview?.film;
  const motion = set?.playback.motion;
  const times = useMemo(() => timing(motion?.steps ?? []), [motion]);
  const shots = useMemo(() => (set ? shotsOf(set, times, kept.speed) : []), [set, times, kept.speed]);
  const views = set?.playback.views ?? [];
  // Another version may not have the view, and a camera that stands still before a machine that does too makes no film.
  const camera = share.moves && (picked === START || views.some(({ id }) => id === picked)) ? picked : TOUR;
  const seconds = camera === TOUR ? tourSeconds(shots, times) : times.cycle * Number(kept.cycles);
  const { shape, quality, frames } = kept;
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
  const cannot = able?.format !== format || able.can ? undefined : able.any ? `This computer can't make ${quality === "2160" ? "4K" : "1080p"} at ${frames}` : "This browser can't make videos. Try Chrome or Edge";

  const { saving, save, stopSaving } = useSaveFile(JSON.stringify([share.asked, share.fileName, kept, camera]), async (signal) => {
    setMade({ made: 0, all: 0 });
    // The film shows what you chose last only once the helper answered, and once its machine is there.
    while (!newest.current.answered || !recorder.current?.ready) {
      if (newest.current.answered && newest.current.why) throw new Error(newest.current.why);
      await new Promise((done) => setTimeout(done, 50));
      signal.throwIfAborted();
    }
    let began: number | undefined;
    const video = await recorder.current.record({
      format,
      signal,
      onMade(made, all) {
        const now = performance.now();
        began ??= now;
        const elapsed = (now - began) / 1000;
        // The first pictures build what the rest use again, so they say little of how long it takes.
        setMade({ made, all, left: elapsed > 1.5 ? timeLeft(((all - made) * elapsed) / made) : undefined });
      },
    });
    return api.postBytes(`${moduleApi(workspaceId, moduleId, "share/video")}?${new URLSearchParams({ name: share.fileName })}`, SharedFile, video, signal);
  });

  return {
    set,
    choices: kept,
    camera,
    views,
    shots,
    timing: times,
    seconds,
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
