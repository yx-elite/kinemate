import { randomUUID } from "node:crypto";
import { type Offer, type Run, saidNow } from "@kinemate/ai";
import { FIRST_CYCLE, type RunEnd, type RunEvent, type SentLine, type WaitingMessage, type WaitingNow, waitingLine } from "@kinemate/schema";
import { KinemateError } from "@kinemate/workspace";
import { say } from "@kinemate/words";
import { openWaits } from "./kinora-signs";

/** How long Kinora waits for a message you edit or drag, unless the page asks again: a page that is gone must not hold her up for ever. */
export const HOLD_MS = 2 * 60_000;

/** Kinora has the message already, so it can't be changed or taken back any more. */
export class MessageReadError extends KinemateError {
  constructor() {
    super("MESSAGE_READ", say("ai.chat.messageRead"));
  }
}

/**
 * What only this helper knows of a chat's waiting messages, next to the line itself, which is in the chat's events. It is
 * gone after a restart, and then no message goes by itself any more.
 */
export type LineMemory = {
  /** The messages you edit or drag now, each with the timer that lets go of it. Kinora reads none of them, nor one behind them. */
  holds: Map<string, NodeJS.Timeout>;
  /** Those you sent now: they go before the others, wherever they stand. */
  first: Set<string>;
  /** What goes with a message's words: the text about what you chose with it, and the tour that was open. */
  about: Map<string, { chosen?: string; line?: SentLine }>;
};

export const noMemory = (): LineMemory => ({ holds: new Map(), first: new Set(), about: new Map() });

/** What the line needs of the chat it is in. */
export type LineChat = {
  events: readonly RunEvent[];
  /** Its newest turn ended. */
  ended: boolean;
  /** Its turn ended, and the next one starts in a moment, by itself, from the messages that wait. */
  goesOn?: boolean;
  turn: { cycle: string; line?: SentLine };
  run?: Pick<Run, "messages" | "offer">;
  memory: LineMemory;
  /** Adds an event to the chat and its file. Done once it is on the disk. */
  add?: (event: RunEvent) => Promise<void>;
  /** Starts the next turn in the module's queue, if the chat still `goesOn` then. */
  goOn?: () => void;
};

/** What you wrote and chose, without how it is to run. */
const sentOf = ({ message, find, steps, shots, refs }: WaitingMessage) => ({ message, find, ...(steps && { steps }), ...(shots && { shots }), ...(refs && { refs }) });

const lineOf = (chat: LineChat) => waitingLine(chat.events);

const save = async (chat: LineChat, messages: WaitingMessage[]) => chat.add?.({ type: "waiting", messages });

/**
 * Whether Kinora can't read `message` in the turn `turn`: it is about another cycle or another tour than the one her tools
 * work on, or it asks to find what moves, which is a job of its own.
 */
function needsOwnTurn(chat: LineChat, message: WaitingMessage, turn: LineChat["turn"]): boolean {
  const otherTour = message.shots !== undefined && chat.memory.about.get(message.id)?.line?.tour.id !== turn.line?.tour.id;
  return message.find || otherTour || (message.cycle ?? FIRST_CYCLE) !== turn.cycle;
}

/** Whether an answer of a tool can take `message` along in the turn that goes on. */
const readInTurn = (chat: LineChat, message: WaitingMessage) => chat.run?.messages === "next-answer" && !needsOwnTurn(chat, message, chat.turn);

/** The messages from the front of `messages` on, up to the first that `stops`. */
function upTo(messages: readonly WaitingMessage[], stops: (message: WaitingMessage) => boolean): WaitingMessage[] {
  const end = messages.findIndex(stops);
  return messages.slice(0, end < 0 ? messages.length : end);
}

/** The messages that may go now, in their order: those you sent now, or else all that aren't paused, up to one you hold. */
function ready(chat: LineChat): WaitingMessage[] {
  const { first, holds } = chat.memory;
  const line = lineOf(chat).filter(({ paused }) => !paused);
  const now = line.filter(({ id }) => first.has(id));
  return upTo(now.length > 0 ? now : line, ({ id }) => holds.has(id));
}

/** The messages that start the next turn: the first one, and those behind it that Kinora can read with it. */
export function nextTurn(chat: LineChat): WaitingMessage[] {
  const [one, ...rest] = ready(chat);
  if (!one) return [];
  const turn = { cycle: one.cycle ?? FIRST_CYCLE, line: chat.memory.about.get(one.id)?.line };
  return [one, ...upTo(rest, (message) => needsOwnTurn(chat, message, turn))];
}

/** A message as Kinora reads it. */
export const textOf = (chat: LineChat, { id, message, find }: WaitingMessage) => saidNow({ message, find, chosen: chat.memory.about.get(id)?.chosen });

/** Puts what may go in this turn where the next answer of a tool takes it along. Gives the ids of those on their way already. */
async function offer(chat: LineChat): Promise<string[]> {
  if (chat.ended || !chat.run) return [];
  const now: Offer[] = upTo(ready(chat), (message) => needsOwnTurn(chat, message, chat.turn)).map((message) => ({ id: message.id, text: textOf(chat, message) }));
  return chat.run.offer(now);
}

/** Sends on what may go now: with the next answer of a tool while the turn goes on, else as the next turn. */
export function sendOn(chat: LineChat): void {
  if (!chat.ended) void offer(chat).catch((error: unknown) => console.error("Kinemate couldn't hand a message to Kinora:", error));
  else if (chat.goOn && !chat.goesOn && nextTurn(chat).length > 0) {
    chat.goesOn = true;
    chat.goOn();
  }
}

/** The line as the page shows it. */
export function waitingNow(chat: LineChat): WaitingNow[] {
  let inTurn = !chat.ended;
  return lineOf(chat).map((message) => {
    if (message.paused) return { ...message, goes: "next-turn" };
    // None overtakes the one before it.
    inTurn &&= readInTurn(chat, message);
    return { ...message, goes: inTurn ? "next-answer" : "next-turn" };
  });
}

/** Kinora has message `id`: it leaves the line and stands in the chat, in one event. */
export function wasRead(chat: LineChat, id: string): void {
  const message = lineOf(chat).find((waiting) => waiting.id === id);
  if (!message) return;
  forget(chat, id);
  void chat.add?.({ type: "said", id, ...sentOf(message) });
  // The others waited for those you sent now.
  if (!chat.ended) sendOn(chat);
}

/** A turn ended. Done, what waits goes on as the next one. Any other way, nothing goes by itself any more. */
export function turnEnded(chat: LineChat, end: RunEnd): void {
  if (chat.goesOn) return;
  if (end === "done") sendOn(chat);
  else void pause(chat);
}

/** From now on nothing in the line goes by itself: it is "Not sent yet" until you send it. */
export async function pause(chat: LineChat): Promise<void> {
  chat.goesOn = undefined;
  chat.memory.first.clear();
  const line = lineOf(chat);
  if (line.some(({ paused }) => !paused)) await save(chat, pausedLine(line));
}

export const pausedLine = (line: readonly WaitingMessage[]): WaitingMessage[] => line.map((message) => ({ ...message, paused: true }));

/** Adds what you wrote while Kinora works at the end of the line, with what goes with its words. */
export async function join(chat: LineChat, { id = randomUUID(), ...message }: Omit<WaitingMessage, "id"> & { id?: string }, about: (message: WaitingMessage) => Promise<{ chosen?: string; line?: SentLine }>): Promise<void> {
  const waiting = { id, ...message };
  chat.memory.about.set(waiting.id, await about(waiting));
  await save(chat, [...lineOf(chat), waiting]);
  sendOn(chat);
}

/**
 * Keeps the messages `ids` from Kinora, until `letGo` or until `HOLD_MS` passed since the last time it was asked. Fails with
 * `MessageReadError` when she has all of them already. The next turn of a chat is a new object, and a hold may outlive its
 * turn: `later` gives the chat as it is when the time is up, or undefined when it is gone.
 */
export async function hold(chat: LineChat, ids: readonly string[], later: () => LineChat | undefined = () => chat): Promise<void> {
  const { holds } = chat.memory;
  for (const id of ids) {
    clearTimeout(holds.get(id));
    const timeUp = () => {
      const now = later();
      if (now) letGo(now, [id]);
    };
    holds.set(id, setTimeout(timeUp, HOLD_MS).unref());
  }
  const taken = await offer(chat);
  const here = new Set(lineOf(chat).flatMap(({ id }) => (taken.includes(id) ? [] : [id])));
  const gone = ids.filter((id) => !here.has(id));
  if (gone.length > 0) letGo(chat, gone);
  if (gone.length === ids.length) throw new MessageReadError();
}

/** You are done with the messages `ids`: they may go again. */
export function letGo(chat: LineChat, ids: readonly string[]): void {
  const { holds } = chat.memory;
  for (const id of ids) {
    clearTimeout(holds.get(id));
    holds.delete(id);
  }
  sendOn(chat);
}

/** Changes one message of the line, or takes it out with undefined. Kinora reads it as it was or as it is then, never half. */
export async function change(chat: LineChat, id: string, to: (message: WaitingMessage) => WaitingMessage | undefined): Promise<void> {
  await hold(chat, [id]);
  await save(chat, lineOf(chat).flatMap((message) => (message.id === id ? (to(message) ?? []) : [message])));
  if (!lineOf(chat).some((message) => message.id === id)) forget(chat, id);
  letGo(chat, [id]);
}

/** Puts the line in the order of `ids`, and lets go of them. One the page didn't know of yet stays behind them. */
export async function putInOrder(chat: LineChat, ids: readonly string[]): Promise<void> {
  const place = ({ id }: WaitingMessage) => (ids.includes(id) ? ids.indexOf(id) : ids.length);
  await save(chat, [...lineOf(chat)].sort((one, other) => place(one) - place(other)));
  letGo(chat, ids);
}

/** What of a run sending now may have to end: the whole turn, or only a question or a change that waits for you. */
export type Ways = { stop: () => Promise<void>; skip: (question: string) => Promise<unknown>; reject: (change: string) => void };

/** Puts the messages `ids` that still wait before all others, and lets every message go again. Gives them. */
async function putFirst(chat: LineChat, ids: readonly string[]): Promise<WaitingMessage[]> {
  const { first, holds } = chat.memory;
  const line = lineOf(chat);
  const now = line.filter(({ id }) => ids.includes(id));
  if (now.length === 0) return now;
  first.clear();
  for (const { id } of now) {
    first.add(id);
    clearTimeout(holds.get(id));
    holds.delete(id);
  }
  if (line.some(({ paused }) => paused)) await save(chat, line.map((message) => ({ ...message, paused: undefined })));
  return now;
}

/**
 * Sends the messages `ids` now, before the others, which follow at Kinora's next step. `waits` is the question or the change
 * the page shows waiting: it is skipped or rejected, and the messages go in with that answer. Without one, or when the first
 * of them can't go in this turn, the turn is stopped. True when they are to start the next turn.
 *
 * The turn may end by itself at every wait in here. Then they start the next one all the same.
 */
export async function sendNow(chat: LineChat, ids: readonly string[], waits: string | undefined, { stop, skip, reject }: Ways): Promise<boolean> {
  const now = await putFirst(chat, ids);
  if (now.length === 0) throw new MessageReadError();
  if (!chat.ended && waits !== undefined && readInTurn(chat, now[0])) {
    // First where the next answer takes them along, then that answer.
    await offer(chat);
    if (!chat.ended) {
      const open = openWaits(chat.events);
      const asked = open.find(({ id }) => id === waits);
      // Answered meanwhile: then the messages go with her next step, and nothing else is ended.
      if (asked?.type === "question") await Promise.all(open.map((one) => (one.id === waits || (one.type === "question" && one.set && one.set.id === asked.set?.id) ? skip(one.id) : undefined)));
      else if (asked?.type === "change") reject(waits);
      return false;
    }
  } else if (!chat.ended) {
    const taken = await chat.run?.offer([]);
    if (!chat.ended) {
      const left = lineOf(chat).filter(({ id }) => ids.includes(id) && !taken?.includes(id));
      if (left.length < now.length) {
        // She reads one of them this very moment, so she goes by it already.
        sendOn(chat);
        return false;
      }
      // Set before the stop, so the end of the turn doesn't pause the line.
      chat.goesOn = true;
      await stop();
      return true;
    }
  }
  // Once more, as a turn that ended by itself just now may have paused the line. One she read in its last moment is in the chat.
  return (await putFirst(chat, ids)).length > 0;
}

function forget(chat: LineChat, id: string) {
  const { holds, first, about } = chat.memory;
  clearTimeout(holds.get(id));
  holds.delete(id);
  first.delete(id);
  about.delete(id);
}
