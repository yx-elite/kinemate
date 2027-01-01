"use client";

import type { LineChange, WaitingNow } from "@kinemate/schema";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import type { ChatItem } from "./chat-items";
import { leavesBox } from "./message-flight";

/** A hold lasts two minutes at the helper, so a page that is gone lets go by itself. One that is there asks again well before that. */
const HOLD_AGAIN_MS = 30_000;

/** What the line asks of the run it is in (`useRun`). */
type Line = {
  change: (what: LineChange) => Promise<unknown>;
  letGoLast: (ids: string[]) => Promise<unknown>;
  sendNow: (ids: string[], waits?: string) => Promise<unknown>;
};

/** What you wrote while Kinora works, before it has its place in the line. `goes` is set when the page knows that it needs its own turn. */
export type Writing = Omit<WaitingNow, "id" | "goes"> & Partial<Pick<WaitingNow, "goes">>;

/** What you did in the page that the helper's news doesn't show yet. */
type Ahead = {
  added: WaitingNow[];
  removed: readonly string[];
  words: Readonly<Record<string, string | undefined>>;
  order?: readonly string[];
  /** You still drag them. */
  dragging?: boolean;
  /** How many of your changes the helper hasn't answered yet. */
  onWay: number;
};

const NOTHING: Ahead = { added: [], removed: [], words: {}, onWay: 0 };

/** The line as you left it: the helper's, with your own changes that are still on their way to it. */
export function lineWith(waiting: readonly WaitingNow[], { added, removed, words, order }: Omit<Ahead, "onWay">): WaitingNow[] {
  const place = ({ id }: WaitingNow) => (order?.includes(id) ? order.indexOf(id) : Infinity);
  const known = new Set(waiting.map(({ id }) => id));
  return [...waiting, ...added.filter(({ id }) => !known.has(id))]
    .filter(({ id }) => !removed.includes(id))
    .map((message) => ({ ...message, message: words[message.id] ?? message.message }))
    .sort((one, other) => (order ? place(one) - place(other) || 0 : 0));
}

const say = (failed: unknown) => failed instanceof Error && toast.error(failed.message);
/** Kinora has the message already, which is what you wanted of it. */
const alreadyRead = (failed: unknown) => failed instanceof ApiError && failed.code === "MESSAGE_READ";

/**
 * The messages that wait for Kinora, `waiting` by the helper's news, and what you can do with them. A change shows at once, and goes
 * back when the helper refuses it. They reach the helper one after the other, in the order you made them. `items` are the chat's rows:
 * a message that stands there doesn't wait any more.
 */
export function useWaiting(waiting: readonly WaitingNow[], items: readonly ChatItem[], line: Line) {
  const [ahead, setAhead] = useState<Ahead>(NOTHING);
  const sent = new Set(items.flatMap((item) => (item.kind === "you" && item.id ? [item.id] : [])));
  // What you changed shows until the helper's line is news with none of your changes on the way: then it has them all, or something newer,
  // such as another window's. The news of an older change of yours never undoes the next. What you still drag stays in your hand.
  const news = JSON.stringify(waiting.map(({ id, message }) => [id, message]));
  const [before, setBefore] = useState(news);
  if (before !== news) {
    setBefore(news);
    const here = new Set(waiting.map(({ id }) => id));
    setAhead((ahead) => ({
      ...ahead,
      added: ahead.added.filter(({ id }) => !sent.has(id) && !here.has(id)),
      ...(ahead.onWay === 0 && { removed: [], words: {}, ...(!ahead.dragging && { order: undefined }) }),
    }));
  }
  const rows = lineWith(waiting, { ...ahead, added: ahead.added.filter(({ id }) => !sent.has(id)) });

  const last = useRef<Promise<unknown>>(Promise.resolve());
  /** Asks the helper for something once everything you did before it has arrived. */
  const then = <T,>(ask: () => Promise<T>): Promise<T> => {
    const asked = last.current.then(ask);
    last.current = asked.catch(() => undefined);
    return asked;
  };
  /** Shows a change at once, and takes it back when the helper refuses it. */
  const change = (what: LineChange, show: (ahead: Ahead) => Ahead, back: (ahead: Ahead) => Ahead) => {
    setAhead((ahead) => show({ ...ahead, onWay: ahead.onWay + 1 }));
    return then(() => line.change(what))
      .catch((failed: unknown) => {
        setAhead(back);
        say(failed);
      })
      .finally(() => setAhead((ahead) => ({ ...ahead, onWay: ahead.onWay - 1 })));
  };

  return {
    rows,
    /** Puts your words in the line: `post` takes them to the helper under their id. Fails as `post` does, and they are out of the line again. */
    add(message: Writing, post: (id: string) => Promise<unknown>, now: boolean, waits?: string): Promise<void> {
      const id = crypto.randomUUID();
      leavesBox(id);
      setAhead((ahead) => ({ ...ahead, added: [...ahead.added, { ...message, id, goes: message.goes ?? rows.at(-1)?.goes ?? "next-answer" }] }));
      return then(async () => {
        await post(id).catch((failed: unknown) => {
          setAhead((ahead) => ({ ...ahead, added: ahead.added.filter((added) => added.id !== id) }));
          throw failed;
        });
        if (now) await line.sendNow([id], waits).catch((failed: unknown) => alreadyRead(failed) || say(failed));
      });
    },
    edit: (id: string, message: string) =>
      change({ do: "edit", id, message }, (ahead) => ({ ...ahead, words: { ...ahead.words, [id]: message } }), (ahead) => ({ ...ahead, words: { ...ahead.words, [id]: undefined } })),
    remove: (id: string) => change({ do: "remove", id }, (ahead) => ({ ...ahead, removed: [...ahead.removed, id] }), (ahead) => ({ ...ahead, removed: ahead.removed.filter((gone) => gone !== id) })),
    /** Shows the order while you drag. `order` saves it. */
    show: (order: readonly string[]) => setAhead((ahead) => ({ ...ahead, order, dragging: true })),
    order: (order: string[]) => change({ do: "order", ids: order }, (ahead) => ({ ...ahead, order, dragging: false }), (ahead) => ({ ...ahead, order: undefined })),
    /** Sends messages now. Fails as the helper does. */
    send: (ids: string[], waits?: string) => then(() => line.sendNow(ids, waits)),
    hold: (ids: string[]) => then(() => line.change({ do: "hold", ids })),
    letGo: (ids: string[]) => void then(() => line.change({ do: "let-go", ids })).catch(() => undefined),
    letGoLast: line.letGoLast,
  };
}

export type Waiting = ReturnType<typeof useWaiting>;

/**
 * Keeps Kinora from reading messages while you edit or drag them, for as long as `ids` is set: never longer than this page is
 * there.
 */
export function useHold(line: Waiting, ids: readonly string[] | undefined) {
  const key = ids?.join();
  const on = useEffectEvent((held: string[]) => void line.hold(held).catch(say));
  const off = useEffectEvent((held: string[]) => line.letGo(held));
  const close = useEffectEvent((held: string[]) => void line.letGoLast(held));
  useEffect(() => {
    if (!key) return;
    const held = key.split(",");
    on(held);
    const again = setInterval(() => on(held), HOLD_AGAIN_MS);
    const leave = () => close(held);
    window.addEventListener("pagehide", leave);
    return () => {
      clearInterval(again);
      window.removeEventListener("pagehide", leave);
      off(held);
    };
  }, [key]);
}
