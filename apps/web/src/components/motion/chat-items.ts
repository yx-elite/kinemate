import type { PlanLimit, RunCost, RunEvent } from "@kinemate/schema";

type Event<T extends RunEvent["type"]> = Extract<RunEvent, { type: T }>;

/**
 * One row of the chat, made from its events. `you` is what you sent: your words, and whether you
 * asked to find what moves. A tool use is one row from its start to its
 * end. A question waits while `answer` is undefined, and null means "use your best guess". A
 * permission waits while `allow` is undefined.
 */
export type ChatItem =
  /** What you sent: `turn` counts from 0, the chat's first message. */
  | { kind: "you"; key: string; at?: number; turn: number; message: string; find: boolean }
  | { kind: "text"; key: string; at?: number; text: string }
  | { kind: "tool"; key: string; at?: number; id: string; words: string; paths: string[]; box?: Event<"tool">["box"]; state: "running" | "done" | "failed"; seconds?: number; why?: string }
  | { kind: "question"; key: string; at?: number; id: string; question: string; options: string[]; answer?: string | null }
  | { kind: "permission"; key: string; at?: number; id: string; words: string; allow?: boolean }
  | { kind: "proposal"; key: string; at?: number; proposal: string };

/**
 * A chat as the page shows it: its rows, how many turns it has, and of its newest turn when it
 * started (seconds after the chat did), what it cost so far, and how it ended, if it has. Also the
 * plan's limit.
 */
export type ChatState = { items: ChatItem[]; turns: number; turnAt?: number; cost?: RunCost; limit?: PlanLimit; end?: Event<"end"> };

/**
 * Reads a chat's events, in order, into its rows. Events for a row that isn't there are left out.
 * A chat from before turns has no `turn` event: `first` is what its one turn asked.
 */
export function chatOf(events: readonly RunEvent[], first?: { message: string; find: boolean }): ChatState {
  const items: ChatItem[] = [];
  const byId = new Map<string, ChatItem>();
  const state: ChatState = { items, turns: 0 };
  const add = (item: ChatItem) => {
    items.push(item);
    if ("id" in item) byId.set(`${item.kind}:${item.id}`, item);
  };
  if (first && events[0]?.type !== "turn") {
    add({ kind: "you", key: "first", turn: 0, message: first.message, find: first.find });
    state.turns = 1;
  }
  events.forEach((event, number) => {
    const key = String(number);
    switch (event.type) {
      case "turn":
        add({ kind: "you", key, at: event.at, turn: state.turns, message: event.message, find: event.find });
        state.turns += 1;
        state.turnAt = event.at;
        state.cost = undefined;
        state.end = undefined;
        break;
      case "text":
        if (event.text.trim()) add({ kind: "text", key, at: event.at, text: event.text.trim() });
        break;
      case "tool":
        add({ kind: "tool", key, at: event.at, id: event.id, words: event.words, paths: event.paths, box: event.box, state: "running" });
        break;
      case "tool-end": {
        const tool = byId.get(`tool:${event.id}`);
        if (tool?.kind !== "tool") break;
        tool.state = event.failed ? "failed" : "done";
        if (event.why) tool.why = event.why;
        if (tool.at !== undefined && event.at !== undefined) tool.seconds = Math.max(0, Math.round((event.at - tool.at) * 10) / 10);
        break;
      }
      case "question":
        add({ kind: "question", key, at: event.at, id: event.id, question: event.question, options: event.options });
        break;
      case "answer": {
        const question = byId.get(`question:${event.id}`);
        if (question?.kind === "question") question.answer = event.answer;
        break;
      }
      case "permission":
        add({ kind: "permission", key, at: event.at, id: event.id, words: event.words });
        break;
      case "permitted": {
        const permission = byId.get(`permission:${event.id}`);
        if (permission?.kind === "permission") permission.allow = event.allow;
        break;
      }
      case "proposal":
        add({ kind: "proposal", key, at: event.at, proposal: event.proposal });
        break;
      case "cost":
        state.cost = { tokens: event.tokens, usd: event.usd, usdExact: event.usdExact };
        break;
      case "limit":
        state.limit = { window: event.window, used: event.used, resetsAt: event.resetsAt, status: event.status };
        break;
      case "end":
        state.end = event;
        state.cost = { tokens: event.tokens, usd: event.usd, usdExact: event.usdExact };
        // Once a run ends, nothing in it runs any more.
        for (const item of items) {
          if (item.kind === "tool" && item.state === "running") item.state = "failed";
        }
        break;
    }
  });
  return state;
}

/** What you sent, in words: your message, or that you asked to find what moves, with your hint. Also a chat's title, from its first message. */
export function askedText(message: string, find: boolean): string {
  const said = message.trim();
  if (!find) return said;
  return said ? `Find what moves: ${said}` : "Find what moves";
}

/** Splits what you typed into a message: `/find` at the start asks to find what moves, and the rest is a hint. */
export function messageOf(typed: string): { message: string; find: boolean } {
  const command = /^\/find(?:\s+|$)/i.exec(typed.trimStart());
  return command ? { message: typed.trimStart().slice(command[0].length).trim(), find: true } : { message: typed.trim(), find: false };
}

/** A question or a permission: what Kinora waits on you for. */
export type Waiting = Extract<ChatItem, { kind: "question" | "permission" }>;

/** Every question and permission the newest turn waits on now, oldest first: none once it ended. */
export function allWaiting({ items, end }: ChatState): Waiting[] {
  if (end) return [];
  const turn = items.findLastIndex((item) => item.kind === "you");
  return items.slice(turn + 1).filter((item): item is Waiting => (item.kind === "question" && item.answer === undefined) || (item.kind === "permission" && item.allow === undefined));
}

/** The newest question or permission the newest turn waits on now, if any. */
export const waitingOn = (chat: ChatState): Waiting | undefined => allWaiting(chat).at(-1);

/** The newest tool use that looks at parts or at a space, for the camera to follow. */
export function newestLook(items: readonly ChatItem[]): Extract<ChatItem, { kind: "tool" }> | undefined {
  return items.findLast((item): item is Extract<ChatItem, { kind: "tool" }> => item.kind === "tool" && (item.paths.length > 0 || item.box !== undefined));
}
