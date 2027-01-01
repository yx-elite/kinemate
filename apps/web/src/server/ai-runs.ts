import { randomUUID } from "node:crypto";
import { adapterFor, CantStartError, capabilitiesOf, chatSoFar, checkText, chosenRefsText, chosenShotsText, chosenText, cutText, cyclesText, type Connection, type EndEvent, errorInEnglish, errorText, forgetSession, type PartBoxes, type Run, type RunSettings, SAME_TIMELINE, savedProposal, screenNow, sessionOf, startRecording, recordedTurn, type RecordedRun, startRun, timelineNow, tourText, turnMessage, turnsOf } from "@kinemate/ai";
import { findPython } from "@kinemate/geometry";
import { recordingOf } from "@kinemate/library";
import {
  CHANGE_ACCEPTED,
  CHANGE_REJECTED,
  type ChangedStep,
  type Chat,
  type ChatListed,
  type ChosenRef,
  type ChosenShot,
  type ChosenStep,
  costOf,
  cycleOf,
  cycleOfProposal,
  cyclesOf,
  DEFAULT_RUN_CHOICE,
  defaultModelOf,
  draftOf,
  EMPTY_MOTION,
  FIRST_CYCLE,
  forCycle,
  type KinoraSigns,
  type LineChange,
  type MotionFile,
  newestFor,
  NO_COST,
  ownerOf,
  type PlanLimit,
  priceOf,
  type Proposal,
  type Recording,
  type ProviderKind,
  type ProposalFile,
  type RewindLook,
  rememberedEvents,
  type RunCost,
  type RunEffort,
  type RunEnd,
  type RunEvent,
  type RunModel,
  type RunNews,
  type SentLine,
  shownEvents,
  unfinishedRewind,
  type Tours,
  timing,
  turnStart,
  undoChanges,
  USAGE_ASKED_LENGTH,
  type UsageLine,
  type WaitingMessage,
  waitingLine,
} from "@kinemate/schema";
import {
  aboutModuleNow,
  addUsage,
  changeMotions,
  chatFolder,
  ChatNotFoundError,
  closeLeftoverRuns,
  type ChatWriter,
  continueChat,
  cycleIn,
  deleteChat,
  type HeldLock,
  KinemateError,
  listChats,
  listProposals,
  loadSettings,
  LockLostError,
  NewerModuleError,
  lockStanding,
  makeChatFolder,
  makeRunFolder,
  ModuleSwitchedError,
  noteRun,
  readCache,
  readChat,
  readCycles,
  readModuleChat,
  readMotion,
  readNewestProposal,
  removeChatFolder,
  removeRunFolder,
  type RunInputs,
  runInputs,
  saveProposal,
  startChat,
  switchMark,
  usedModel,
  writeRunCheck,
} from "@kinemate/workspace";
import { asIs, listText, type Said, say, t } from "@kinemate/words";
import { helperBuilders } from "./builders";
import { inKeychain } from "./in-keychain";
import { type KinoraChange, motionChange, tourChange } from "./kinora-changes";
import { type MadeChange, madeChanges } from "./made-changes";
import { checkpointOf, lookAtRewind, type Rewind, rewindMachine, rewindText, shareChatCheckpoints } from "./rewind";
import { type AsksKept, keptAsks, newsOrTimeout, stopAnswered, stopAsk, wakeAll } from "./ai-running";
import { looked, type Place, signsOf } from "./kinora-signs";
import { type ModuleRef, moduleKey } from "./module-ref";
import { change as changeMessage, hold, join, letGo, type LineMemory, nextTurn, noMemory, pause, pausedLine, putInOrder, sendNow, sendOn, textOf, turnEnded, waitingNow, wasRead } from "./waiting-line";
import { lineOf, readTours, saveTours, tourNow } from "./tour-line";
import { hidesAfter } from "@/lib/film-hiding";
import { madeTour, shotsBefore, tourOfChange } from "@/lib/kinora-shots";
import { changeTour } from "@/lib/tours";

/**
 * How long Kinora may go without doing anything (no words, no tool use) before the run stops, not
 * counting time it waits for you. A busy run goes on as long as it needs: only a hung one stops.
 */
export const QUIET_LIMIT_MS = 10 * 60_000;
/** How long a question waits for your answer, in seconds. Then Claude goes with its best evidence. */
const ANSWER_WITHIN_S = 30 * 60;
/** How often a run checks that this computer still builds its module. */
const LOCK_CHECK_EVERY_MS = 5_000;
/** How long a page's question waits for news, so it learns quickly without asking again and again. */
export const RUN_NEWS_WAIT_MS = 25_000;

/** Kinora works on this module already. Nothing started. */
export class AiRunBusyError extends KinemateError {
  constructor(module: string) {
    super("AI_RUN_BUSY", say("ai.chat.busy", { module }));
  }
}

/** No way to talk to the AI is chosen yet. */
export class AiNotSetUpError extends KinemateError {
  constructor() {
    super("AI_NOT_SET_UP", say("ai.chat.setUpFirst"));
  }
}

/** Claude Code isn't on this computer, or no API key is saved for API key mode. */
export class ClaudeCodeMissingError extends KinemateError {
  constructor(said: Said) {
    super("CLAUDE_CODE_MISSING", said);
  }
}

/** The run asked about isn't going on any more, or never was. */
export class AiRunNotFoundError extends KinemateError {
  constructor(said = say("ai.chat.runEnded")) {
    super("AI_RUN_NOT_FOUND", said);
  }
}

/** A message with no words that doesn't ask to find what moves: nothing to send. */
export class EmptyMessageError extends KinemateError {
  constructor() {
    super("EMPTY_MESSAGE", say("ai.chat.writeFirst"));
  }
}

/** The chat's run still goes on, so its chat can't be deleted yet. */
export class AiRunGoingError extends KinemateError {
  constructor() {
    super("AI_RUN_GOING", say("ai.chat.stillWorking"));
  }
}

/** There is no change of Kinora's in this chat left to undo. */
export class NothingToUndoError extends KinemateError {
  constructor() {
    super("NOTHING_TO_UNDO", say("ai.chat.nothingToUndo"));
  }
}

/** Steps or shots changed after Kinora's change, so undoing it would lose those edits. Nothing was undone. */
export class UndoClashError extends KinemateError {
  constructor(names: readonly string[]) {
    super("UNDO_CLASH", say("ai.chat.undoClash", { names: listText(names), count: names.length }));
  }
}

/** The tour Kinora's change went into is deleted, so there is nothing to undo it in. Nothing was undone. */
export class TourGoneError extends KinemateError {
  constructor() {
    super("TOUR_GONE", say("ai.chat.tourGone"));
  }
}

/** The module was restored or updated since Kinora's change, which names the parts of the STEP file from before. Nothing was undone. */
export class UndoOutdatedError extends KinemateError {
  constructor() {
    super("UNDO_OUTDATED", say("ai.chat.undoOutdated"));
  }
}

/** How this computer talks to Claude, and the Python that runs the tool box. */
export type Setup = { connection: Connection; python: string };

/** The model and effort you chose, and whether every tool use asks you first. No model: the AI's own default. */
type Choice = { model?: RunModel; effort: RunEffort; ask: boolean };

/** What goes with a message: the steps, the shots of the tour and the things of the machine you chose for it. */
type Pointed = { steps?: ChosenStep[]; shots?: ChosenShot[]; refs?: ChosenRef[] };
/** `line` is the showcase tour that was open as you sent the message, as the page showed it: the chat doesn't keep it. */
/** `recording` is the recorded run the turn plays, in place of the AI. */
/** `cycle` is the one it is about: what Kinora reads, changes and hands in. */
/** `screen` is the language of your screen as you sent it, for Kinora. */
/** `id` is the message's own, when the page gave it one. `waited` are the messages of the waiting line that start it: the first is the turn's own, and the others go along. */
type Turn = { id?: string; message: string; find: boolean; choice: Choice; cycle: string; line?: SentLine; recording?: Recording; screen?: string; waited?: readonly WaitingMessage[] } & Pointed;

/**
 * A module's chat: the one whose turn goes on, or the last one, until the next starts. Its id,
 * first message and start stay for every turn; the rest is its newest turn's run. Its Claude Code
 * session is in its events (`sessionOf`).
 */
type Current = {
  id: string;
  key: string;
  moduleName: string;
  /** The module and its workspace as the pages know them, once known. */
  place?: Place;
  /** You looked at the module since its last turn ended, so no sign says so any more (see `signOf`). */
  seen?: boolean;
  /** When the module it is about was made, once known (see `aboutModuleNow`). */
  moduleMadeAt?: string;
  /** The chat's first message, and whether it asked to find what moves. */
  hint: string;
  find: boolean;
  /** The newest turn: what you sent, what you chose with it, and how you chose to run it. */
  turn: Turn;
  startedAt: string;
  /** Every event of every turn. */
  events: RunEvent[];
  /**
   * Set for a chat you edited a message of: chat `id`'s file still holds the turns after the cut, and Claude
   * Code still keeps its `sessions`, until the run has started. With `from`, this one holds all of them too, for the
   * Undo of a rewind among them, and its new turn stands in place of turn `from`. `line` are the messages that waited in it.
   */
  rewound?: { id: string; sessions: string[]; from?: number; line: WaitingMessage[] };
  ended: boolean;
  /** Its turn ended, and the next one starts in a moment from the messages that wait. Until then it counts as going on. */
  goesOn?: boolean;
  /** What this helper knows of the messages that wait, the same for every turn (see `waiting-line.ts`). */
  memory: LineMemory;
  /** Kinora writes motion to hand in now, which can take minutes with no event. */
  writing?: boolean;
  /**
   * The timeline the chat's session `session` was told in its last turn, once that turn is done, so the next
   * one doesn't tell it the same again. Not kept in the chat's file: after a restart the next turn tells it whole.
   */
  told?: { session: string; timeline?: string };
  run?: Run & Partial<Pick<RecordedRun, "skip">>;
  /** A stop asked for while the run was starting. */
  stopWith?: Parameters<Run["stop"]>[0];
  /** Adds an event to the chat and its file, once it has one. Done when it is on the disk. */
  add?: (event: RunEvent) => Promise<void>;
  /** Starts the next turn from the messages that wait, in the module's queue, if the chat still `goesOn` then. */
  goOn?: () => void;
  /** What goes with the words of a message that waits: the text about what you chose with it, as it is now. */
  aboutMessage?: (message: WaitingMessage, line: SentLine | undefined) => Promise<{ chosen?: string; line?: SentLine }>;
  /** Answers a change of Kinora's that waits for the engineer: true to accept it. */
  decide?: (change: string, accept: boolean) => void;
  /** Writes what the tool box knows of the cycle and the tour, as they are now, into the run folder. */
  refreshFacts?: () => Promise<unknown>;
  /** Done once its usage line is written and its folder is gone. */
  finished?: Promise<void>;
};

/**
 * What the helper keeps: each module's chat, by `moduleKey`, so a module has one run at a time;
 * each module's one read of its chat back from its file, going on or done, so a chat you deleted
 * isn't read again; and the pages that wait for news.
 */
type RunsKept = { chats: Map<string, Current>; reads: Map<string, Promise<void>>; waiting: Set<() => void> };

export type Runs = ReturnType<typeof createRuns>;

/**
 * The AI runs of one helper process: one at a time on a module, and any number of modules at once.
 * No run waits for, stops or reads anything of another module's. Only the module's builder starts one (see `Builders.asBuilder`). A run
 * keeps its files in a folder on this computer, adds each event to its chat file the moment it
 * happens, saves the proposal into the module the moment it is handed in, and adds its usage line
 * when it ends. See docs/ai-runs.md.
 */
export function createRuns({
  setup = yourSetup,
  launch = startRun,
  forget: forgetClaude = forgetSession,
  clock = Date.now,
  lockCheckEvery = LOCK_CHECK_EVERY_MS,
  limits = { quietLimitMs: QUIET_LIMIT_MS, answerWithin: ANSWER_WITHIN_S },
  kept = { chats: new Map(), reads: new Map(), waiting: new Set() },
  asks = { asks: new Set(), news: 0, waiting: new Set(), folders: new Set() },
  inTurn = (_, work) => work(),
}: {
  setup?: () => Promise<Setup>;
  launch?: (settings: RunSettings, connection: Connection) => Promise<Run>;
  /** Deletes a Claude Code session a deleted chat kept, given the folder its runs worked in. */
  forget?: (session: string, folder: string) => Promise<void>;
  clock?: () => number;
  lockCheckEvery?: number;
  limits?: { quietLimitMs: number; answerWithin: number };
  kept?: RunsKept;
  /** The questions of the compare page. A module's go one at a time with its chat. */
  asks?: AsksKept;
  /** Does work on the module's motion or look in its queue, so a change of Kinora's never runs at the same time as yours. */
  inTurn?: <T>(module: ModuleRef, work: () => Promise<T>) => Promise<T>;
} = {}) {
  /** Wakes every page that waits for news. */
  const wake = () => wakeAll(kept.waiting);

  /** The module's chat, if this computer runs or last ran one on it. */
  const ofModule = (module: ModuleRef) => kept.chats.get(moduleKey(module));
  /** The questions of the compare page about the module. */
  const asksOf = (module: ModuleRef) => [...asks.asks].filter((ask) => ask.key === moduleKey(module));
  /** The question of the compare page Kinora works on in the module. One that has its answer only writes down what it cost. */
  const askGoingOn = (module: ModuleRef) => asksOf(module).find((ask) => !ask.reply);
  /** What Kinora works on in the module: its chat's turn or a question of the compare page. */
  const goingOn = (module: ModuleRef) => {
    const chat = ofModule(module);
    return chat && busy(chat) ? chat : askGoingOn(module);
  };
  /** Chats being deleted now: none of them is read back or goes on, so a delete never takes files a turn uses. */
  const deleting = new Set<string>();

  /**
   * Reads the module's chat `id`, or its newest, back from its file, as its last chat, such as after
   * Kinemate started again: the page shows it, and the next message goes on in it. Never in place
   * of a chat whose turn goes on.
   */
  async function readBack(module: ModuleRef, id?: string): Promise<void> {
    const chat = await readModuleChat(module.root, module.moduleId, id);
    if (!chat) return;
    const failed = unfinishedRewind(chat.events, await switchMark(module.root, module.moduleId));
    const key = moduleKey(module);
    const now = kept.chats.get(key);
    if ((now && busy(now)) || deleting.has(chat.head.id)) return;
    const current = fromFile(key, chat);
    kept.chats.set(key, current);
    const file = continueChat(chat.head.workspace.id, module.moduleId, chat.head.id);
    current.add = async (event) => {
      const timed = { ...event, at: event.at ?? Math.round((clock() - Date.parse(current.startedAt)) / 100) / 10 };
      current.events.push(timed);
      wake();
      await file.add(timed).catch((error: unknown) => console.error("Kinemate couldn't add to the chat file:", error));
    };
    // Said in the file too, before another switch hides that this one never came.
    if (failed) await current.add(failed);
    // Kinemate closed while they waited: nothing goes by itself after a restart.
    await pause(current);
  }

  /** The module's run that goes on, with run id `id`. Fails with `AiRunNotFoundError` otherwise. */
  function going(module: ModuleRef, id: string): Run {
    const current = ofModule(module);
    if (!current || current.id !== id || current.ended || !current.run) throw new AiRunNotFoundError();
    return current.run;
  }

  /** The module's chat `id`, read back from its file after Kinemate started again. Fails with `AiRunNotFoundError` when the module shows another. */
  async function chatHere(module: ModuleRef, id: string): Promise<Current> {
    if (!ofModule(module)) await readBack(module, id);
    const current = ofModule(module);
    // One that is being deleted gets nothing more written into its file.
    if (current?.id !== id || deleting.has(id)) throw new AiRunNotFoundError(say("ai.chat.ended"));
    return current;
  }

  /** Ends the chat's turn, and with it what would go on by itself after one. Gives when the line says so on the disk. */
  async function stopCurrent(current: Current | undefined, end: NonNullable<Current["stopWith"]>): Promise<void> {
    if (!current) return;
    if (current.ended) await pause(current);
    else if (current.run) current.run.stop(end);
    else current.stopWith = end;
  }

  /** Starts the next turn from the messages that wait in the chat (`nextTurn`), for the module's builder. */
  async function startWaiting(held: HeldLock, current: Current): Promise<void> {
    const waited = nextTurn(current);
    const [first] = waited;
    if (!first) {
      // You took it out, or hold it.
      current.goesOn = undefined;
      return wake();
    }
    const { message, find, cycle, model, effort, ask, steps, shots, refs } = first;
    try {
      await start(held, message, { model, effort, ask }, { chat: current.id, find, cycle, steps, shots, refs, line: current.memory.about.get(first.id)?.line, screen: current.turn.screen, waited });
    } catch (error) {
      // Refused, such as while she answers a question of the compare page: they stay in the line, and nothing tries again by itself.
      if (ofModule(held) === current) await pause(current);
      throw error;
    }
  }

  /**
   * Starts a turn: a new chat, or the next turn of chat `chat`, the module's last one. A chat this
   * helper doesn't hold, such as after Kinemate started again, goes on from its file. The run
   * resumes the chat's Claude Code session, so Kinora remembers what it looked at and why, and
   * starts a new one from the chat so far when it can't. With `from`, you rewound the chat to turn
   * `from` (0 is the first) and sent it again, edited: the turns from there on are gone, also from
   * Kinora's memory, and a run that goes on is stopped first. After Rewind everything the message goes on in
   * the same chat from that point, and Kinora starts anew. `steps` are the steps you chose on
   * the timeline: the message is about them, and Kinora gets each with its fields as they are now, as it
   * does with the `shots` of the tour. `refs` are the parts and groups you pointed at, each with its number
   * in the chat. `cycle` is the one of the module's cycles that was open, which all of the turn is about, or the main one without it.
   * `line` is the tour as the page shows it. `recorded` plays the recorded run of the sample the guide
   * goes on with, and asks no AI. While Kinora works in `chat`, the message joins the line that waits for her instead. `id` is the one the page
   * gave the message, so it knows it again wherever it ends up. `waited` are
   * the messages of that line this turn starts from, in place of a new one.
   */
  async function start(
    held: HeldLock,
    message: string,
    choice: Choice = DEFAULT_RUN_CHOICE,
    // The screen is read before anything is awaited: another window, in another language, may ask for a page meanwhile.
    { id, chat, find = true, from, line, recorded, cycle, screen = screenNow(), waited, ...pointed }: { id?: string; chat?: string; find?: boolean; from?: number; line?: SentLine; recorded?: boolean; cycle?: string; screen?: string; waited?: readonly WaitingMessage[] } & Pointed = {},
  ): Promise<{ id: string }> {
    if (!find && !message.trim()) throw new EmptyMessageError();
    const key = moduleKey(held);
    const chosen = Object.fromEntries(Object.entries(pointed).filter(([, chosen]) => chosen && chosen.length > 0)) as Pointed;
    const works = kept.chats.get(key);
    if (works?.aboutMessage && works.id === chat && busy(works) && from === undefined && !recorded && !waited) {
      const about = works.aboutMessage;
      await join(works, { id, message, find, cycle: await cycleHere(held, cycle), ...choice, ...chosen }, (waiting) => about(waiting, line));
      return { id: works.id };
    }
    if (chat !== undefined && kept.chats.get(key)?.id !== chat) await readBack(held, chat);
    // Checked with no wait before the chat is taken below, so a delete that started first wins.
    if (chat !== undefined && deleting.has(chat)) throw new AiRunNotFoundError(say("ai.chat.startNew"));
    const previous = kept.chats.get(key);
    const shown = previous && chat !== undefined && previous.id === chat ? shownEvents(previous.events) : [];
    // A message that isn't in the chat is refused before anything stops.
    const cut = shown.length > 0 && from !== undefined ? cutOf(shown, from) : undefined;
    // Never waits for a question of the compare page: this start holds the module's queue, where its Stop would stand behind it.
    const question = askGoingOn(held);
    if (question) throw new AiRunBusyError(question.moduleName);
    // The chat's own next turn starts while the chat still counts as going on.
    if (previous && busy(previous) && !(waited && previous.ended)) {
      if (cut === undefined || !previous.run) throw new AiRunBusyError(previous.moduleName);
      if (!previous.ended) previous.run.stop("stopped");
    }
    if (chat !== undefined && previous?.id !== chat) throw new AiRunNotFoundError(say("ai.chat.startNew"));
    const questions = asksOf(held);
    stopAnswered(questions);
    const before = [previous, ...questions];
    // What would have started by itself doesn't any more.
    if (previous) previous.goesOn = undefined;
    const turn: Turn = { id: waited ? waited[0].id : id, message, find, choice, cycle: cycle ?? FIRST_CYCLE, ...(line && { line }), ...(screen && { screen }), ...(waited && { waited }), ...chosen };
    const fresh = (): Current => ({ id: randomUUID(), key, moduleName: held.moduleId, hint: message, find, turn, startedAt: new Date(clock()).toISOString(), events: [], ended: false, memory: noMemory() });
    const current: Current =
      previous && cut !== undefined
        ? rewound(previous, shown, cut, from!, turn)
        : previous && chat !== undefined
          ? { ...previous, turn, ended: false, goesOn: undefined, seen: undefined, rewound: undefined, run: undefined, stopWith: undefined, finished: undefined, decide: undefined, refreshFacts: undefined, told: undefined }
          : fresh();
    // Taken at once, before anything is awaited, so a second start at the same moment is refused.
    kept.chats.set(key, current);
    wake();
    let folder: string | undefined;
    let inputs: RunInputs | undefined;
    try {
      inputs = await runInputs(held);
      current.moduleName = inputs.module.name;
      current.place = { workspace: inputs.workspace.id, module: inputs.module.id };
      current.moduleMadeAt = inputs.moduleMadeAt;
      // The module's run before this one may still write its last, which counts in what Kinora is told.
      await Promise.all(before.map((run) => run?.finished));
      turn.cycle = await cycleHere(held, cycle);
      // The part list places what the machine carries, so the timeline and the check can say where each thing is.
      const parts = (await readCache(held.root, held.moduleId, inputs.revision, "parts").catch(() => null))?.parts;
      // After an edit, and after Rewind everything, a new session starts: the old one remembers the turns that went.
      const session = current.rewound ? undefined : sessionOf(rememberedEvents(current.events));
      const { sameTimeline, ...known } = await whatIsKnown(held, current, parts, previous?.told?.session === session?.id ? previous?.told?.timeline : undefined);
      current.aboutMessage = async (waiting, line) => {
        const at = waiting.cycle ?? FIRST_CYCLE;
        const chosen = await chosenWith(held, { ...waiting, cycle: at, line }, await playing(held, at), parts, [...refsIn(shownEvents(current.events)), ...waitingLine(current.events).flatMap(({ refs }) => refs ?? [])]);
        return { ...(chosen && { chosen }), ...(line && { line }) };
      };
      // The machine may have changed since they were written, or Kinemate started again.
      for (const waiting of waitingLine(current.events)) current.memory.about.set(waiting.id, await current.aboutMessage(waiting, current.memory.about.get(waiting.id)?.line));
      if (recorded) turn.recording = await guideRecording(inputs.sha256);
      const how = turn.recording ? RECORDED : await setup();
      // No model picked: Kinemate's usual one on Claude, and the program's own default on another AI.
      turn.choice = { ...choice, model: turn.recording?.model ?? choice.model ?? defaultModelOf(how.connection.kind) };
      const made = await makeRunFolder({ ...inputs, cycle: turn.cycle, answerWithin: limits.answerWithin });
      folder = made.folder;
      const sent = { ...turn, ...known, mark: made.request.mark, then: waited?.slice(1).map((message) => textOf(current, message)) };
      const fresh = turnMessage(sent);
      const resumed = session && { message: turnMessage({ ...sent, ...(sameTimeline && { timeline: SAME_TIMELINE }), earlier: undefined }), resume: session.id, before: session.total, fresh };
      await begin(current, held, inputs, how, folder, parts, { message: fresh, ...resumed, work: await makeChatFolder(current.id) }, known.timeline);
    } catch (error) {
      if (!current.run) {
        // The chat you rewound is still whole on the disk, so nothing of the new one stays beside it.
        if (inputs && current.rewound) {
          await deleteChat(inputs.workspace.id, inputs.module.id, current.id).catch(() => {});
          await removeChatFolder(current.id).catch(() => {});
        }
        if (previous) kept.chats.set(key, previous);
        else kept.chats.delete(key);
        wake();
        if (folder) await removeRunFolder(folder);
        // Nothing tries a second time by itself.
        if (previous?.ended) await pause(previous);
      }
      throw error;
    }
    wake();
    return { id: current.id };
  }

  /**
   * What the run is told before your message: that the turn before was cut off, the timeline as it is now, the chat so far, for a
   * run that can't resume the chat's session, and the module's newest saved proposal when the chat
   * doesn't hold it, the steps you chose, as the timeline plays them, the shots you chose, as the camera's
   * row has them, and the things you pointed at, by their numbers. A file that can't be read is left out: the chat still goes on.
   * `sameTimeline` says that the timeline is still the one the session was `told` last. Never while a draft waits
   * beside the accepted motion: the `cycle` tool gives only the draft then, so Kinora couldn't read both again.
   */
  async function whatIsKnown(held: HeldLock, current: Current, parts: PartBoxes | undefined, told: string | undefined): Promise<{ sameTimeline: boolean; earlier?: string; saved?: string; cut?: string; timeline?: string; chosen?: string }> {
    const { cycle } = current.turn;
    const [listed, file] = await Promise.all([listProposals(held.root, held.moduleId).catch(() => []), readCycles(held.root, held.moduleId).catch(() => null)]);
    const motion = (file && cycleOf(file, cycle)) ?? null;
    const proposals = new Map<string, Proposal>(listed.map((file) => [file.id, file.proposal]));
    // An edited message stands in place of the turns from there on, so Kinora hears of the ones before it.
    const events = current.rewound?.from === undefined ? shownEvents(current.events) : shownEvents([...current.events, { type: "turn", message: "", find: false, from: current.rewound.from }]).slice(0, -1);
    const inChat = new Set(events.flatMap((event) => (event.type === "proposal" ? [event.proposal] : [])));
    const newest = newestFor(listed, cycle);
    // After a restore, what moves is what the version was made from, not what came later.
    const moves = listed.find((file) => cycleOfProposal(file) === cycle && (!file.past || file.id === motion?.fromProposal));
    const timeline = [cyclesText(file, cycle), timelineNow(motion, newest, parts)].filter(Boolean).join("\n\n") || undefined;
    const draft = draftOf(motion, newest);
    const drafted = draft ?? motion;
    const chosen = [rewindText(current.events), await chosenWith(held, current.turn, drafted, parts, refsIn(events))].filter(Boolean).join("\n\n");
    const last = events.findLast((event) => event.type === "turn" || event.type === "end");
    const cut = last && cutText(last.type === "end" ? last.end : undefined, timeline !== undefined);
    return {
      sameTimeline: timeline !== undefined && timeline === told && !(motion && draft),
      ...(cut && { cut }),
      ...(timeline && { timeline }),
      ...(chosen && { chosen }),
      ...(events.length > 0 && { earlier: chatSoFar(turnsOf(events, { message: current.hint, find: current.find }), proposals) }),
      ...(moves && !inChat.has(moves.id) && { saved: savedProposal(moves.id, moves.proposal) }),
    };
  }

  /**
   * The chat `previous`, which shows the events `shown`, gone back to before event `cut` of those, where turn `from` starts
   * (see `cutOf`), going on with `turn`. It gets a new id, so a page that follows it reads it again from the start; its old file is
   * deleted once the run has started. Back at its first message, it starts again from nothing. A chat that holds a
   * rewind goes along whole instead, as its Undo leads back to work kept nowhere else (see `shownEvents`).
   */
  function rewound(previous: Current, shown: readonly RunEvent[], cut: number, from: number, turn: Turn): Current {
    const whole = previous.events.some((event) => event.type === "rewound");
    // The kept turns go without the old session, so no later turn resumes what was cut.
    const events = (whole ? previous.events : shown.slice(0, cut)).filter((event) => event.type !== "session");
    // What waits belongs to no turn, so it stays too.
    const line = waitingLine(previous.events);
    const first = cut === 0 && !whole ? { hint: turn.message, find: turn.find, startedAt: new Date(clock()).toISOString() } : { hint: previous.hint, find: previous.find, startedAt: previous.startedAt };
    return { id: randomUUID(), key: previous.key, moduleName: previous.moduleName, ...first, turn, events, rewound: { id: previous.id, sessions: sessionsOf(previous.events), ...(whole && { from }), line }, ended: false, memory: noMemory() };
  }

  /**
   * Opens the chat file: a new one with its first line, or the current one for its next turn. A
   * rewound chat gets the turns it kept written first.
   */
  async function openChat(current: Current, inputs: RunInputs, how: Setup): Promise<ChatWriter> {
    if (current.events.length > 0 && current.rewound === undefined) return continueChat(inputs.workspace.id, inputs.module.id, current.id);
    const writer = await startChat(inputs.workspace.id, inputs.module.id, current.id, {
      format: 1,
      startedAt: current.startedAt,
      workspace: inputs.workspace,
      module: inputs.module,
      moduleMadeAt: inputs.moduleMadeAt,
      revision: inputs.revision,
      hint: current.hint,
      find: current.find,
      adapter: how.connection.kind,
      ...(current.turn.choice.model && { model: current.turn.choice.model }),
    });
    for (const event of current.events) await writer.add(event);
    if (current.rewound) await shareChatCheckpoints(chatRef(inputs, current.rewound.id), chatRef(inputs, current.id), current.events);
    return writer;
  }

  /** Deletes a chat's file, then the Claude Code sessions it kept and the folder its runs worked in. */
  async function dropChat(workspaceId: string, moduleId: string, id: string, sessions: readonly string[]): Promise<void> {
    await deleteChat(workspaceId, moduleId, id);
    const folder = chatFolder(id);
    if (folder) await Promise.all(sessions.map((session) => forgetClaude(session, folder).catch(() => {})));
    await removeChatFolder(id).catch(() => {});
  }

  /**
   * Starts Claude Code on the run folder, and keeps the chat, the note, the proposal and the usage
   * line as it goes. `parts` are the part list's boxes, which place what the machine carries. `told`
   * is what the run starts from: its first message, the chat's folder, and the session it resumes,
   * with the message for when it can't.
   */
  async function begin(current: Current, held: HeldLock, inputs: RunInputs, how: Setup, folder: string, parts: PartBoxes | undefined, told: Pick<RunSettings, "message" | "work" | "resume" | "before" | "fresh">, timeline: string | undefined) {
    const startedAt = clock();
    const chatStartedAt = Date.parse(current.startedAt);
    const { choice, recording, waited } = current.turn;
    const chat = await openChat(current, inputs, how);
    /** The chat file's last line on its way: the run has finished only once it landed. */
    let chatSaved = Promise.resolve();
    let cost = NO_COST;
    let limit: PlanLimit | undefined;
    let windows: PlanLimit[] | undefined;
    const questions = new Map<string, ProposalFile["questions"][number]>();
    const seconds = () => (clock() - startedAt) / 1000;
    const asked = askedText(current.turn);
    /** The model the run used, as far as known: the program may have kept its own. */
    const model = () => usedModel(choice.model, current.run?.models() ?? {});
    const usage = (ended: RunEnd, end: RunCost & { seconds: number } = { ...cost, seconds: seconds() }): UsageLine => ({
      format: 1,
      at: new Date(clock()).toISOString(),
      workspace: inputs.workspace,
      module: inputs.module,
      adapter: how.connection.kind,
      ...withModel(model()),
      ...costOf(end),
      models: current.run?.models() ?? {},
      seconds: end.seconds,
      ended,
      ...(limit && { limit }),
      ...(windows && { windows }),
      ...(asked && { asked }),
    });
    // What the next start needs if the app closes now. One write at a time, and none once the folder is gone.
    let noting = Promise.resolve();
    const note = () => {
      noting = noting.then(() => noteRun(folder, { format: 1, chat: { workspace: inputs.workspace.id, module: inputs.module.id, run: current.id }, ...(!recording && { usage: usage("app-closed") }) }).catch(() => {}));
    };
    note();

    const { line, cycle } = current.turn;
    /**
     * Writes what the tool box knows of the cycle as it plays now, and gives it: what holds what, placed by
     * the part list's boxes, for its `cycle` tool, where things stand as each step starts, for its tour guide,
     * and the tour's camera line, for its shot tools. A file that can't be read leaves it as it was.
     */
    const refreshFacts = async () => {
      const motion = await playing(held, cycle);
      if (!motion) return undefined;
      const tour = await tourNow(held, cycle, motion, line).catch(() => undefined);
      const facts = { check: checkText(motion, parts), tour: tourText(motion, parts ?? []), ...(tour && { camera: lineOf(tour, line) }) };
      await writeRunCheck(folder, facts).catch(() => {});
      return facts;
    };
    await refreshFacts();
    current.refreshFacts = refreshFacts;

    // Kinora's changes being written into their file now: the run's end waits for them, so a deleted chat never gets one after.
    const applying = new Set<Promise<unknown>>();
    // Kinora's changes that wait for the engineer's Accept or Reject, by id: true accepts, false rejects, null is no answer.
    const waits = new Map<string, (accept: boolean | null) => void>();
    const onEvent = (happened: RunEvent): Promise<void> => {
      // A run that ends while a change waits leaves it unmade: its card says so before the end shows.
      if (happened.type === "end") {
        for (const [id, resolve] of waits) {
          waits.delete(id);
          void onEvent({ type: "change-end", id, result: "no-answer" });
          resolve(null);
        }
      }
      const event = { ...happened, at: Math.round((clock() - chatStartedAt) / 100) / 10 };
      current.events.push(event);
      const saved = chat.add(event).catch((error: unknown) => console.error("Kinemate couldn't add to the chat file:", error));
      chatSaved = saved;
      if (event.type === "cost") cost = costOf(event);
      if (event.type === "limit") {
        limit = { window: event.window, used: event.used, resetsAt: event.resetsAt, status: event.status };
        windows = event.windows;
      }
      if (event.type === "cost" || event.type === "limit") note();
      if (event.type === "question") questions.set(event.id, { question: event.question, options: event.options, answer: null });
      if (event.type === "answer") {
        const asked = questions.get(event.id);
        if (asked) asked.answer = event.answer;
      }
      if (event.type === "end") {
        current.ended = true;
        // A turn that ended early may not have reached the session, so the next one tells the timeline whole.
        const session = event.end === "done" ? sessionOf(rememberedEvents(current.events)) : undefined;
        current.told = session && { session: session.id, timeline };
        if (event.log) console.error(`A run of Kinora's failed: ${event.message}\n${event.log.join("\n")}`);
        turnEnded(current, event.end);
      }
      wake();
      return saved;
    };

    const onWriting = (writing: boolean) => {
      current.writing = writing;
      wake();
    };

    const onProposal: RunSettings["onProposal"] = async (proposal) => {
      const file: ProposalFile = {
        ...forCycle(cycle),
        revision: inputs.revision,
        sha256: inputs.sha256,
        recipe: inputs.recipe,
        madeAt: new Date(clock()).toISOString(),
        madeBy: held.lock.builder,
        ...(inputs.mark && { mark: inputs.mark }),
        run: { adapter: how.connection.kind, ...withModel(model()), ...priceOf(cost), seconds: seconds() },
        hint: current.turn.message,
        proposal,
        questions: [...questions.values()],
      };
      try {
        const id = await saveProposal(held, file);
        await refreshFacts();
        return id;
      } catch (error) {
        if (!(error instanceof LockLostError || error instanceof NewerModuleError)) throw error;
        void stopCurrent(current, "lock-lost");
        return undefined;
      }
    };

    /** Waits for the engineer's answer to change `id`, as long as a question waits. */
    const decision = (id: string) =>
      new Promise<boolean | null>((resolve) => {
        const timer = setTimeout(() => waits.get(id)?.(null), limits.answerWithin * 1000);
        timer.unref();
        waits.set(id, (accept) => {
          clearTimeout(timer);
          waits.delete(id);
          resolve(accept);
        });
      });
    current.add = onEvent;
    current.goOn = () => {
      const next = async () => {
        if (current.goesOn && ofModule(held) === current) await startWaiting(held, current);
      };
      void inTurn(held, next).catch((error: unknown) => console.error("Kinemate couldn't send the message that waited:", error));
    };
    current.decide = (id, accept) => {
      const resolve = waits.get(id);
      if (!resolve) throw new AiRunNotFoundError(say("ai.chat.answeredAlready"));
      resolve(accept);
    };

    /** Makes the change `id`, once the engineer accepted it when it must `ask`, and gives what the tool box is told. */
    const settle = async (id: string, made: KinoraChange, ask: boolean, ended: AbortSignal): ReturnType<NonNullable<RunSettings["onChange"]>> => {
      if (ask) {
        const accept = await decision(id);
        if (current.ended) return null;
        if (accept !== true) {
          onEvent({ type: "change-end", id, result: accept === false ? "rejected" : "no-answer" });
          return accept === false ? CHANGE_REJECTED : null;
        }
      }
      try {
        const done = await inTurn(held, async () => {
          // A run told to end while this waited its turn, such as one you stopped or rewound, changes nothing.
          if (ended.aborted) return null;
          // Its parts are those the run looks at. A restore or an update meanwhile can have others.
          if ((await switchMark(held.root, held.moduleId)) !== (inputs.mark ?? "")) throw new ModuleSwitchedError();
          if (ended.aborted) return null;
          const work = made.write();
          applying.add(work);
          try {
            return await work;
          } finally {
            applying.delete(work);
          }
        });
        if (!done) return null;
        onEvent({ type: "change-end", id, result: "applied", ...done, ...(inputs.mark && { mark: inputs.mark }) });
        // Kinora sees what the change did at once, as the 3D view plays it.
        const facts = await refreshFacts();
        return { answer: CHANGE_ACCEPTED, ...(!done.shots && facts && { check: facts.check }) };
      } catch (error) {
        if (error instanceof LockLostError || error instanceof NewerModuleError) {
          void stopCurrent(current, "lock-lost");
          return null;
        }
        onEvent({ type: "change-end", id, result: "failed", why: errorText(error).slice(0, 2000) });
        return errorInEnglish(error);
      }
    };

    /**
     * A change Kinora makes to the saved motion or to the showcase tour, through one of its tools (see
     * `kinora-changes.ts`). It shows in the chat as a card, and with Ask before on (Settings › AI) waits for
     * the engineer's Accept. Made in the module's queue, on the file as it is then. The answer tells the tool
     * box how it went.
     */
    const onChange: NonNullable<RunSettings["onChange"]> = async (file, change, ended) => {
      // Each run counts its changes from 1, so the turn's number keeps them apart in the chat, for Undo.
      const id = `${turnNumber}.${file}`;
      try {
        const made = await (change.shots || change.hiding ? tourChange(held, change, async () => tourNow(held, cycle, await playing(held, cycle), line, parts), line, parts?.map(({ path }) => path)) : motionChange(held, cycle, change));
        if (made.nothing) return made.nothing;
        const ask = made.asks && (await loadSettings()).askBeforeChange;
        // The run may have ended while this was worked out: nobody would close its card then.
        if (current.ended) return null;
        onEvent({ type: "change", id, why: change.why, ...made.shown, ask });
        return await settle(id, made, ask, ended);
      } catch (error) {
        return errorInEnglish(error);
      }
    };

    // Before the run can change anything. A recorded one plays on a sample's own motion, with nothing to rewind.
    const point = recording ? undefined : await checkpointOf(held, chatRef(inputs, current.id));
    onEvent({ type: "turn", message: current.turn.message, find: current.turn.find, ...(cycle !== FIRST_CYCLE && { cycle }), ...(choice.model && { model: choice.model }), ...(current.turn.steps && { steps: current.turn.steps }), ...(current.turn.shots && { shots: current.turn.shots }), ...(current.turn.refs && { refs: current.turn.refs }), ...(recording && { recorded: recordedTurn(recording) }), ...(point && { point }), ...(current.rewound?.from !== undefined && { from: current.rewound.from }), ...(current.turn.id && { waited: current.turn.id }) });
    if (current.rewound && current.rewound.line.length > 0) onEvent({ type: "waiting", messages: pausedLine(current.rewound.line) });
    const turnNumber = current.events.filter((event) => event.type === "turn").length;
    try {
      // When runs are paid as they go, such as with an API key, Settings › AI sets where a run stops: $2 unless you changed it or turned it off. A normal
      // run costs about $0.30, and $0.85 on a big real file. A Claude plan has its own limits, so its runs have none.
      const { spendingLimitUsd, spendingLimitOn } = await loadSettings();
      const limit = capabilitiesOf(how.connection).paysPerRun && spendingLimitOn ? { spendingLimitUsd } : {};
      const settings: RunSettings = { python: how.python, ...limit, quietLimitMs: limits.quietLimitMs, folder, ...told, ...choice, model: choice.model ?? "", onEvent, onWriting, onProposal, onChange, onRead: (id) => wasRead(current, id) };
      current.run = await (recording ? startRecording(recording, settings) : launch(settings, how.connection));
      // They went along in the turn's first message.
      for (const { id } of waited?.slice(1) ?? []) wasRead(current, id);
      sendOn(current);
    } catch (error) {
      onEvent({ type: "end", end: "failed", message: errorText(error), seconds: seconds(), ...cost });
      if (!recording) await addUsage(usage("failed"));
      // What is still being written lands first: a start that failed deletes its files.
      await Promise.all([chatSaved, noting]);
      throw error instanceof CantStartError ? new KinemateError("AI_CANT_START", error.said) : error;
    }

    const lockCheck = setInterval(() => {
      // Only a lock that is surely lost ends the run. While the drive is away or gives an error, the next check asks again.
      void lockStanding(held).then(
        (standing) => standing === "lost" && void stopCurrent(current, "lock-lost"),
        () => undefined,
      );
    }, lockCheckEvery);
    lockCheck.unref();
    if (current.stopWith) current.run.stop(current.stopWith);

    current.finished = current.run.ended.then(async (end: EndEvent) => {
      clearInterval(lockCheck);
      await Promise.allSettled(applying);
      await noting;
      await chatSaved;
      if (!recording) await addUsage(usage(end.end, end)).catch((error: unknown) => console.error("Kinemate couldn't add to the usage file:", error));
      await removeRunFolder(folder).catch((error: unknown) => console.error("Kinemate couldn't delete a run folder:", error));
    });

    // Only now: a start that fails, or Kinemate closing in the middle of one, must leave the chat you rewound as it was.
    if (current.rewound) await dropChat(inputs.workspace.id, inputs.module.id, current.rewound.id, current.rewound.sessions).catch(() => {});
    current.rewound = undefined;
  }

  return {
    /** Starts a turn on the module whose lock `held` is: a new chat, or the next turn of its current one. Fails with `AiRunBusyError` while Kinora works on that module already. */
    start,

    /** The engineer changed the module's motion or its tour: a run going on there gets the cycle and the camera line as they are now, so its next `cycle` or `camera_line` call never reads an old one. */
    async workChanged(module: ModuleRef) {
      const current = ofModule(module);
      if (current && !current.ended) await current.refreshFacts?.();
    },

    /**
     * The module's run and its events after number `after`. With `waitMs`, when the page already
     * knows everything, also the end, it waits up to that long for news, so a page never asks again
     * and again. `run` is the run the page knows: for another one, its events come from the first. `ended` is whether
     * the page shows that it ended, and `writing` that Kinora writes motion: a change of one of them is news too.
     */
    async news(module: ModuleRef, { after = 0, run, ended, writing = false, waitMs = 0 }: { after?: number; run?: string; ended?: boolean; writing?: boolean; waitMs?: number } = {}): Promise<RunNews> {
      const key = moduleKey(module);
      // Someone may have deleted the module and made another in its folder: then the last chat is about the old one.
      const last = ofModule(module);
      if (last?.ended && !(await aboutModuleNow(module.root, module.moduleId))(last) && ofModule(module) === last) {
        kept.chats.delete(key);
        kept.reads.delete(key);
      }
      // After Kinemate started again, the module's newest chat shows, so a message goes on in it.
      if (!ofModule(module)) {
        // Every page waits for the same read. One that fails, such as on a network drive that is away, is tried again at the next question.
        const read = kept.reads.get(key) ?? readBack(module).catch(() => void kept.reads.delete(key));
        kept.reads.set(key, read);
        await read;
      }
      const shown = (): RunNews => {
        const current = ofModule(module);
        if (!current) return { run: null, events: [], next: 0, waiting: [] };
        const from = run === current.id ? after : 0;
        return {
          run: { id: current.id, hint: current.hint, startedAt: current.startedAt, ended: !busy(current), ...(current.writing && { writing: true }) },
          events: current.events.slice(from),
          next: current.events.length,
          waiting: waitingNow(current),
        };
      };
      const until = performance.now() + waitMs;
      for (;;) {
        const now = shown();
        const left = until - performance.now();
        if (left <= 0 || now.events.length > 0 || now.run?.id !== run || !!now.run?.writing !== writing || (ended !== undefined && now.run?.ended !== ended)) return now;
        // Woken by any module's news: what is new on another one is none here.
        await newsOrTimeout(kept.waiting, left);
      }
    },

    /**
     * Opens the module's past chat `id` again as its chat on this computer: the page shows it, and
     * the next message goes on in it. Refused while a turn goes on in the module's chat; fails with
     * `ChatNotFoundError` when there is no such chat.
     */
    async openChat(module: ModuleRef, id: string): Promise<void> {
      const current = ofModule(module);
      if (current?.id === id) return;
      if (current && busy(current)) throw new AiRunBusyError(current.moduleName);
      await readBack(module, id);
      if (ofModule(module)?.id !== id) throw new ChatNotFoundError();
      wake();
    },

    /** What a rewind of the module's chat `id` to the message of turn `turn` would do, for its menu. */
    async rewindLook(module: ModuleRef, workspaceId: string, id: string, turn: number): Promise<RewindLook> {
      return lookAtRewind(module, { workspaceId, moduleId: module.moduleId, id }, (await chatHere(module, id)).events, turn);
    },

    /**
     * Rewinds the module's chat `id` and its machine to just before a message, or takes its newest rewind back, for the
     * module's builder. A run that goes on in the chat is stopped first, and has written its last before anything changes. See `rewindMachine`.
     */
    async rewind(held: HeldLock, workspaceId: string, id: string, how: Rewind): Promise<void> {
      const current = await chatHere(held, id);
      await rewindMachine(held, { workspaceId, moduleId: held.moduleId, id }, () => current.events, how, {
        stop: async () => {
          await stopCurrent(current, "stopped");
          await current.finished;
        },
        add: (event) => void current.events.push(event),
        at: () => Math.round((clock() - Date.parse(current.startedAt)) / 100) / 10,
      }).finally(wake);
    },

    /**
     * The module's chats on this computer, newest first. A chat an edited message takes the place of is left
     * out: its file goes once the run has started, and the page asks a moment before.
     */
    async chats(workspaceId: string, moduleId: string): Promise<ChatListed[]> {
      const replaced = new Set([...kept.chats.values()].map((chat) => chat.rewound?.id));
      return (await listChats(workspaceId, moduleId)).filter((chat) => !replaced.has(chat.id));
    },

    /** Answers a question of the module's run `id`. Null tells Claude to go with its best evidence. */
    async answer(module: ModuleRef, id: string, question: string, answer: string | null): Promise<void> {
      if (!(await going(module, id).answer(question, answer))) throw new AiRunNotFoundError(say("ai.chat.answeredLate"));
    },

    /** Plays the recorded run `id` of the module to its end at once. */
    skip: (module: ModuleRef, id: string): void => {
      going(module, id);
      ofModule(module)?.run?.skip?.();
    },

    /** Accepts or rejects a change to the motion or the tour the module's run `id` waits on. */
    decide: (module: ModuleRef, id: string, change: string, accept: boolean) => {
      going(module, id);
      ofModule(module)?.decide?.(change, accept);
    },

    /**
     * Takes back Kinora's changes in the module's chat `id`: the change `change`, or every one it
     * made when left out (Undo all), and gives the saved motion of `cycle`, or of the main one without it. Each change is taken back
     * in the cycle it was made in, whichever is open. The motion and the tours change
     * together, or neither does. Refuses, before anything is written, with `UndoClashError` when a step or a
     * shot they touched changed since, by you or by a later change of Kinora's, so no edit is ever lost, with
     * `TourGoneError` or `CycleNotFoundError` when a tour or a cycle they touched is deleted, and with `UndoOutdatedError` when the module was
     * restored or updated since.
     * The chat notes what was undone. For the module's builder; `workspaceId` names the workspace for the
     * chat file.
     */
    async undo(held: HeldLock, workspaceId: string, id: string, change?: string, cycle?: string): Promise<MotionFile> {
      const current = ofModule(held);
      if (!current || current.id !== id) throw new AiRunNotFoundError(say("ai.chat.ended"));
      const shown = shownEvents(current.events);
      const made = madeChanges(shown).filter((found) => change === undefined || found.id === change);
      if (made.length === 0) throw new NothingToUndoError();
      const mark = await switchMark(held.root, held.moduleId);
      if (made.some((found) => (found.mark ?? "") !== mark)) throw new UndoOutdatedError();
      const file = await readCycles(held.root, held.moduleId);
      // The groups are every cycle's, so they are taken back once, with the first of them.
      const undone = [...new Set(made.map((found) => found.cycle))].map((of, at) => {
        const motion = cycleIn(file, of) ?? EMPTY_MOTION;
        const steps = made.flatMap((found) => (found.cycle === of ? found.steps : []));
        const { changes, clashes } = undoChanges(motion, steps, at === 0 ? made.flatMap((found) => found.groups) : []);
        return { of, changes, clashes: clashes.map((step) => stepName(motion, steps, step)) };
      });
      const filmed = made.filter(({ shots, hides }) => shots.length > 0 || hides);
      const back = filmed.length > 0 ? await toursBefore(held, filmed, shown) : undefined;
      const names = [...undone.flatMap(({ clashes }) => clashes), ...(back?.clashes ?? [])];
      if (names.length > 0) throw new UndoClashError(names);
      if (back) await saveTours(held, back.tours);
      const saved = await changeMotions(held, new Map(undone.map(({ of, changes }) => [of, changes]))).catch(async (failure: unknown) => {
        if (back) await saveTours(held, back.were);
        throw failure;
      });
      // A run going on gets the cycle and the camera line as they are now, as after the engineer's own change.
      if (!current.ended) await current.refreshFacts?.();
      await current.add?.({ type: "undone", ids: made.map((found) => found.id) });
      return cycleIn(saved, cycle) ?? EMPTY_MOTION;
    },

    /** Allows or denies a tool the module's run `id` asked to use. */
    permit: (module: ModuleRef, id: string, permission: string, allow: boolean) => going(module, id).permit(permission, allow),

    /** Whether the turn of chat `id` goes on, in any module, so its folder is in use. */
    goesOn: (id: string) => [...kept.chats.values()].some((chat) => chat.id === id && busy(chat)),

    /** Stops the module's run `id` at once, and with it what would go on by itself after it: the messages that wait are "Not sent yet" then. */
    stop: (module: ModuleRef, id: string): Promise<void> => {
      const current = ofModule(module);
      if (current?.id !== id || (!busy(current) && waitingNow(current).every(({ paused }) => paused))) throw new AiRunNotFoundError();
      return stopCurrent(current, "stopped");
    },

    /** Changes the line of messages that wait in the module's chat `id`. Each call is one change of it, made in the module's queue. */
    line: async (module: ModuleRef, id: string, change: LineChange): Promise<void> => {
      const current = await chatHere(module, id);
      const later = () => {
        const chat = ofModule(module);
        return chat?.id === id ? chat : undefined;
      };
      if (change.do === "hold") await hold(current, change.ids, later);
      if (change.do === "let-go") letGo(current, change.ids);
      if (change.do === "order") await putInOrder(current, change.ids);
      if (change.do === "remove") await changeMessage(current, change.id, () => undefined);
      if (change.do === "edit") {
        const { id, message } = change;
        if (!message.trim() && !waitingNow(current).some((waiting) => waiting.id === id && waiting.find)) throw new EmptyMessageError();
        await changeMessage(current, id, (waiting) => ({ ...waiting, message }));
      }
      wake();
    },

    /** Sends messages `ids` of those that wait in the module's chat `id` now, for its builder (see `sendNow`). */
    sendNow: async (held: HeldLock, id: string, ids: readonly string[], waits?: string): Promise<void> => {
      const current = await chatHere(held, id);
      const starts = await sendNow(current, ids, waits, {
        stop: async () => {
          await stopCurrent(current, "stopped");
          await current.finished;
        },
        skip: (question) => going(held, id).answer(question, null),
        reject: (change) => current.decide?.(change, false),
      });
      if (starts) await startWaiting(held, current);
    },

    /**
     * Deletes chat `id` of the module in workspace `workspaceId` from this computer, with the Claude
     * Code sessions it kept and the folder its runs worked in. Refuses while its run goes on, waits
     * until it has written everything, and stops showing it as the module's last chat. Fails with
     * `ChatNotFoundError` when there is no such chat.
     */
    async deleteChat(module: ModuleRef, workspaceId: string, id: string): Promise<void> {
      const key = moduleKey(module);
      const current = ofModule(module);
      if (current?.id === id && busy(current)) throw new AiRunGoingError();
      // Taken before anything is awaited: from here no message goes on in this chat.
      deleting.add(id);
      try {
        if (current?.id === id) {
          await current.finished;
          if (kept.chats.get(key) === current) kept.chats.delete(key);
          wake();
        }
        // Deleted, it isn't read back as the module's last chat either.
        kept.reads.set(key, Promise.resolve());
        const events = await readChat(workspaceId, module.moduleId, id).then((chat) => chat.events, () => []);
        await dropChat(workspaceId, module.moduleId, id, sessionsOf(events));
      } finally {
        deleting.delete(id);
      }
    },

    /**
     * Deletes every chat about a deleted module of workspace `workspaceId` from this computer, once its run
     * has ended: a new module may get its folder, and must not go on in them.
     */
    async forgetModule(module: ModuleRef, workspaceId: string): Promise<void> {
      const key = moduleKey(module);
      const current = ofModule(module);
      await current?.finished;
      for (const ask of asksOf(module)) {
        stopAsk(ask, "lock-lost");
        await ask.finished;
        asks.asks.delete(ask);
      }
      const chats = await listChats(workspaceId, module.moduleId);
      await Promise.all(chats.map(({ id }) => this.deleteChat(module, workspaceId, id)));
      // One that never got a file.
      if (current && kept.chats.get(key) === current) {
        kept.chats.delete(key);
        wake();
      }
    },

    /** The cycle of the module Kinora's turn is about while it goes on, else undefined. */
    cycleWorkedOn: (module: ModuleRef): string | undefined => {
      const chat = ofModule(module);
      return chat && busy(chat) ? chat.turn.cycle : undefined;
    },

    /** The module's name while Kinora works on it, in its chat or on a question of the compare page, else undefined. */
    running: (module: ModuleRef) => goingOn(module)?.moduleName,

    /** Done once the module's chat, if its turn ended, has written everything. */
    finished: async (module: ModuleRef): Promise<void> => {
      const chat = ofModule(module);
      if (chat?.ended) await chat.finished;
    },

    /** The sign of each module Kinora works on, waits in or ended in since you last looked at it. */
    signs: (): KinoraSigns => signsOf([...kept.chats.values(), ...asks.asks]),

    /** You look at the module now: how Kinora's last run there ended needs no sign any more. */
    looked: (place: Place) => looked([...kept.chats.values(), ...asks.asks], place),

    /**
     * Stops the module's run, if one goes on, such as when this computer stops building it. When that was `yours` to
     * decide, no sign says that Kinora stopped.
     */
    stopModule(module: ModuleRef, yours = false) {
      const chat = ofModule(module);
      if (chat && yours) chat.seen = true;
      void stopCurrent(chat, "lock-lost");
      for (const ask of asksOf(module)) stopAsk(ask, "lock-lost");
    },

    /** Stops every run that goes on, and waits until their usage lines are written. For when the helper quits. */
    async stopAll(): Promise<void> {
      const stopped = [...kept.chats.values()].map((chat) => stopCurrent(chat, "app-closed"));
      for (const ask of asks.asks) stopAsk(ask, "app-closed");
      await Promise.all([...stopped, ...[...kept.chats.values(), ...asks.asks].map((run) => run.finished)]);
    },

    /** Ends what runs an earlier start of the helper left. Call it once when the helper starts. */
    closeLeftovers: () => closeLeftoverRuns(new Date(clock())),
  };
}

/** The things you pointed at in a chat's messages so far, in the order you sent them. */
const refsIn = (events: readonly RunEvent[]): ChosenRef[] => events.flatMap((event) => (event.type === "turn" || event.type === "said" ? (event.refs ?? []) : []));

/** Whether Kinora works in the chat, or goes on in a moment with what waits in it. */
const busy = ({ ended, goesOn }: Current) => !ended || goesOn === true;

/**
 * What goes with the words of a message: the steps you chose, as `motion` plays them, the shots, as the camera's row has
 * them, and the things you pointed at, by their numbers. `earlier` are those of the rest of the chat: a number means one thing in all of it.
 */
async function chosenWith(held: HeldLock, { steps, shots, refs, cycle, line }: Pointed & Pick<Turn, "cycle" | "line">, motion: MotionFile | null, parts: PartBoxes | undefined, earlier: readonly ChosenRef[]): Promise<string | undefined> {
  const tour = shots && (await tourNow(held, cycle, motion, line).catch(() => undefined));
  const ofShots = tour && chosenShotsText(lineOf(tour, line), shots.map(({ shot }) => shot));
  return [chosenText(motion, steps?.map(({ id }) => id) ?? []), ofShots, chosenRefsText(earlier, refs ?? [], motion, parts)].filter(Boolean).join("\n\n") || undefined;
}

/** Chat `id` of the module a run is on. */
const chatRef = ({ workspace, module }: RunInputs, id: string) => ({ workspaceId: workspace.id, moduleId: module.id, id });

/** A model for a usage line or a proposal, left out when none is known. */
const withModel = (model: string | undefined) => (model ? { model } : {});

/** The motion of `cycle` that plays in the module now: Kinora's draft while it waits for the engineer, else the saved one. */
async function playing(held: HeldLock, cycle: string): Promise<MotionFile | null> {
  const [newest, motion] = await Promise.all([readNewestProposal(held.root, held.moduleId, cycle).catch(() => undefined), readMotion(held.root, held.moduleId, cycle).catch(() => null)]);
  return draftOf(motion, newest) ?? motion;
}

/** The cycle a turn is about: `asked`, or the module's main one. Fails with `CycleNotFoundError` once it is gone. */
async function cycleHere(held: HeldLock, asked: string | undefined): Promise<string> {
  const saved = await readCycles(held.root, held.moduleId);
  cycleIn(saved, asked);
  return asked ?? cyclesOf(saved)[0]?.id ?? FIRST_CYCLE;
}

/**
 * The module's tours as they `were`, and with Kinora's changes `made`, oldest first, taken back, each in the
 * tour it went into. `clashes` are the titles of the shots that changed since.
 */
async function toursBefore(held: HeldLock, made: readonly MadeChange[], events: readonly RunEvent[]): Promise<{ were: Tours; tours: Tours; clashes: string[] }> {
  const were = await readTours(held);
  const clashes: string[] = [];
  let tours = were;
  for (const id of new Set(made.map(tourOfChange))) {
    const tour = were.find((found) => found.id === id);
    if (!tour) throw new TourGoneError();
    const times = timing((await playing(held, tour.cycle ?? FIRST_CYCLE))?.steps ?? []);
    const own = made.filter((found) => tourOfChange(found) === id);
    const before = shotsBefore(tour.shots, own.flatMap(({ shots }) => shots), madeTour(events, id), times);
    clashes.push(...before.clashes);
    tours = changeTour(tours, id, { shots: before.shots, hides: hidesAfter(tour.hides, own.flatMap(({ hides }) => hides ?? []), true) });
  }
  return { were, tours, clashes };
}

/** A step or a group by name, for the words of a clash: what the step moves, from the motion now, or from the change when the step is gone. */
function stepName(motion: MotionFile, steps: readonly ChangedStep[], id: string): string {
  const step = motion.steps.find((found) => found.id === id) ?? steps.find((found) => found.id === id)?.before;
  const owner = step ? ownerOf(step) : id;
  return [...motion.groups, ...motion.belts].find((found) => found.id === owner)?.name ?? id;
}

/** Where turn `from` (0 is the first) starts in a chat's events. Fails with `AiRunNotFoundError` when the chat has no such turn. */
function cutOf(events: readonly RunEvent[], from: number): number {
  const cut = turnStart(events, from);
  if (cut === undefined) throw new AiRunNotFoundError(say("ai.chat.noSuchMessage"));
  return cut;
}

/** Every Claude Code session a chat's runs used, for deleting them with the chat. */
const sessionsOf = (events: readonly RunEvent[]) => [...new Set(events.flatMap((event) => (event.type === "session" ? [event.id] : [])))];

/** A chat read back from its file: ended, since nothing of it runs in this helper. */
function fromFile(key: string, { head, events }: Chat): Current {
  const last = events.findLast((event) => event.type === "turn");
  const turn = last?.type === "turn" ? last : undefined;
  return {
    id: head.id,
    key,
    moduleName: head.module.name,
    moduleMadeAt: head.moduleMadeAt,
    hint: head.hint,
    find: head.find,
    turn: { message: turn?.message ?? head.hint, find: turn?.find ?? head.find, cycle: turn?.cycle ?? FIRST_CYCLE, choice: { ...DEFAULT_RUN_CHOICE, model: turn?.model ?? head.model } },
    startedAt: head.startedAt,
    events,
    ended: true,
    memory: noMemory(),
    // From before this start of Kinemate: nothing to tell you of it any more.
    seen: true,
  };
}

/** The start of what a turn asked, on one line, for its usage line. A turn with no words that finds what moves says so. */
function askedText(turn: { message: string; find: boolean }): string {
  const words = turn.message.replace(/\s+/g, " ").trim();
  if (!words) return turn.find ? t("ai.chat.findWhatMoves") : "";
  return words.length > USAGE_ASKED_LENGTH ? `${words.slice(0, USAGE_ASKED_LENGTH - 1)}…` : words;
}

/** The way to the AI Settings says to use, as its adapter found it. */
export async function yourConnection(): Promise<Connection> {
  const { provider } = await loadSettings();
  if (!provider) throw new AiNotSetUpError();
  return connectionOf(provider.kind);
}

/** One way to the AI, chosen or not, as its adapter found it. */
export async function connectionOf(kind: ProviderKind): Promise<Connection> {
  // A keychain that can't be read stops the run: it never goes on with the program's own sign-in instead of your key.
  const found = await inKeychain(() => adapterFor(kind).connect());
  if ("missing" in found) throw new ClaudeCodeMissingError(asIs(found.missing));
  return found;
}

/** A recorded run starts no program: it only says which one the real run went on. */
const RECORDED: Setup = { connection: { kind: "claude-code", program: "" }, python: "" };

/** The recorded run of the sample the guide goes on with, about the STEP file with this SHA-256. */
async function guideRecording(sha256: string): Promise<Recording> {
  const { guide } = await loadSettings();
  const recording = guide?.sample && (await recordingOf(guide.sample, sha256));
  if (!recording) throw new KinemateError("NOT_FOUND", say("errors.noRecording"));
  return recording;
}

/** The way to the AI, and the Python of the Kinemate folder for the tool box. */
export async function yourSetup(): Promise<Setup> {
  return { connection: await yourConnection(), python: await findPython() };
}

const KEY = Symbol.for("kinemate.ai-runs.kept");

/** The runs made by this copy of the file. */
let made: Runs | undefined;

/** The AI runs of this helper process. What they keep lives on globalThis, like the builders' locks (see `helperBuilders`). */
export function helperRuns(): Runs {
  if (made) return made;
  const store = globalThis as { [KEY]?: Partial<RunsKept> };
  // What an older copy of this file kept may lack the newer lists.
  const kept: RunsKept = { chats: new Map(), reads: new Map(), waiting: new Set(), ...store[KEY] };
  store[KEY] = kept;
  made = createRuns({ kept, asks: keptAsks(), inTurn: (module, work) => helperBuilders().inTurn(module, work) });
  return made;
}
