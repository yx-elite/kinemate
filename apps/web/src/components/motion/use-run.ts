"use client";

import { Chat, ChatListed, type ChosenRef, type ChosenShot, type ChosenStep, MotionFile, ProposalListed, type RunEvent, RunNews, type SentLine } from "@kinemate/schema";
import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { editsLanded } from "@/hooks/use-lands-before-version";
import { useModuleChanges } from "@/hooks/use-module-changes";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { windowId } from "@/lib/window-id";

/** The module's run on this computer, as the page follows it: null when there is none. */
export type Followed = { run: NonNullable<RunNews["run"]>; events: RunEvent[] } | null;

/**
 * Asks the helper for something that reads or changes the motion and the tour, once your own changes here are saved.
 * Else it would work on those from before them, and your save would go over what it wrote.
 */
const afterEdits: typeof api.post = async (...asked) => {
  await editsLanded();
  return api.post(...asked);
};

/** How long the page waits before it asks again after the helper didn't answer. */
const RETRY_MS = 2000;

/**
 * Follows the module's run on this computer: the helper holds each question up to 25 s until
 * something happens, so news shows at once without asking again and again. A reload starts again
 * from the first event, and never stops the run. Undefined until the first answer.
 */
export function useRun(workspaceId: string, moduleId: string) {
  const [followed, setFollowed] = useState<Followed>();
  const route = moduleApi(workspaceId, moduleId, "ai/runs/current");
  useEffect(() => {
    const stop = new AbortController();
    let known: { id: string; next: number } | undefined;
    // The first question answers at once, so the card shows straight away. The ones after it wait for news.
    let first = true;
    void (async () => {
      while (!stop.signal.aborted) {
        const asked = new URLSearchParams({ ...(!first && { wait: "1" }), ...(known && { run: known.id, after: String(known.next) }) });
        const news = await api.get(`${route}?${asked}`, RunNews, stop.signal).catch(() => undefined);
        if (stop.signal.aborted) return;
        if (!news) {
          await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
          continue;
        }
        first = false;
        const { run, events, next } = news;
        if (!run) setFollowed(null);
        else if (known?.id === run.id) setFollowed((before) => before && { run, events: [...before.events, ...events] });
        else setFollowed({ run, events });
        known = run ? { id: run.id, next } : undefined;
      }
    })();
    return () => stop.abort();
  }, [route]);

  const runId = followed?.run.id;
  const runRoute = (more = "") => moduleApi(workspaceId, moduleId, `ai/runs/${runId}${more}`);
  return {
    followed,
    /**
     * Sends your message: a new chat, or the next turn of `chat`. With `find`, it asks to find what
     * moves, and the message is a hint. `steps` and `shots` are those you chose on the timeline and
     * `refs` the parts and groups you pointed at: the message is about them. `line` is the tour as the
     * page shows it.
     */
    start: (turn: { message: string; find: boolean; chat?: string; from?: number; steps?: ChosenStep[]; shots?: ChosenShot[]; refs?: ChosenRef[]; line?: SentLine }, choice: { model?: string; effort: string; ask: boolean }) =>
      afterEdits(moduleApi(workspaceId, moduleId, "ai/runs"), z.object({ id: z.string() }), { window: windowId(), ...turn, ...choice }),
    /** Stops the run at once. */
    stop: () => api.delete(runRoute(), { window: windowId() }),
    /** Answers a question: your words, or null for Kinora's best guess. */
    answer: (id: string, answer: string | null) => api.post(runRoute("/answer"), z.unknown(), { window: windowId(), id, answer }),
    /** Allows or denies what Kinora asked to do. */
    permit: (id: string, allow: boolean) => api.post(runRoute("/answer"), z.unknown(), { window: windowId(), id, allow }),
    /** Accepts or rejects a change Kinora waits to make to the motion or the tour. */
    decide: (id: string, accept: boolean) => afterEdits(runRoute("/answer"), z.unknown(), { window: windowId(), id, accept }),
    /** Takes back Kinora's change `change` in the chat, or every one it made: gives the saved motion. Refused in words when a step or a shot changed since. */
    undo: (change?: string) => afterEdits(moduleApi(workspaceId, moduleId, `ai/chats/${runId}/undo`), MotionFile, { window: windowId(), ...(change && { change }) }),
  };
}

/**
 * A list the helper keeps for the module, read once and again whenever `again` changes, such as
 * when a run ends, and when the builder changed the module while you watch, as a proposal they
 * accepted or a new one. Undefined until read, and kept as it was when a read fails.
 */
function useList<T>(route: string, schema: z.ZodType<T[]>, again: unknown): T[] | undefined {
  const [list, setList] = useState<T[]>();
  const changes = useModuleChanges();
  useEffect(() => {
    let live = true;
    api
      .get(route, schema)
      .then((read) => live && setList(read))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [route, schema, again, changes]);
  return list;
}

const Proposals = z.array(ProposalListed);
const Chats = z.array(ChatListed);

/** What AI runs handed in for the module, newest first. Everyone sees them. */
export const useProposals = (workspaceId: string, moduleId: string, again: unknown) => useList(moduleApi(workspaceId, moduleId, "proposals"), Proposals, again);

/** The module's past chats on this computer, newest first. */
export const useChats = (workspaceId: string, moduleId: string, again: unknown) => useList(moduleApi(workspaceId, moduleId, "ai/chats"), Chats, again);

/** One past chat, read when `run` is set. */
export function usePastChat(workspaceId: string, moduleId: string, run: string | null) {
  const [chat, setChat] = useState<{ run: string; chat: Chat | null }>();
  const read = useRef(0);
  const open = useCallback(
    (id: string) => {
      const asked = ++read.current;
      api
        .get(moduleApi(workspaceId, moduleId, `ai/chats/${id}`), Chat)
        .then((found) => asked === read.current && setChat({ run: id, chat: found }))
        .catch(() => asked === read.current && setChat({ run: id, chat: null }));
    },
    [workspaceId, moduleId],
  );
  useEffect(() => {
    if (run && chat?.run !== run) open(run);
  }, [run, chat?.run, open]);
  return run && chat?.run === run ? chat.chat : undefined;
}
