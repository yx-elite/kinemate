import type { Secret } from "./keychain.ts";
import type { MessageWay, Offer } from "./messages.ts";
import type { AiModel, CheckResult, CheckStep, PlanUsage, Proposal, ProviderKind, ProviderStatus, RunEffort, RunEnd, RunEvent, SessionTotal, Tokens, ToolboxChange, ToolboxReply } from "@kinemate/schema";

/**
 * What one way to the AI can do. The helper and the page read these, never the provider's name,
 * so a new provider only has to say what it can do.
 */
export type Capabilities = {
  /** It stops before a tool and asks the engineer first, so Ask first works. */
  permissionPrompts: boolean;
  /** It tells a plan's usage limit while it runs, and can read the plan between runs. */
  planLimit: boolean;
  /** A chat's next turn goes on from the same session, so Kinora remembers what it looked at. */
  resume: boolean;
  /** Kinora can search and read the web. */
  webSearch: boolean;
  /** It says what a run really cost at the end. Without it the cost stays Kinemate's estimate. */
  exactCost: boolean;
  /** Each run is paid for as it goes, such as with an API key, so the spending limit in Settings › AI applies. A plan has its own limits. */
  paysPerRun: boolean;
  /** How a message the engineer writes while Kinora works reaches her. */
  messages: MessageWay;
};

/** What a way to the AI can do with an API key instead of a sign-in: every run is paid for as it goes, and there is no plan. */
export function withKey(capabilities: Capabilities): Capabilities {
  return { ...capabilities, paysPerRun: true, planLimit: false };
}

/** What every run needs, whatever the provider. Each adapter adds its own part, such as Claude Code's program. */
export type RunSettings = {
  /** The Python that runs the tool box: the worker's, in `.venv`. */
  python: string;
  /** The run folder on this computer, which already holds the tool box's request.json. */
  folder: string;
  /** The run's first message: the timeline now and what the engineer sent, from `turnMessage`. */
  message: string;
  /**
   * The folder the program works in. A program may keep its sessions by folder, so a chat gives
   * every turn the same one. Without it, an empty folder inside the run folder.
   */
  work?: string;
  /** The chat's session, which this run goes on from, so Kinora remembers what it looked at and why. */
  resume?: string;
  /** What that session cost so far, as the program last said: it may count a resumed session's earlier turns too. */
  before?: SessionTotal;
  /**
   * The first message when the session can't go on, such as when its file is gone: the chat so far
   * as text, so a new session starts from it. Without it, `message`.
   */
  fresh?: string;
  model: string;
  /** How hard the model thinks, such as "high". Without one, the model's own default. */
  effort?: RunEffort;
  /** Asks the engineer before every tool use, the tool box's too, or before the web's only ("web"). Without it both run at once. */
  ask?: boolean | "web";
  /** What the AI is told it is and does, in place of Kinora's instructions for a chat. */
  instructions?: string;
  /** Where a run stops, in US dollars. Without it a run never stops for its cost: a plan has its own limits. */
  spendingLimitUsd?: number;
  /** How long Kinora may go without doing anything before the run stops (`time-limit`). Time it waits for you doesn't count. */
  quietLimitMs: number;
  onEvent: (event: RunEvent) => void;
  /**
   * Hears when Kinora starts to write motion to hand in, and when that is over: no event comes meanwhile, and it can
   * take minutes. Only for a program that says what it writes, such as Claude Code.
   */
  onWriting?: (writing: boolean) => void;
  /**
   * Saves a proposal the moment the tool box took it, and gives its id, such as "p001", for the
   * "proposal" event. Undefined saves nothing. The run ends only after it is done.
   */
  onProposal?: (proposal: Proposal) => Promise<string | undefined>;
  /**
   * Takes a change the tool box hands in to the saved motion, by its id such as "c3": shows it,
   * waits for the engineer when they ask first, makes it, and gives the answer the tool box gets
   * ("Accept", "Reject", or words that say why it couldn't be made), or null for no answer in time.
   * A change that went in may come with `check`, what holds what after it, which the tool box hands
   * on to Kinora. The run's quiet clock stands still while it waits. `ended` aborts the moment the
   * run is told to end, before its end event: from then on the change must not be made. Without it,
   * every change is refused.
   */
  onChange?: (id: string, change: ToolboxChange, ended: AbortSignal) => Promise<string | null | { answer: string; check?: string }>;
  /**
   * Takes the answer to the one question the run was given (`asks` in request.json), and gives what the
   * tool box tells the AI: that it is taken, or what to put right. Without it, every one is refused.
   */
  onReply?: (reply: ToolboxReply) => Promise<string>;
  /** Hears that the AI got message `id`, one of those `offer` gave the run. Once for each, and before the end event. */
  onRead?: (id: string) => void;
};

export type EndEvent = Extract<RunEvent, { type: "end" }>;

export type Run = {
  /** The end event, once the run ended and the program and the tool box are gone. */
  ended: Promise<EndEvent>;
  /** Ends the run at once: "stopped", "lock-lost" when the builder lock went, or "app-closed" when Kinemate quits. */
  stop(end?: Extract<RunEnd, "stopped" | "lock-lost" | "app-closed">): void;
  /** Answers a question the tool box asked. Null tells Kinora to go with its best evidence. False when Kinora had gone on without an answer: the time for it was up. */
  answer(id: string, answer: string | null): Promise<boolean>;
  /** Allows or denies a tool Kinora asked to use. */
  permit(id: string, allow: boolean): void;
  /** How a message the engineer writes now reaches Kinora. */
  messages: MessageWay;
  /**
   * Makes these the messages that wait for Kinora, in this order, in place of the ones offered before. Gives the ids of those
   * on their way to her already, which can't be changed any more: `onRead` tells of each. One it never tells of, such as when
   * the run ends first, she didn't get. In a run that is ending it waits for the end, so then all is told: nothing waits in it
   * any more, and nothing ever does in one that takes none.
   */
  offer(messages: readonly Offer[]): Promise<string[]>;
  /** The program's process number, once it runs. */
  pid(): number | undefined;
  /** The tokens so far, by model, such as "claude-opus-5-5". */
  models(): Record<string, Tokens>;
};

/** How a turn ended, as the program said. */
export type Ending = { end: RunEnd; message?: string; log?: string[] };

/**
 * One way to the AI, such as your own Claude Code. Every provider implements this shape; the rest
 * of Kinemate only talks to it. `C` is what it needs to reach its program, found by `connect`: only
 * the adapter itself reads it.
 */
export type Adapter<C> = {
  /** The way it serves, as settings.json names it. */
  kind: ProviderKind;
  capabilities: Capabilities;
  /**
   * What it can do with one connection, when that depends on how it reaches the AI, such as Codex on
   * a ChatGPT plan or on an API key. Without it, `capabilities`.
   */
  capabilitiesFor?(connection: C): Capabilities;
  /**
   * The keychain entry of the API key its AI takes, when it takes one, such as Claude Code's Anthropic
   * key for both its ways. A key typed on the screen is saved there once it answered the test
   * question, and Remove key deletes it.
   */
  keySecret?: Secret;
  /** Its setup ticks, in the order they run. */
  checks: readonly CheckStep[];
  /** Runs one tick. It may throw: `runCheck` turns that into a failed tick. */
  check(step: CheckStep, input: { apiKey?: string }): Promise<CheckResult>;
  /** The quiet status for the AI button: ready, or the first problem. It never asks the AI anything. */
  status(): Promise<Exclude<ProviderStatus, { state: "not-chosen" }>>;
  /** Finds what a run needs, such as the program and a saved key, or says in words what is missing. */
  connect(): Promise<C | { missing: string }>;
  /** The models it offers, each with the efforts it takes. Costs nothing. */
  listModels(connection: C): Promise<AiModel[]>;
  /** Starts one turn of a chat. The shared run machinery does the rest (`startRunWith`). */
  startRun(settings: RunSettings, connection: C): Promise<Run>;
  /** Deletes a chat's session once the chat is deleted. A session that is already gone is fine. */
  forgetSession(id: string, folder: string): Promise<void>;
  /**
   * The plan, its limits and the account, without asking the AI anything. Only with
   * `capabilities.planLimit`. Null when there is no plan to read, such as with an API key.
   */
  readPlan?(connection: C): Promise<PlanUsage | null>;
};
