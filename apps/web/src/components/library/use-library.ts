"use client";

import { OpenedSample, Samples, type SampleState } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSavedChoices } from "@/components/saved-choices";
import { useOnline } from "@/hooks/use-online";
import { api } from "@/lib/api";
import { modelHref, motionHref } from "@/lib/hrefs";

const ASK_EVERY_MS = 400;
/** How long after Download a press on Cancel is still its double-click, and the other way round: they stand in the same place. */
const DOUBLE_CLICK_MS = 600;

/** What one machine of the Library can do now: how far it is, and what its button does. */
export type Stand = "download" | "downloading" | "here" | "update" | "opening" | "away";

/**
 * The machines of the Library and what you do with them. A download goes on while you are on another page: the helper does
 * it, and the list says how far it is whenever a page asks.
 */
export function useLibrary() {
  const router = useRouter();
  const { take } = useSavedChoices();
  const online = useOnline();
  const [list, setList] = useState<Samples>();
  const [opening, setOpening] = useState<string>();
  /** The machine you wait for: the page goes there once its workspace is made. Each click on Open is another one. */
  const waiting = useRef<{ id: string }>(undefined);
  useEffect(() => () => void (waiting.current = undefined), []);
  /** The download you started or cancelled last, and when. */
  const pressed = useRef<{ id: string; does: "download" | "cancel"; at: number }>(undefined);
  /** Whether this press is the second one of a double-click on the button that stood here before. */
  const isSecond = (id: string, does: "download" | "cancel") => {
    const [last, at] = [pressed.current, performance.now()];
    if (last?.id === id && last.does !== does && at - last.at < DOUBLE_CLICK_MS) return true;
    pressed.current = { id, does, at };
    return false;
  };
  /** Why the last thing you did with a machine failed, by its id. */
  const [failed, setFailed] = useState<Record<string, string | undefined>>({});
  // When one answer doesn't come, the list from before stays, so a download still shows and goes on being asked for.
  const read = useCallback(() => api.get("samples", Samples).then(setList, () => setList((before) => before ?? { samples: [], offline: true })), []);
  useEffect(() => void read(), [read]);
  const going = list?.samples.some((one) => one.done !== null) ?? false;
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);
  useEffect(() => {
    if (!going) return;
    timer.current = setInterval(read, ASK_EVERY_MS);
    return () => clearInterval(timer.current);
  }, [going, read]);

  const act = (id: string, work: () => Promise<unknown>) => {
    setFailed((now) => ({ ...now, [id]: undefined }));
    return work().catch((error: unknown) => setFailed((now) => ({ ...now, [id]: error instanceof Error ? error.message : t("errors.download.failed") })));
  };
  const stand = (one: SampleState): Stand => (opening === one.id ? "opening" : one.done !== null ? "downloading" : one.here ? "here" : !online ? (one.update ? "here" : "away") : one.update ? "update" : "download");
  return {
    list,
    read,
    stand,
    problem: (one: SampleState) => failed[one.id] ?? (one.done === null && !one.here ? one.problem : undefined),
    download: async ({ id }: SampleState) => {
      if (isSecond(id, "download")) return;
      await act(id, () => api.post(`samples/${id}`, Samples, {}).then(setList));
    },
    cancel: async ({ id }: SampleState) => {
      if (isSecond(id, "cancel")) return;
      await act(id, () => api.delete(`samples/${id}`, {}).then(read));
    },
    remove: ({ id }: SampleState) => api.deleteFor(`samples/${id}/files`, Samples).then(setList),
    /** You no longer wait for this machine, so no page opens once it is ready. Its workspace is made all the same, and shows on Home. */
    stay: (id: string) => {
      if (waiting.current?.id === id) waiting.current = undefined;
    },
    open: ({ id }: SampleState) => {
      setOpening(id);
      const mine = (waiting.current = { id });
      return act(id, async () => {
        const { workspaceId, moduleId, motion, guide } = await api.post(`samples/${id}/open`, OpenedSample, {});
        if (guide) take({ guide });
        if (waiting.current === mine) router.push((!guide && motion ? motionHref : modelHref)(workspaceId, moduleId));
      }).then(() => setOpening((now) => (now === id ? undefined : now)));
    },
  };
}

export type LibraryNow = ReturnType<typeof useLibrary>;
