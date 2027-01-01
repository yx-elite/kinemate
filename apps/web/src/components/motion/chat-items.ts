import { type ChangedGroup, type ChangedHides, type ChangedShot, type ChangedStep, type ChosenRef, type ChosenShot, type ChosenStep, costOf, type PlanLimit, type QuestionSet, type RecordedTurn, lastRewind, type RunCost, type RunEvent, shownEvents } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { tourOfChange } from "@/lib/kinora-shots";

type Event<T extends RunEvent["type"]> = Extract<RunEvent, { type: T }>;

/**
 * One row of the chat, made from its events. `you` is what you sent: your words, and whether you
 * asked to find what moves. One you wrote while Kinora worked stands where she read it, `inTurn`. A tool use is one row from its start to its
 * end. A question waits while `answer` is undefined, and null means "use your best guess". A
 * permission waits while `allow` is undefined. `over` is one of these two that its turn ended on: nobody
 * waits for its answer any more. A change is one Kinora made to the motion or to the tour `tour`, to its shots or to what all of it `hides`: it waits
 * for your Accept while `ask` is set and `result` undefined, and `undone` once you took it back.
 */
export type ChatItem =
  /** What you sent: `turn` counts from 0, the chat's first message. `rewinds` says whether Kinemate kept the machine from before it to rewind to, and is left out for a recorded run, which has no way back. `steps` and `shots` are those you chose on the timeline with it, `refs` the things of the machine you pointed at, by number. `id` is the message's own, by which it is known while it waits. One Kinora read `inTurn` belongs to the turn `turn`, which goes on: there is no way back to it. */
  | { kind: "you"; key: string; at?: number; id?: string; inTurn?: true; turn: number; message: string; find: boolean; cycle?: string; steps?: ChosenStep[]; shots?: ChosenShot[]; refs?: ChosenRef[]; rewinds?: boolean }
  /** You rewound the machine to the message sent `to` seconds after the chat started, and the chat too unless `keepsChat`. Only the `newest` can be undone. */
  | { kind: "rewound"; key: string; at?: number; id: string; to?: number; keepsChat: boolean; newest: boolean }
  | { kind: "text"; key: string; at?: number; text: string }
  | { kind: "tool"; key: string; at?: number; id: string; tool?: string; words: string; paths: string[]; box?: Event<"tool">["box"]; show?: Event<"tool">["show"]; views?: Event<"tool">["views"]; tour?: Event<"tool">["tour"]; state: "running" | "done" | "failed" | "sent-back"; seconds?: number; why?: string }
  /** `id` counts from q1 again in each turn, and so does its set's. `keptAs` and the id of `set` here are its own among all chats and turns. */
  | { kind: "question"; key: string; at?: number; id: string; keptAs: string; question: string; options: string[]; several?: boolean; recommended?: string[]; set?: QuestionSet; answer?: string | null; over?: true }
  | { kind: "permission"; key: string; at?: number; id: string; words: string; allow?: boolean; over?: true }
  | { kind: "proposal"; key: string; at?: number; proposal: string }
  | { kind: "change"; key: string; at?: number; id: string; why: string; steps: ChangedStep[]; groups: ChangedGroup[]; shots: ChangedShot[]; hides?: ChangedHides; tour: string; ask: boolean; result?: Event<"change-end">["result"]; failed?: string; undone?: boolean };

/**
 * A chat as the page shows it: its rows, how many turns it has, and of its newest turn when it
 * started (seconds after the chat did), what it cost so far, and how it ended, if it has. Also the
 * plan's limit, whether it was `rewound` since its newest turn, so nothing goes on, and of a turn that plays a recorded run, how long the real one took and how many of its events came.
 */
export type ChatState = { items: ChatItem[]; turns: number; turnAt?: number; recorded?: RecordedTurn & { played: number }; cost?: RunCost; limit?: PlanLimit; end?: Event<"end">; rewound?: boolean };

/** A change its run ended on, such as when Kinora's program stopped: it asks no more, and nothing changed. */
const left = () => ({ result: "failed", failed: t("chat.change.runEnded") }) as const;

/** How the tool box answers a use it refused: Kinora reads why and does it again, so nothing broke. A web page that can't be read says something else. */
const SENT_BACK = /^Error executing tool \w+: ([^]+)/;

/** Your words in an event, and what they are about. */
const saidIn = ({ message, find, steps, shots, refs }: Event<"turn"> | Event<"said">) => ({ message, find, ...(steps && { steps }), ...(shots && { shots }), ...(refs && { refs }) });

/** Closes the rows a turn ended on: no tool runs any more, and nothing waits for you. */
function close(items: readonly ChatItem[]) {
  for (const item of items) {
    if (item.kind === "tool" && item.state === "running") item.state = "failed";
    if (item.kind === "change" && item.result === undefined) Object.assign(item, left());
    if ((item.kind === "question" && item.answer === undefined) || (item.kind === "permission" && item.allow === undefined)) item.over = true;
  }
}

/**
 * Reads the events of chat `id`, in order, into its rows, as they show after each rewind. Events for a row that isn't there are left out.
 * A chat from before turns has no `turn` event: `first` is what its one turn asked.
 */
export function chatOf(all: readonly RunEvent[], first?: { message: string; find: boolean }, id = ""): ChatState {
  const events = shownEvents(all);
  const newest = lastRewind(events);
  const items: ChatItem[] = [];
  const byId = new Map<string, ChatItem>();
  const state: ChatState = { items, turns: 0 };
  const add = (item: ChatItem) => {
    items.push(item);
    if ("id" in item) byId.set(`${item.kind}:${item.id}`, item);
  };
  if (first && all[0]?.type !== "turn" && !(events[0]?.type === "rewound" && !events[0].keepsChat)) {
    add({ kind: "you", key: "first", turn: 0, message: first.message, find: first.find });
    state.turns = 1;
  }
  events.forEach((event, number) => {
    const key = String(number);
    switch (event.type) {
      case "turn":
        // A turn that Kinemate closed in the middle of has no end.
        close(items);
        add({ kind: "you", key, at: event.at, turn: state.turns, ...saidIn(event), ...(event.waited && { id: event.waited }), ...(event.cycle && { cycle: event.cycle }), ...(!event.recorded && { rewinds: event.point !== undefined }) });
        state.turns += 1;
        state.rewound = undefined;
        state.turnAt = event.at;
        state.cost = undefined;
        state.end = undefined;
        state.recorded = event.recorded && { ...event.recorded, played: events.length - number - 1 };
        break;
      case "said":
        add({ kind: "you", key, at: event.at, id: event.id, inTurn: true, turn: state.turns - 1, ...saidIn(event) });
        break;
      case "text":
        if (event.text.trim()) add({ kind: "text", key, at: event.at, text: event.text.trim() });
        break;
      case "tool":
        add({ kind: "tool", key, at: event.at, id: event.id, tool: event.tool, words: event.words, paths: event.paths, box: event.box, show: event.show, ...(event.views && { views: event.views }), ...(event.tour && { tour: event.tour }), state: "running" });
        break;
      case "tool-end": {
        const tool = byId.get(`tool:${event.id}`);
        if (tool?.kind !== "tool") break;
        const sentBack = event.why && SENT_BACK.exec(event.why)?.[1];
        tool.state = sentBack ? "sent-back" : event.failed ? "failed" : "done";
        if (event.why) tool.why = sentBack || event.why;
        if (tool.at !== undefined && event.at !== undefined) tool.seconds = Math.max(0, Math.round((event.at - tool.at) * 10) / 10);
        break;
      }
      case "question": {
        const turn = `${id}:${state.turns}`;
        add({ kind: "question", key, at: event.at, id: event.id, keptAs: `${turn}:${event.id}`, question: event.question, options: event.options, several: event.several, recommended: event.recommended, ...(event.set && { set: { ...event.set, id: `${turn}:${event.set.id}` } }), ...(state.end && { over: true }) });
        break;
      }
      case "answer": {
        const question = byId.get(`question:${event.id}`);
        if (question?.kind === "question") question.answer = event.answer;
        break;
      }
      case "permission":
        add({ kind: "permission", key, at: event.at, id: event.id, words: event.words, ...(state.end && { over: true }) });
        break;
      case "permitted": {
        const permission = byId.get(`permission:${event.id}`);
        if (permission?.kind === "permission") permission.allow = event.allow;
        break;
      }
      case "proposal":
        add({ kind: "proposal", key, at: event.at, proposal: event.proposal });
        break;
      case "change":
        add({ kind: "change", key, at: event.at, id: event.id, why: event.why, steps: event.steps, groups: event.groups ?? [], shots: event.shots ?? [], ...(event.hides && { hides: event.hides }), tour: tourOfChange(event), ask: event.ask, ...(state.end && left()) });
        break;
      case "change-end": {
        const change = byId.get(`change:${event.id}`);
        if (change?.kind !== "change") break;
        change.result = event.result;
        // Undo puts back the steps as they went in, which the engineer may have changed while the card waited.
        if (event.steps) change.steps = event.steps;
        if (event.groups) change.groups = event.groups;
        if (event.shots) change.shots = event.shots;
        if (event.hides) change.hides = event.hides;
        if (event.why) change.failed = event.why;
        break;
      }
      case "undone":
        for (const id of event.ids) {
          const change = byId.get(`change:${id}`);
          if (change?.kind === "change") change.undone = true;
        }
        break;
      case "rewound":
        close(items);
        add({ kind: "rewound", key, at: event.at, id: event.id, to: event.sentAt, keepsChat: event.keepsChat, newest: event === newest });
        state.rewound = true;
        break;
      case "cost":
        state.cost = costOf(event);
        break;
      case "limit":
        state.limit = { window: event.window, used: event.used, resetsAt: event.resetsAt, status: event.status };
        break;
      case "end":
        state.end = event;
        state.cost = costOf(event);
        close(items);
        break;
    }
  });
  return state;
}

/** What you sent, in words: your message, or that you asked to find what moves, with your hint. Also a chat's title, from its first message. */
export function askedText(message: string, find: boolean): string {
  const said = message.trim();
  if (!find) return said;
  return said ? t("chat.find.withHint", { hint: said }) : t("chat.find.name");
}

/** A question, a permission or a change: what the card above the shut chat can ask you. */
export type Asked = Extract<ChatItem, { kind: "question" | "permission" | "change" }>;

const asks = (item: ChatItem): item is Asked =>
  (item.kind === "question" && item.answer === undefined && !item.over) || (item.kind === "permission" && item.allow === undefined && !item.over) || (item.kind === "change" && item.ask && item.result === undefined);

/** The rows of the newest turn, after the message that started it. */
export const newestTurn = (items: readonly ChatItem[]) => items.slice(items.findLastIndex((item) => item.kind === "you" && !item.inTurn) + 1);

/** Every question, permission and change the newest turn waits on now, oldest first: none once it ended. */
export function allAsked({ items, end }: ChatState): Asked[] {
  if (end) return [];
  return newestTurn(items).filter(asks);
}

type Change = Extract<ChatItem, { kind: "change" }>;

/** The change of Kinora's that waits for your Accept or Reject now, if any, the oldest first, as their cards stand: none once the turn ended. */
export const changeWaiting = (chat: ChatState): Change | undefined => allAsked(chat).find((item): item is Change => item.kind === "change");

/** Kinora's changes in the chat that are in the motion or the tour and not undone: what Undo all takes back. */
export const changesMade = (items: readonly ChatItem[]): Change[] => items.filter((item): item is Change => item.kind === "change" && item.result === "applied" && !item.undone);

/** The newest tool use that looks at parts or at a space, for the camera to follow. */
export function newestLook(items: readonly ChatItem[]): Extract<ChatItem, { kind: "tool" }> | undefined {
  return items.findLast((item): item is Extract<ChatItem, { kind: "tool" }> => item.kind === "tool" && (item.paths.length > 0 || item.box !== undefined));
}
