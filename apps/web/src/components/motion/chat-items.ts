import type { PlanLimit, RunCost, RunEvent } from "@kinemate/schema";

type Event<T extends RunEvent["type"]> = Extract<RunEvent, { type: T }>;

/**
 * One row of the chat, made from the run's events. A tool use is one row from its start to its
 * end. A question waits while `answer` is undefined, and null means "use your best guess". A
 * permission waits while `allow` is undefined.
 */
export type ChatItem =
  | { kind: "text"; key: string; at?: number; text: string }
  | { kind: "tool"; key: string; at?: number; id: string; words: string; paths: string[]; box?: Event<"tool">["box"]; state: "running" | "done" | "failed"; seconds?: number }
  | { kind: "question"; key: string; at?: number; id: string; question: string; options: string[]; answer?: string | null }
  | { kind: "permission"; key: string; at?: number; id: string; words: string; allow?: boolean }
  | { kind: "proposal"; key: string; at?: number; proposal: string };

/** A run as the chat shows it: its rows, what it cost so far, the plan's limit, and how it ended, if it has. */
export type ChatState = { items: ChatItem[]; cost?: RunCost; limit?: PlanLimit; end?: Event<"end"> };

/** Reads a run's events, in order, into the chat's rows. Events for a row that isn't there are left out. */
export function chatOf(events: readonly RunEvent[]): ChatState {
  const items: ChatItem[] = [];
  const byId = new Map<string, ChatItem>();
  const state: ChatState = { items };
  const add = (item: ChatItem) => {
    items.push(item);
    if ("id" in item) byId.set(`${item.kind}:${item.id}`, item);
  };
  events.forEach((event, number) => {
    const key = String(number);
    switch (event.type) {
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
        break;
    }
  });
  // Once a run ends, nothing in it runs or waits any more.
  if (state.end) {
    for (const item of items) {
      if (item.kind === "tool" && item.state === "running") item.state = "failed";
    }
  }
  return state;
}

/** The question or permission the run waits on now, if any: only while it goes on. */
export function waitingOn({ items, end }: ChatState): Extract<ChatItem, { kind: "question" | "permission" }> | undefined {
  if (end) return undefined;
  return items.findLast((item) => (item.kind === "question" && item.answer === undefined) || (item.kind === "permission" && item.allow === undefined)) as
    | Extract<ChatItem, { kind: "question" | "permission" }>
    | undefined;
}

/** The newest tool use that looks at parts or at a space, for the camera to follow. */
export function newestLook(items: readonly ChatItem[]): Extract<ChatItem, { kind: "tool" }> | undefined {
  return items.findLast((item): item is Extract<ChatItem, { kind: "tool" }> => item.kind === "tool" && (item.paths.length > 0 || item.box !== undefined));
}
