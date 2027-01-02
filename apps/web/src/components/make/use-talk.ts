"use client";

import type { Head } from "@kinemate/make";
import { ChangeNews, MakeNews, type MakeOptions, type MakeTalk } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { ApiError, api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { windowId } from "@/lib/window-id";

export type Picture = { type: "image/png" | "image/jpeg" | "image/webp"; data: string };
/** How long the page waits before it asks again after the helper didn't answer, in ms. */
const AGAIN_MS = 2000;
/** One notice for all answers the page can't show, such as of a newer Kinemate's design: it stays until one comes that it can. */
const UNREAD = "talk-unread";
/** One notice while the design can't be saved. */
const UNSAVED = "talk-unsaved";

/** Where Kinora works with the engineer, and what the helper answers there. */
const NEWS = { make: MakeNews, change: ChangeNews };
type Kind = keyof typeof NEWS;
type StateOf<K extends Kind> = z.infer<(typeof NEWS)[K]>["state"];

/** Kinora's talk with you on this page, live, and what you can do in it. */
export function useTalk<K extends Kind>(kind: K, workspaceId: string, moduleId: string) {
  const [state, setState] = useState<StateOf<K>>();
  const news = moduleApi(workspaceId, moduleId, kind);
  useEffect(() => {
    const stop = new AbortController();
    const listen = async () => {
      let seen = 0;
      while (!stop.signal.aborted) {
        try {
          const next = await api.get(`${news}?seen=${seen}`, NEWS[kind] as z.ZodType<{ version: number; unsaved: string | null; state: StateOf<K> }>, stop.signal);
          if (next.version !== seen) setState(next.state);
          seen = next.version;
          toast.dismiss(UNREAD);
          if (next.unsaved) toast.error(next.unsaved, { id: UNSAVED, duration: Infinity });
          else toast.dismiss(UNSAVED);
        } catch (error) {
          // Asking again brings the same answer: say so, or the page just seems dead.
          if (error instanceof ApiError && error.code !== "NETWORK") toast.error(error.message, { id: UNREAD, duration: Infinity });
          if (!stop.signal.aborted) await new Promise((resolve) => setTimeout(resolve, AGAIN_MS));
        }
      }
    };
    void listen();
    return () => {
      stop.abort();
      toast.dismiss(UNREAD);
      toast.dismiss(UNSAVED);
    };
  }, [news, kind]);

  const send = (rest: "say" | "do", body: object) =>
    api.post(`${news}/${rest}`, z.null(), { window: windowId(), ...body }).catch((error: Error) => {
      toast.error(error.message);
      throw error;
    });
  /** The page goes on at once. When the helper refuses, it stands where it was. */
  const ahead = async (next: object, work: object) => {
    setState((was) => was && { ...was, ...next, running: true });
    await send("do", { work }).catch(() => setState(state));
  };
  const doing = (work: object) => send("do", { work }).catch(() => undefined);
  return {
    state,
    say: (message: string, pictures: Picture[], options: MakeOptions) => send("say", { message, pictures, options }),
    approve: () => ahead({ stage: "building" }, { do: "approve" }),
    stop: () => doing({ do: "stop" }),
    setOptions: (options: MakeOptions) => {
      // Shown at once, so a second switch right after the first one keeps both.
      setState((was) => was && { ...was, options });
      return doing({ do: "options", options });
    },
    setSizes: (sizes: Record<string, number>) => doing({ do: "sizes", sizes }),
    /** Has the programs of the helper loaded, so the next shape comes sooner. */
    getReady: () => void doing({ do: "ready" }),
    /** Makes the drawings and files that are older than the machine. */
    catchUp: () => doing({ do: "files" }),
    setStock: (part: string, chosen: Record<string, string | number>) => doing({ do: "stock", part, with: chosen }),
    setHead: (screws: string, head: Head) => doing({ do: "head", screws, head }),
    /** Takes an idea, with the sizes it has on the page: its layout begins. */
    choose: (idea: string, sizes: Record<string, number>) => ahead({ step: "layout", stage: "planning", chosen: idea, plan: null, now: t("make.now.thinking") }, { do: "choose", idea, sizes }),
    setIdea: (idea: string, sizes: Record<string, number>) => doing({ do: "idea", idea, sizes }),
    setNeed: (need: string, value: number | string) => doing({ do: "need", need, value }),
    back: (to: "concept" | "layout") => send("do", { work: { do: "back", to } }),
    answer: (id: string, answer: string | null) => send("do", { work: { do: "answer", id, answer } }),
  };
}

/** What a page needs of a talk to show it, whatever it is about. */
export type Talk = Omit<ReturnType<typeof useTalk>, "state"> & { state: (MakeTalk & { stage: StateOf<Kind>["stage"] }) | undefined };
