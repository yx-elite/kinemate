"use client";

import { nameEnding, nameProblem, PREVIEW_MARK, SHARE_ENDING, type ShareChoices, SharedFile, SharePreview, type ShareRequest, ShareSize, USUAL_SHARE, VIDEO_ENDING } from "@kinemate/schema";
import { t, told } from "@kinemate/words";
import { useEffect, useState } from "react";
import { notSaved, useSavedChoices } from "@/components/saved-choices";
import { editsLanded } from "@/hooks/use-lands-before-version";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { useLeaveOut, useLeftOut } from "./use-leave-out";
import { useSaveFile } from "./use-save-file";

/** The kept choices that stand under Advanced: its row says how many of them are not the usual. */
const ADVANCED = ["plays", "detail", "background", "colours"] as const satisfies (keyof ShareChoices)[];
/** The size is asked for once you stop choosing for this long: the helper makes the whole file to count it. */
const SETTLED_MS = 250;

/** What the helper answered last, to which question, and for which version. */
type Found = { key: string; version: string | null } & ({ preview: SharePreview } | { why: string });

/**
 * Everything behind the Share window. What you choose is kept for next time, but not the version, the cycle, the
 * first view and the file's name: those belong to one machine. `shown` is the saved version on the
 * stage, `live` the one the module is just like now, `hid` the parts you hid for yourself there, and `on` the cycle that is open there, which a video shows at first. `measured` says to count how big the HTML file gets.
 */
export function useShare({ workspaceId, moduleId, name, shown, live, hid, on, measured }: { workspaceId: string; moduleId: string; name: string; shown: string | null; live: string | null; hid: readonly string[]; on?: string; measured: boolean }) {
  const saved = useSavedChoices();
  const kept = saved.choices.share;
  const [version, setVersion] = useState(shown);
  const [opens, setOpens] = useState<string | null>(null);
  const [picked, setCycle] = useState<string>();
  const cycle = picked ?? (measured || version !== shown ? undefined : on);
  const [typed, setTyped] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [found, setFound] = useState<Found>();
  const [size, setSize] = useState<{ key: string; bytes: number }>();
  const route = moduleApi(workspaceId, moduleId, "share");

  const leaveOut = useLeaveOut(workspaceId, moduleId, hid);
  const asked: ShareRequest = { version, opens, leaveOut: leaveOut.asks, choices: kept, ...(cycle !== undefined && { cycle }) };
  const key = JSON.stringify([asked, tries]);
  useEffect(() => {
    const [asked] = JSON.parse(key) as [ShareRequest, number];
    const done = new AbortController();
    const say = (answer: { preview: SharePreview } | { why: string }) => !done.signal.aborted && setFound({ key, version: asked.version, ...answer });
    // What you just changed on the page belongs in the preview too.
    editsLanded()
      .then(() => api.post(`${route}/preview`, SharePreview, asked, done.signal))
      .then(
        (preview) => say({ preview }),
        (failure: Error) => say({ why: failure.message }),
      );
    return () => done.abort();
  }, [route, key]);
  useEffect(() => {
    if (!measured) return;
    const [asked] = JSON.parse(key) as [ShareRequest, number];
    const done = new AbortController();
    const measure = setTimeout(() => {
      editsLanded()
        .then(() => api.post(`${route}/size`, ShareSize, asked, done.signal))
        .then(
          ({ bytes }) => setSize({ key, bytes }),
          () => undefined,
        );
    }, SETTLED_MS);
    return () => {
      clearTimeout(measure);
      done.abort();
    };
  }, [route, key, measured]);

  const keptBy = version ?? live;
  const fileName = typed ?? (keptBy === null ? name : nameEnding(name, keptBy));
  const { saving, save, stopSaving } = useSaveFile(JSON.stringify([key, fileName]), (signal) => api.post(route, SharedFile, { ...asked, name: fileName }, signal));
  /** The answer for the version on the preview. The last one stays while the next is on its way, so nothing blinks. */
  const answer = found?.version === version ? found : undefined;
  const preview = answer && "preview" in answer ? answer.preview : undefined;
  const leftOut = useLeftOut(workspaceId, moduleId, preview, hid);
  const wrong = nameProblem(fileName);
  /** The cycle you chose was deleted since, such as in another window: no other one goes out in its place until you choose again. */
  const cycleGone = cycle !== undefined && preview !== undefined && !preview.cycles.some(({ id }) => id === cycle) ? t("errors.sharedCycleGone") : undefined;

  return {
    asked,
    route,
    preview,
    /** Whether the helper answered what you chose last. */
    answered: found?.key === key,
    /** Whether the machine has a cycle to play. Until the helper answered, it counts as one. */
    moves: preview?.moves ?? true,
    views: preview?.views,
    /** The machine's cycles, the main one first. None until the helper answered. */
    cycles: preview?.cycles ?? [],
    /** Why the chosen cycle can't go out, in a file or a video. */
    cycleGone,
    /** Which parts stay out of the HTML file, and what each choice leaves out. */
    leaveOut,
    leftOut,
    /** Why no HTML file can be made, such as when nothing would be in it. */
    cannot: cycleGone ?? (preview?.empty ? t("errors.nothingToShare") : undefined),
    /** Why this machine can't be shared now, such as a 3D model that isn't made yet. */
    why: answer && "why" in answer ? answer.why : undefined,
    tries,
    fileName,
    /** What is wrong with the typed name, if anything. */
    nameWrong: wrong ? told(wrong) : undefined,
    size: size && { bytes: size.bytes, measuring: size.key !== key },
    changed: ADVANCED.filter((field) => kept[field] !== USUAL_SHARE[field]).length,
    choose: (change: Partial<ShareChoices>) => saved.choose({ share: { ...kept, ...change } }),
    chooseVersion(next: string | null) {
      setVersion(next);
      // Another version has its own views and cycles.
      setOpens(null);
      setCycle(undefined);
    },
    /** Which cycle goes out: undefined for all of them, or the main one in a video. */
    chooseCycle: setCycle,
    chooseOpens: setOpens,
    rename(next: string) {
      const ending = [SHARE_ENDING, VIDEO_ENDING].find((one) => next.endsWith(one)) ?? "";
      setTyped(next.slice(0, next.length - ending.length));
    },
    /** Puts what stands under Advanced back to the usual. */
    reset: () => saved.choose({ share: { ...kept, ...Object.fromEntries(ADVANCED.map((field) => [field, USUAL_SHARE[field]])) } }),
    saving,
    save,
    stopSaving,
    /** Why the last choice wasn't kept: it is back to what it was. */
    notKept: notSaved(saved.errors.share ?? saved.errors.video),
    tryAgain: () => setTries(tries + 1),
  };
}
export type Share = ReturnType<typeof useShare>;

/** The page a preview opens, as it is with these choices. The parts you hid can be too many for an address: it hears of them once it is open, as of every other change. */
export const previewSrc = ({ route, asked }: Pick<Share, "route" | "asked">) => `/api/${route}/page?ask=${encodeURIComponent(JSON.stringify({ ...asked, leaveOut: "tour" } satisfies ShareRequest))}${PREVIEW_MARK}`;
