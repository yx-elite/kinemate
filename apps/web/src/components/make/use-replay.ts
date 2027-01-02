"use client";

import type { Resolved } from "@kinemate/make";
import { type ConceptIdea, MakeStory } from "@kinemate/schema";
import { filmLong, FOLDS, type MakeBuild } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { type ReplayAnswer, type ReplayJob, type ReplayWork, SHOWS } from "./replay-work";
import { keepSheet } from "./sheet-fold";
import { useCycle } from "./use-cycle";

/** The words of the drawing are gone this long after it started to fold, in seconds. */
const WORDS = 0.3;

/**
 * One moment of the replay: how the machine works, as its sketch, the plan as it stood then, as a drawing, or the machine as it goes together in 3D.
 * For a moment there is both: the drawing `folds`, and only its words still stand on the page.
 */
export type Moment = { idea?: ConceptIdea; machine: Resolved; shows: "sketch" | "sheet" | "folds" | "parts"; words: string };

type Played = { starts: number[]; moments: Moment[]; long: number; build: MakeBuild | null; /** When its drawing starts to become the machine. */ films: number };

/** How long the drawings show, when there are `n` of them. */
const drawingsLong = (n: number) => Math.min(SHOWS.step * n, SHOWS.steps);

/**
 * What a story plays, and when each moment of it starts. Without `work`, which comes a moment later from beside the page, only how the machine works is
 * there, in about the time all of it will take, so it plays at once.
 */
export function playedOf({ idea, plan, parts }: MakeStory, last: Resolved, work: ReplayWork | null): Played {
  const moments: Moment[] = [];
  const starts: number[] = [];
  let long = 0;
  const shows = (moment: Moment, seconds: number) => {
    moments.push(moment);
    starts.push(long);
    long += seconds;
  };
  if (idea) shows({ idea, machine: last, shows: "sketch", words: t("make.replay.concept", { name: idea.name }) }, SHOWS.concept);
  if (!work) return { starts, moments, long: long + drawingsLong(plan.length) + (parts.length > 0 ? filmLong({ long: SHOWS.parts }) : 0) + SHOWS.end, build: null, films: Infinity };
  const { drawn, build } = work;
  const films = long + drawingsLong(drawn.length);
  // The last drawing is the one that folds, so it is the machine's own.
  drawn.forEach(({ machine, line }, k) => shows({ machine: build && k === drawn.length - 1 ? last : machine, shows: "sheet", words: line ?? t(k === 0 ? "make.replay.plan" : "make.replay.sizes") }, drawingsLong(drawn.length) / drawn.length));
  if (!build) return { starts, moments, long: long + SHOWS.end, build: null, films: Infinity };
  const names = new Map(last.parts.map((part) => [part.id, part.name]));
  const blocks = { machine: last, words: t("make.replay.blocks") };
  shows({ ...blocks, shows: "folds" }, WORDS);
  shows({ ...blocks, shows: "parts" }, 0);
  build.steps.forEach(({ part, at }, k) => {
    long = films + FOLDS.parts + at;
    shows({ machine: last, shows: "parts", words: t("make.replay.part", { n: k + 1, all: build.steps.length, name: names.get(part)! }) }, 0);
  });
  return { starts, moments, long: films + filmLong(build) + SHOWS.end, build, films };
}

/** Has the replay worked out beside the page. Each drawing comes by itself, so the page never stops to take them all in. */
function useWork(story: MakeStory | null, last: Resolved | null, hidden: ReadonlySet<string>) {
  const [found, setFound] = useState<{ story: MakeStory; last: Resolved; work: ReplayWork } | null>(null);
  useEffect(() => {
    if (!story || !last) return;
    // eslint-disable-next-line i18next/no-literal-string -- a file, and the bundler finds it only when it is written out here
    const worker = new Worker(new URL("./replay-worker.ts", import.meta.url), { type: "module" });
    const drawn: ReplayWork["drawn"] = [];
    worker.addEventListener("message", ({ data }: MessageEvent<ReplayAnswer>) => {
      if ("drawn" in data) {
        keepSheet(data.drawn.machine, data.sheet);
        drawn.push(data.drawn);
        return;
      }
      keepSheet(last, data.sheet);
      setFound({ story, last, work: { drawn, build: data.build } });
      worker.terminate();
    });
    worker.postMessage({ story, last, hidden } satisfies ReplayJob);
    return () => worker.terminate();
  }, [story, last, hidden]);
  // Another set of hidden parts keeps the one before until its own is there.
  return found && found.story === story && found.last === last ? found.work : null;
}

/**
 * Plays again how the machine came to be, from the first lines of its plan to its real parts, with no AI. `on` starts it. `film` stands the 3D view
 * at a moment of it, for each picture, in seconds from when the drawing starts to fold. Another set of `hidden` parts changes only what comes in, and not the moment.
 */
export function useReplay(workspaceId: string, moduleId: string, last: Resolved | null, on: boolean, hidden: ReadonlySet<string>, film: (seconds: number) => void): { moment: Moment | null; cycle: ReturnType<typeof useCycle>; build: MakeBuild | null } {
  const [story, setStory] = useState<MakeStory | null>(null);
  useEffect(() => {
    if (!on) return;
    const stop = new AbortController();
    api.get(moduleApi(workspaceId, moduleId, "make/story"), MakeStory, stop.signal).then(setStory, (error: Error) => stop.signal.aborted || toast.error(error.message));
    return () => {
      stop.abort();
      setStory(null);
    };
  }, [on, workspaceId, moduleId]);
  const work = useWork(story, last, hidden);
  // Without a concept the first drawing is the first to show, and that one has to be worked out.
  const played = useMemo(() => (story && last && (work || story.idea) ? playedOf(story, last, work) : null), [story, last, work]);
  const cycle = useCycle({ of: played, long: played?.long ?? 0, shown: on, once: true, pose: (seconds) => played && film(seconds - played.films) });
  const start = useEffectEvent(() => {
    cycle.go(0);
    cycle.setPlaying(true);
  });
  // Once, when there is something to play.
  const plays = played !== null;
  useEffect(() => {
    if (plays) start();
  }, [plays]);
  const moment = played?.moments[played.starts.findLastIndex((start) => start <= cycle.at)] ?? null;
  return { moment, cycle: { ...cycle, words: moment?.words ?? "" }, build: played?.build ?? null };
}
