"use client";

import { Chat, ChatListed, type ChosenRef, type ChosenShot, type ChosenStep, type LineChange, MotionFile, ProposalListed, RewindLook, type RunEvent, RunNews, type SendWaiting, type SentLine, type WaitingNow } from "@kinemate/schema";
import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { editsLanded } from "@/hooks/use-lands-before-version";
import { useModuleChanges } from "@/hooks/use-module-changes";
import { api } from "@/lib/api";
import { followNews } from "@/lib/follow-news";
import { moduleApi } from "@/lib/hrefs";
import { runChanged } from "@/lib/module-signals";
import { windowId } from "@/lib/window-id";
import { leavesLine } from "./message-flight";

/** The module's run on this computer, as the page follows it, with the messages that wait for Kinora: null when there is none. */
export type Followed = { run: NonNullable<RunNews["run"]>; events: RunEvent[]; waiting: WaitingNow[] } | null;

/**
 * Asks the helper for something that reads or changes the motion and the tour, once your own changes here are saved.
 * Else it would work on those from before them, and your save would go over what it wrote.
 */
const afterEdits: typeof api.post = async (...asked) => {
  await editsLanded();
  return api.post(...asked);
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Follows the module's run on this computer (`followNews`). A reload starts again from the first
 * event, and never stops the run. Undefined until the first answer.
 */
export function useRun(workspaceId: string, moduleId: string) {
  const [followed, setFollowed] = useState<Followed>();
  const route = moduleApi(workspaceId, moduleId, "ai/runs/current");
  useEffect(() => {
    const stop = new AbortController();
    let firstNullPending = true;
    let known: { id: string; next: number; run: NonNullable<RunNews["run"]>; waiting: WaitingNow[] } | undefined;
    void followNews(
      (wait, signal) => {
        const asked = new URLSearchParams({ ...(wait && { wait: "1" }), ...(known && { run: known.id, after: String(known.next), ended: String(known.run.ended) }), ...(known?.run.writing && { writing: "1" }) });
        return api.get(`${route}?${asked}`, RunNews, signal);
      },
      ({ run, events, next, waiting }) => {
        if (!run) {
          if (known !== undefined || firstNullPending) {
            firstNullPending = false;
            setFollowed(null);
          }
        } else if (known?.id === run.id) {
          if (events.length > 0 || !same(known.run, run) || !same(known.waiting, waiting)) {
            leavesLine(known.waiting.flatMap(({ id }) => (waiting.some((message) => message.id === id) ? [] : [id])));
            setFollowed((before) => before && { run, events: events.length === 0 ? before.events : [...before.events, ...events], waiting });
          }
        } else {
          firstNullPending = false;
          setFollowed({ run, events, waiting });
        }
        // The signs on the tabs and in the sidebar follow at once.
        if (known !== undefined || run?.ended === false) runChanged();
        known = run ? { id: run.id, next, run, waiting } : undefined;
        return true;
      },
      stop.signal,
    );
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
     * page shows it, and `cycle` the one of several that is open. While Kinora works in `chat`, the message waits in its line, as
     * `id`. `recorded` plays the sample's recorded run, with no AI.
     */
    start: (turn: { id?: string; message: string; find: boolean; chat?: string; from?: number; steps?: ChosenStep[]; shots?: ChosenShot[]; refs?: ChosenRef[]; line?: SentLine; cycle?: string; recorded?: boolean }, choice: { model?: string; effort: string; ask: boolean }) =>
      afterEdits(moduleApi(workspaceId, moduleId, "ai/runs"), z.object({ id: z.string() }), { window: windowId(), ...turn, ...choice }),
    /** Changes the messages that wait, or keeps Kinora from reading them meanwhile. */
    change: (what: LineChange) => api.post(runRoute("/waiting"), z.unknown(), { window: windowId(), ...what }),
    /** Lets go of messages as the page closes. */
    letGoLast: (ids: string[]) => api.postLast(runRoute("/waiting"), JSON.stringify({ window: windowId(), do: "let-go", ids } satisfies LineChange & { window: string })).catch(() => undefined),
    /** Sends messages that wait now: `waits` is the question or the change that is skipped or rejected for it, else Kinora stops first. */
    sendNow: (ids: string[], waits?: string) => afterEdits(runRoute("/waiting"), z.unknown(), { window: windowId(), do: "send", ids, ...(waits !== undefined && { waits }) } satisfies SendWaiting & { window: string }),
    /** Stops the run at once. */
    stop: () => api.delete(runRoute(), { window: windowId() }),
    /** Plays a recorded run to its end at once. */
    skip: () => api.post(runRoute("/answer"), z.unknown(), { window: windowId(), id: "skip", skip: true }),
    /** Answers a question: your words, or null for Kinora's best guess. */
    answer: (id: string, answer: string | null) => api.post(runRoute("/answer"), z.unknown(), { window: windowId(), id, answer }),
    /** Allows or denies what Kinora asked to do. */
    permit: (id: string, allow: boolean) => api.post(runRoute("/answer"), z.unknown(), { window: windowId(), id, allow }),
    /** Accepts or rejects a change Kinora waits to make to the motion or the tour. */
    decide: (id: string, accept: boolean) => afterEdits(runRoute("/answer"), z.unknown(), { window: windowId(), id, accept }),
    /** Takes back Kinora's change `change` in the chat, or every one it made: gives the saved motion of `cycle`, or of the main one. Refused in words when a step or a shot changed since. */
    undo: (change?: string, cycle?: string) => afterEdits(moduleApi(workspaceId, moduleId, `ai/chats/${runId}/undo`), MotionFile, { window: windowId(), ...(change && { change }), ...(cycle && { cycle }) }),
    /** What a rewind to turn `turn` would do, once your own changes here are saved: they count too. */
    rewindLook: async (turn: number) => {
      await editsLanded();
      return api.get(`${moduleApi(workspaceId, moduleId, `ai/chats/${runId}/rewind`)}?turn=${turn}`, RewindLook);
    },
    /** Rewinds the machine to just before turn `turn`, and the chat too unless `keepsChat`, or takes rewind `undo` back. Your own changes here are saved first, so that undo has them. */
    rewind: (how: { turn: number; keepsChat: boolean } | { undo: string }) => afterEdits(moduleApi(workspaceId, moduleId, `ai/chats/${runId}/rewind`), z.unknown(), { window: windowId(), how }),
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
