"use client";

import { nameEnding, nameProblem, SHARE_ENDING, type ShareChoices, SharedFile, SharePreview, type ShareRequest, ShareSize, USUAL_SHARE } from "@kinemate/schema";
import { useEffect, useState } from "react";
import { useSavedChoices } from "@/components/saved-choices";
import { editsLanded } from "@/hooks/use-lands-before-version";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { useSaveFile } from "./use-save-file";

/** The kept choices that stand under Advanced: its row says how many of them are not the usual. */
const ADVANCED = ["plays", "detail", "background", "colours"] as const satisfies (keyof ShareChoices)[];
/** The size is asked for once you stop choosing for this long: the helper makes the whole file to count it. */
const SETTLED_MS = 250;

/** What the helper answered last, and for which version. */
type Found = { version: string | null } & ({ preview: SharePreview } | { why: string });

/** A question to the helper about a file with these choices. */
const asking = (route: string, asked: ShareRequest) => `${route}?ask=${encodeURIComponent(JSON.stringify(asked))}`;

/**
 * Everything behind the Share window. What you choose is kept for next time, but not the version, the
 * first view and the file's name: those belong to one machine. `shown` is the saved version on the
 * stage, and `live` the one the module is just like now.
 */
export function useShare({ workspaceId, moduleId, name, shown, live }: { workspaceId: string; moduleId: string; name: string; shown: string | null; live: string | null }) {
  const saved = useSavedChoices();
  const kept = saved.choices.share;
  const [version, setVersion] = useState(shown);
  const [opens, setOpens] = useState<string | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [found, setFound] = useState<Found>();
  const [size, setSize] = useState<{ key: string; bytes: number }>();
  const route = moduleApi(workspaceId, moduleId, "share");

  const asked: ShareRequest = { version, opens, choices: kept };
  const key = JSON.stringify([asked, tries]);
  useEffect(() => {
    const [asked] = JSON.parse(key) as [ShareRequest, number];
    const done = new AbortController();
    const say = (answer: { preview: SharePreview } | { why: string }) => !done.signal.aborted && setFound({ version: asked.version, ...answer });
    // What you just changed on the page belongs in the preview too.
    editsLanded()
      .then(() => api.get(asking(route, asked), SharePreview, done.signal))
      .then(
        (preview) => say({ preview }),
        (failure: Error) => say({ why: failure.message }),
      );
    const measure = setTimeout(() => {
      editsLanded()
        .then(() => api.get(asking(`${route}/size`, asked), ShareSize, done.signal))
        .then(
          ({ bytes }) => setSize({ key, bytes }),
          () => undefined,
        );
    }, SETTLED_MS);
    return () => {
      clearTimeout(measure);
      done.abort();
    };
  }, [route, key]);

  const keptBy = version ?? live;
  const fileName = typed ?? (keptBy === null ? name : nameEnding(name, keptBy));
  const { saving, save, stopSaving } = useSaveFile(JSON.stringify([key, fileName]), (signal) => api.post(route, SharedFile, { ...asked, name: fileName }, signal));
  /** The answer for the version on the preview. The last one stays while the next is on its way, so nothing blinks. */
  const answer = found?.version === version ? found : undefined;
  const preview = answer && "preview" in answer ? answer.preview : undefined;

  return {
    asked,
    route,
    preview,
    /** Whether the machine has a cycle to play. Until the helper answered, it counts as one. */
    moves: preview?.moves ?? true,
    views: preview?.views,
    /** Why this machine can't be shared now, such as a 3D model that isn't made yet. */
    why: answer && "why" in answer ? answer.why : undefined,
    tries,
    fileName,
    /** What is wrong with the typed name, or null. */
    nameWrong: nameProblem(fileName),
    size: size && { bytes: size.bytes, measuring: size.key !== key },
    changed: ADVANCED.filter((field) => kept[field] !== USUAL_SHARE[field]).length,
    choose: (change: Partial<ShareChoices>) => saved.choose({ share: { ...kept, ...change } }),
    chooseVersion(next: string | null) {
      setVersion(next);
      // Another version has its own views.
      setOpens(null);
    },
    chooseOpens: setOpens,
    rename: (next: string) => setTyped(next.endsWith(SHARE_ENDING) ? next.slice(0, -SHARE_ENDING.length) : next),
    /** Puts what stands under Advanced back to the usual. */
    reset: () => saved.choose({ share: { ...kept, ...Object.fromEntries(ADVANCED.map((field) => [field, USUAL_SHARE[field]])) } }),
    saving,
    save,
    stopSaving,
    /** Why the last choice wasn't kept: it is back to what it was. */
    notKept: saved.error,
    tryAgain: () => setTries(tries + 1),
  };
}
export type Share = ReturnType<typeof useShare>;

/** The page a preview opens, as it is with these choices. */
export const previewSrc = ({ route, asked }: Pick<Share, "route" | "asked">) => `/api/${asking(`${route}/page`, asked)}`;
