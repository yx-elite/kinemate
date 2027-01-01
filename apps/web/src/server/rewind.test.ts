import { randomUUID } from "node:crypto";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import type { EndEvent, Run, RunSettings } from "@kinemate/ai";
import { TWO_PART_PROPOSAL } from "@kinemate/ai/testing";
import { draftOf, NO_COST, Proposal, type RunEvent, type SentLine, shownEvents, ToolboxChange, type Tours, type TourShot } from "@kinemate/schema";
import {
  acceptProposal,
  changeCycleList,
  changeLook,
  changeMotion,
  CycleNotFoundError,
  type HeldLock,
  importStep,
  LockLostError,
  listChats,
  listVersions,
  modulePaths,
  ModuleSwitchedError,
  readChat,
  readCycles,
  readMachine,
  readLook,
  readMotion,
  readNewestProposal,
  releaseLock,
  savePlacement,
  saveSettings,
  switchMark,
  takeLock,
  updateRevision,
  waitingProposals,
} from "@kinemate/workspace";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chatOf } from "@/components/motion/chat-items";
import { createRuns, type Runs } from "./ai-runs";
import { createBuilders, NotBuildingError } from "./builders";
import { NoCheckpointError, OtherStepFileError, RewindGoneError } from "./rewind";
import { cyclesIn, saveThreeCycles } from "../../../../packages/workspace/test/three-cycles";
import { endLine, fakeClaude, makeLine } from "./run-test-line";

/** What a rewind did on the disk, in order, and whether the disk is too full to share the machines a chat kept. */
const disk = vi.hoisted(() => ({ order: [] as string[], full: false, cantFlush: false }));
vi.mock("@kinemate/workspace", async (original) => {
  const real = await original<typeof import("@kinemate/workspace")>();
  return {
    ...real,
    continueChat: (...chat: Parameters<typeof real.continueChat>): ReturnType<typeof real.continueChat> => {
      const file = real.continueChat(...chat);
      return {
        add: async (event, options) => {
          await file.add(event, options);
          if (disk.cantFlush && options?.flush) throw new Error("no flush");
          disk.order.push(options?.flush ? `${event.type}, on the disk` : event.type);
        },
      };
    },
    switchToCheckpoint: (...how: Parameters<typeof real.switchToCheckpoint>) => {
      disk.order.push("switch");
      return real.switchToCheckpoint(...how);
    },
    shareCheckpoints: async (...chats: Parameters<typeof real.shareCheckpoints>) => {
      if (disk.full) throw new Error("full");
      return real.shareCheckpoints(...chats);
    },
  };
});

const PROPOSAL = Proposal.parse(TWO_PART_PROPOSAL);
/** How long a wait for a run or the chat's file may take: `vi.waitFor` gives up after 1 s, and a slow disk alone makes a turn take longer. */
const SLOW_DISK = { timeout: 10_000 };
let scratch: string;
let root: string;
let workspace: string;
let held: HeldLock;
let runs: Runs;
/** What each run started from: its first message, and the session it resumed. */
let asked: Pick<RunSettings, "message" | "resume">[];
/** What Kinora does in the next turn. */
let will: Does;
const infeed = () => ({ root, moduleId: "infeed" });
const helper = (more: Parameters<typeof createRuns>[0] = {}) => createRuns({ setup: fakeClaude, forget: async () => {}, launch: played, lockCheckEvery: 50, ...more });

/** What Kinora does in one turn, step by step: she says something, hands in a proposal, sets how long the first step takes, changes a shot of the open tour, or goes on until she is stopped. */
type Does = ({ say: string } | { finds: Proposal } | { time: number } | { shot: TourShot } | { hang: true })[];

/** A run that plays what Kinora `will` do in this process: the tests of `ai-runs.ts` start real programs. */
async function played(settings: RunSettings): Promise<Run> {
  const does = will;
  asked.push({ message: settings.message, resume: settings.resume });
  const stopping = new AbortController();
  const stopped = new Promise<void>((resolve) => stopping.signal.addEventListener("abort", () => resolve()));
  settings.onEvent({ type: "session", id: settings.resume ?? `session-${asked.length}` });
  const play = async (): Promise<EndEvent> => {
    for (const [at, step] of does.entries()) {
      if (stopping.signal.aborted) break;
      if ("say" in step) settings.onEvent({ type: "text", text: step.say });
      if ("finds" in step) settings.onEvent({ type: "proposal", proposal: (await settings.onProposal!(step.finds))! });
      if ("time" in step) await Promise.race([stopped, settings.onChange!(`c${at + 1}`, ToolboxChange.parse({ format: 1, why: "Quick.", steps: [{ id: "s1", step: { ...PROPOSAL.cycle[0], time: step.time } }] }), stopping.signal)]);
      if ("shot" in step) await settings.onChange!(`c${at + 1}`, ToolboxChange.parse({ format: 1, why: "Longer.", shots: [{ id: step.shot.id, shot: step.shot }] }), stopping.signal);
      if ("hang" in step) await stopped;
    }
    const end: EndEvent = { type: "end", end: stopping.signal.aborted ? "stopped" : "done", seconds: 1, ...NO_COST };
    settings.onEvent(end);
    return end;
  };
  // Like a program: it starts once the run is known.
  return { ended: Promise.resolve().then(play), stop: () => stopping.abort(), answer: async () => true, permit: () => {}, messages: "next-turn", offer: async () => [], pid: () => undefined, models: () => ({}) };
}

beforeEach(async () => {
  scratch = await mkdtemp(path.join(os.tmpdir(), "km-rewind-"));
  ({ root, workspace, held } = await makeLine(scratch));
  [runs, asked] = [helper(), []];
  await saveSettings({ askBeforeChange: false });
});

afterEach(() => endLine(scratch, runs));

const finds = { finds: PROPOSAL };

/** Sends `words` in the chat `chat`, or a new one, and gives its id. Kinora goes on until its turn ends, or until `until` happened. */
async function send(words: string, does: Does, chat?: string, until: (event: RunEvent) => boolean = (event) => event.type === "end", cycle?: string, line?: SentLine): Promise<string> {
  will = does;
  const { id } = await runs.start(held, words, undefined, { chat, cycle, line, find: false });
  const start = (await events()).findLastIndex((event) => event.type === "turn");
  await vi.waitFor(async () => expect((await events()).slice(start).some(until)).toBe(true), SLOW_DISK);
  await runs.finished(infeed());
  return id;
}

/** A chat whose proposal you accepted, in a module that has three cycles since: its motion.json `file`, and each cycle as it is in there. */
async function inThreeCycles() {
  const id = await send("what moves?", [finds]);
  await acceptProposal(held, "p001");
  const file = modulePaths(root, "infeed").motion;
  await saveThreeCycles(file);
  const was = await cyclesIn(file);
  return { id, file, was };
}

/** Everything that happened in the chat the module shows. */
const events = async () => (await runs.news(infeed())).events;
/** What the chat shows, in short: what was sent, and each rewind's line. */
const talk = async () => shownEvents(await events()).flatMap((event) => (event.type === "turn" ? [event.message] : event.type === "rewound" ? ["— rewound"] : []));
const machine = () => readMachine(modulePaths(root, "infeed"));
const time = async () => (await readMotion(root, "infeed"))?.steps[0]?.time;
/** You set how long the first step takes, by hand. */
const setTime = async (seconds: number) => changeMotion(held, [{ change: "step", step: { ...(await readMotion(root, "infeed"))!.steps[0]!, time: seconds, by: "you" } }]);
const back = (id: string, turn: number, keepsChat = false) => runs.rewind(held, workspace, id, { turn, keepsChat });
const undo = async (id: string) => runs.rewind(held, workspace, id, { undo: (await events()).findLast((event) => event.type === "rewound")!.id });
const look = (id: string, turn: number) => runs.rewindLook(infeed(), workspace, id, turn);
const waits = async () => draftOf(await readMotion(root, "infeed"), await readNewestProposal(root, "infeed")) !== null;

/** Kinora's changes the chat shows, and whether each says it is undone. */
const undone = (all: RunEvent[]) => Object.fromEntries(chatOf(all).items.flatMap((item) => (item.kind === "change" ? [[item.id, item.undone === true]] : [])));

/** A chat of three messages: Kinora finds what moves, which you accept; makes it 0.2 s; then 0.1 s. */
async function threeTurns(): Promise<string> {
  const id = await send("what moves?", [finds]);
  await acceptProposal(held, "p001");
  await send("faster", [{ time: 0.2 }], id);
  await send("faster still", [{ time: 0.1 }], id);
  expect(await time()).toBe(0.1);
  return id;
}

describe("rewinding everything", () => {
  it("brings the machine and the chat back to just before a message, also what you changed by hand after it, and Undo brings all of it back", async () => {
    const id = await threeTurns();
    await setTime(0.7);
    await savePlacement(held, { format: 1, up: "y" });
    await changeLook(held, (was) => ({ ...was, style: { visual: "outline" } }));
    const now = await machine();
    expect(await look(id, 1)).toEqual({ otherFile: false, changed: true, edits: 3 });

    await back(id, 1);
    expect(await time()).toBe(0.3);
    expect(await machine()).toMatchObject({ look: { format: 1 }, placement: { format: 1 } });
    expect((await machine()).look.style).toBeUndefined();
    expect(await talk()).toEqual(["what moves?", "— rewound"]);
    // No version for a rewind.
    expect(await listVersions(root, "infeed")).toEqual([]);

    // Kinemate starts again, and Undo still has it all.
    runs = helper();
    expect(await talk()).toEqual(["what moves?", "— rewound"]);
    await undo(id);
    expect(await machine()).toEqual(now);
    expect(await talk()).toEqual(["what moves?", "faster", "faster still"]);
    expect(await listVersions(root, "infeed")).toEqual([]);
    await expect(runs.rewind(held, workspace, id, { undo: "none" })).rejects.toBeInstanceOf(RewindGoneError);
  });

  it.each(["c1", "c2", "c3"])("changes only the cycle a message is about, and the others are the same to the byte, also once it is all taken back: %s", async (cycle) => {
    const { id, file, was } = await inThreeCycles();
    const others = async () => ({ ...(await cyclesIn(file)), [cycle]: was[cycle] });
    const about = (words: string, does: Does) => send(words, does, id, undefined, cycle);
    await about("faster", [{ time: 0.2 }]);
    expect([(await readMotion(root, "infeed", cycle))!.steps[0]!.time, await others()]).toEqual([0.2, was]);
    await runs.undo(held, workspace, id);
    expect(await cyclesIn(file)).toEqual(was);
    await about("faster again", [{ time: 0.1 }]);
    const now = await cyclesIn(file);
    await back(id, 1);
    expect(await cyclesIn(file)).toEqual(was);
    await undo(id);
    expect(await cyclesIn(file)).toEqual(now);
    expect(await others()).toEqual(was);
  });

  it("changes only the tours of the cycle a message is about, and takes that back", async () => {
    const { id } = await inThreeCycles();
    const shot = (seconds: number): TourShot => ({ id: "s1", title: "All", from: [0, -1, 0], move: "hold", seconds, at: 0 });
    const tours: Tours = [{ id: "film", shots: [shot(4)] }, { id: "bad", cycle: "c2", shots: [shot(4)] }];
    await changeLook(held, (look) => ({ ...look, tours }));
    const line = { tour: { id: "bad", name: "Bad parts" }, shots: [], shown: {} };
    await send("longer", [{ shot: shot(6) }], id, undefined, "c2", line);
    expect((await readLook(root, "infeed")).tours).toEqual([tours[0], { ...tours[1], shots: [shot(6)] }]);
    await runs.undo(held, workspace, id);
    expect((await readLook(root, "infeed")).tours).toEqual(tours);
  });

  it("takes back what Kinora changed in two cycles together, and is refused once one of them is gone", async () => {
    const { id, file, was } = await inThreeCycles();
    await send("faster", [{ time: 0.2 }], id);
    await send("here too", [{ time: 0.1 }], id, undefined, "c2");
    expect((await runs.undo(held, workspace, id, undefined, "c2")).target).toBe(30);
    expect(await cyclesIn(file)).toEqual(was);
    await send("once more", [{ time: 0.1 }], id, undefined, "c2");
    await changeCycleList(held, [{ change: "remove", id: "c2" }]);
    await expect(runs.undo(held, workspace, id)).rejects.toThrow(CycleNotFoundError);
    await expect(runs.start(held, "slower", undefined, { chat: id, find: false, cycle: "c2" })).rejects.toThrow(CycleNotFoundError);
    expect(await cyclesIn(file)).toMatchObject({ c1: was.c1, c3: was.c3 });
  });

  it("keeps a draft waiting in one cycle while another one gets and loses its own", async () => {
    const id = await send("what moves?", [finds]);
    await acceptProposal(held, "p001");
    await saveThreeCycles(modulePaths(root, "infeed").motion);
    const waiting = async () => (await waitingProposals(root, "infeed", await readCycles(root, "infeed"))).map((proposal) => [proposal.cycle, proposal.copyOf ?? proposal.id]);
    await send("again", [finds], id);
    await send("and the reject cycle", [finds], id, undefined, "c2");
    expect(asked.at(-1)!.message).toContain('This machine has 3 cycles. The engineer has "Reject" open');
    expect(await waiting()).toEqual([[undefined, "p002"], ["c2", "p003"]]);
    // Her step tools change the motion of a cycle only while no draft waits there.
    await send("faster", [{ time: 0.1 }], id, undefined, "c3");
    expect((await readMotion(root, "infeed", "c3"))!.steps[0]!.time).toBe(0.1);
    await back(id, 2);
    expect(await waiting()).toEqual([[undefined, "p002"]]);
    await undo(id);
    expect(await waiting()).toEqual([[undefined, "p002"], ["c2", "p003"]]);
  });

  it("says which cycle Kinora works on", async () => {
    const id = await send("what moves?", [finds]);
    await acceptProposal(held, "p001");
    await saveThreeCycles(modulePaths(root, "infeed").motion);
    await send("look", [{ say: "Looking." }, { hang: true }], id, (event) => event.type === "text", "c3");
    expect(runs.cycleWorkedOn(infeed())).toBe("c3");
    runs.stop(infeed(), id);
    await vi.waitFor(() => expect(runs.cycleWorkedOn(infeed())).toBeUndefined(), SLOW_DISK);
  });

  it("goes back over Accept all: the motion is gone, and what Kinora handed in after the message waits no more", async () => {
    const id = await threeTurns();
    await back(id, 0);
    expect(await readMotion(root, "infeed")).toBeNull();
    expect(await waits()).toBe(false);
    expect(await talk()).toEqual(["— rewound"]);
  });

  it("lets the draft that waited as the message was sent wait again, and Undo the one from after it", async () => {
    const id = await send("what moves?", [finds]);
    await send("again, slower", [{ finds: { ...PROPOSAL, cycle: PROPOSAL.cycle.map((step) => ({ ...step, time: 6 })) } }], id);
    const waiting = async () => draftOf(await readMotion(root, "infeed"), await readNewestProposal(root, "infeed"))?.steps[0]?.time;
    expect(await waiting()).toBe(6);
    await back(id, 1);
    expect(await waiting()).toBe(PROPOSAL.cycle[0]!.time);
    await undo(id);
    expect(await waiting()).toBe(6);
  });

  it("goes on from there with the next message in the same chat, whose Undo stays in reach, also after Kinemate starts again", async () => {
    const id = await threeTurns();
    await back(id, 1);
    expect(await send("slower", [{ time: 0.9 }], id)).toBe(id);
    expect(await talk()).toEqual(["what moves?", "— rewound", "slower"]);
    expect(await time()).toBe(0.9);
    // Kinora starts anew and knows nothing of what went.
    const { message, resume } = asked.at(-1)!;
    expect(resume).toBeUndefined();
    expect(message).toContain("what moves?");
    expect(message).not.toContain("faster");
    // From then on she remembers this one, and never the turns that went.
    await send("and now?", [{ say: "Hm." }], id);
    expect(asked.at(-1)!.resume).toBe(`session-${asked.length - 1}`);
    expect(await look(id, 0)).toMatchObject({ changed: true });

    runs = helper();
    expect((await runs.news(infeed())).run?.id).toBe(id);
    expect(await talk()).toEqual(["what moves?", "— rewound", "slower", "and now?"]);
    expect(await listChats(workspace, "infeed")).toEqual([expect.objectContaining({ id, hint: "what moves?", rewinds: true })]);

    await undo(id);
    expect(await time()).toBe(0.1);
    expect(await talk()).toEqual(["what moves?", "faster", "faster still", "slower", "and now?"]);
    // What you made since the rewind isn't lost either: the Undo saved it first.
    expect(await listVersions(root, "infeed")).toEqual([expect.objectContaining({ id: "v001", note: "Before undoing a rewind" })]);
    expect((await listChats(workspace, "infeed"))[0]).not.toHaveProperty("rewinds");
    // No session of Kinora's knows all of it, so she is told.
    await send("so?", [{ say: "Hm." }], id);
    expect(asked.at(-1)!.resume).toBeUndefined();
    expect(asked.at(-1)!.message).toContain("faster still");
  });

  it("goes on with what Kinora remembers when it is undone at once", async () => {
    const id = await threeTurns();
    await back(id, 1);
    await undo(id);
    await send("why?", [{ say: "Hm." }], id);
    expect(asked.at(-1)!.resume).toBe("session-1");
  });

  it("names the chat in the history by its new first message after a rewind to the first one", async () => {
    const id = await threeTurns();
    await back(id, 0);
    expect(await send("the rod turns", [{ say: "Yes." }], id)).toBe(id);
    expect(await talk()).toEqual(["— rewound", "the rod turns"]);
    expect((await listChats(workspace, "infeed")).map(({ hint }) => hint)).toEqual(["the rod turns"]);
  });
});

describe("an edited message after a rewind", () => {
  /** Sends the message of turn `from` of chat `id` again with other words, and gives the id of the chat that goes on. */
  const edit = async (id: string, from: number, words: string) => {
    will = [{ say: "x" }];
    const next = await runs.start(held, words, undefined, { chat: id, find: false, from });
    await vi.waitFor(async () => expect((await events()).at(-1)?.type).toBe("end"), SLOW_DISK);
    await runs.finished(infeed());
    return next.id;
  };

  it("takes the rewind along, so one chat stays, and its Undo still brings all of it back", async () => {
    const id = await threeTurns();
    await setTime(0.7);
    await back(id, 2);
    const edited = await edit(id, 1, "a bit faster");
    expect(await talk()).toEqual(["what moves?", "— rewound", "a bit faster"]);
    expect(asked.at(-1)!.resume).toBeUndefined();
    expect(asked.at(-1)!.message).toContain("what moves?");
    expect(asked.at(-1)!.message).not.toContain('"faster"');
    expect((await listChats(workspace, "infeed")).map((chat) => chat.id)).toEqual([edited]);

    runs = helper();
    expect((await runs.news(infeed())).run?.id).toBe(edited);
    await undo(edited);
    expect(await time()).toBe(0.7);
    expect(await talk()).toEqual(["what moves?", "faster", "faster still", "a bit faster"]);
  });

  it("shows Kinora's changes as made again after that Undo, and lets you undo them", async () => {
    const id = await threeTurns();
    await back(id, 1, true);
    await send("why?", [{ say: "Hm." }], id);
    const edited = await edit(id, 3, "why now?");
    await undo(edited);
    expect(await time()).toBe(0.1);
    expect(undone(await events())).toEqual({ "2.c1": false, "3.c1": false });
    await runs.undo(held, workspace, edited, "3.c1");
    expect(await time()).toBe(0.2);
  });

  it("leaves the chat it would take the place of when the machines it kept can't be shared", async () => {
    const id = await threeTurns();
    await setTime(0.7);
    await back(id, 1, true);
    disk.full = true;
    await expect(edit(id, 1, "why now?")).rejects.toThrow("full").finally(() => (disk.full = false));
    expect((await listChats(workspace, "infeed")).map((chat) => chat.id)).toEqual([id]);
    await undo(id);
    expect(await time()).toBe(0.7);
  });
});

describe("rewinding with the chat kept", () => {
  it("shows a change you had undone after the message as made again, and lets you undo it", async () => {
    const id = await threeTurns();
    await runs.undo(held, workspace, id, "3.c1");
    await send("why?", [{ say: "Hm." }], id);
    await runs.undo(held, workspace, id, "2.c1");
    expect(await time()).toBe(0.3);
    await back(id, 3, true);
    expect(await time()).toBe(0.2);
    expect(undone(await events())).toEqual({ "2.c1": false, "3.c1": true });
    await runs.undo(held, workspace, id, "2.c1");
    expect(await time()).toBe(0.3);
  });

  it("lets a draft of Kinora's handed in since wait on after its Undo, which saves the rest as a version", async () => {
    const id = await send("what moves?", [{ say: "?" }]);
    await send("why?", [{ say: "Hm." }], id);
    await savePlacement(held, { format: 1, up: "y" });
    await back(id, 1, true);
    await send("find it", [finds], id);
    expect(await waits()).toBe(true);
    await undo(id);
    expect((await machine()).placement.up).toBe("y");
    expect(await waits()).toBe(true);
    await acceptProposal(held, (await readNewestProposal(root, "infeed"))!.id);
    expect(await time()).toBe(PROPOSAL.cycle[0]!.time);
  });

  it("puts back only the machine, shows the changes as undone, and tells Kinora with the next message", async () => {
    const id = await threeTurns();
    await back(id, 1, true);
    expect(await time()).toBe(0.3);
    expect(await talk()).toEqual(["what moves?", "faster", "faster still", "— rewound"]);
    expect(shownEvents(await events())).toContainEqual({ type: "undone", ids: ["2.c1", "3.c1"] });
    await expect(runs.undo(held, workspace, id)).rejects.toThrow("no change of Kinora's left to undo");

    expect(await send("why?", [{ say: "Hm." }], id)).toBe(id);
    const { message, resume } = asked.at(-1)!;
    expect(resume).toBe("session-1");
    expect(message).toContain('rewound the machine to how it was just before they sent "faster"');
    // Told once.
    await send("and now?", [{ say: "Hm." }], id);
    expect(asked.at(-1)!.message).not.toContain("rewound the machine");

    // Undo still works after more messages, and Kinora hears of it.
    await undo(id);
    expect(await time()).toBe(0.1);
    expect(await talk()).toEqual(["what moves?", "faster", "faster still", "why?", "and now?"]);
    await send("so?", [{ say: "Hm." }], id);
    expect(asked.at(-1)!.message).toContain("took back their rewind");
  });

  it("leaves a change from before the message one you can undo", async () => {
    const id = await threeTurns();
    await back(id, 2, true);
    expect(await time()).toBe(0.2);
    await runs.undo(held, workspace, id, "2.c1");
    expect(await time()).toBe(0.3);
  });
});

describe("a rewind that fails halfway", () => {
  /** Nothing can take the place of current.json meanwhile. */
  const withNoSwitch = async (work: () => Promise<unknown>) => {
    const { current } = modulePaths(root, "infeed");
    const was = await readFile(current).catch(() => undefined);
    await rm(current, { force: true });
    await mkdir(path.join(current, "in-the-way"), { recursive: true });
    await work().finally(async () => {
      await rm(current, { recursive: true });
      if (was) await writeFile(current, was);
    });
  };

  it("changes nothing: not the machine, not the chat and not the draft that waits", async () => {
    const id = await send("what moves?", [finds]);
    await send("again", [{ finds: { ...PROPOSAL, cycle: PROPOSAL.cycle.map((step) => ({ ...step, time: 6 })) } }], id);
    await withNoSwitch(() => expect(back(id, 1)).rejects.toThrow());
    expect(await talk()).toEqual(["what moves?", "again"]);
    expect((await readNewestProposal(root, "infeed"))?.id).toBe("p002");
    expect(await waits()).toBe(true);
    runs = helper();
    expect(await talk()).toEqual(["what moves?", "again"]);
  });

  it("leaves the chat and the machine as one after a crash before the switch, and works when you try again", async () => {
    const id = await threeTurns();
    const { current } = modulePaths(root, "infeed");
    const folder = path.dirname(current);
    await cp(folder, path.join(scratch, "before"), { recursive: true });
    await back(id, 1);
    // As if Kinemate had closed after the chat's line and before the switch.
    await rm(folder, { recursive: true });
    await cp(path.join(scratch, "before"), folder, { recursive: true });
    runs = helper();
    expect(await talk()).toEqual(["what moves?", "faster", "faster still"]);
    expect(await time()).toBe(0.1);
    // The file says it too, so a later switch changes nothing about it.
    await vi.waitFor(async () => expect((await readChat(workspace, "infeed", id)).events.at(-1)?.type).toBe("rewind-failed"), SLOW_DISK);
    await runs.undo(held, workspace, id, "3.c1");
    await back(id, 1);
    await undo(id);
    expect(await time()).toBe(0.2);
    expect(await talk()).toEqual(["what moves?", "faster", "faster still"]);
  });

  it("counts for nothing when the disk can't say that it kept the chat's line, also after a later rewind and a restart", async () => {
    const id = await threeTurns();
    disk.cantFlush = true;
    await expect(back(id, 1)).rejects.toThrow("no flush").finally(() => (disk.cantFlush = false));
    expect(await time()).toBe(0.1);
    expect(await talk()).toEqual(["what moves?", "faster", "faster still"]);
    await back(id, 2);
    runs = helper();
    expect(await talk()).toEqual(["what moves?", "faster", "— rewound"]);
    await undo(id);
    expect(await talk()).toEqual(["what moves?", "faster", "faster still"]);
  });

  it("puts the line on the disk before the machine changes", async () => {
    const id = await threeTurns();
    disk.order = [];
    await back(id, 1);
    await undo(id);
    expect(disk.order).toEqual(["rewound, on the disk", "switch", "rewind-undone, on the disk", "switch"]);
  });
});

describe("a rewind while Kinora works", () => {
  it("stops her first, and nothing she does after it reaches the machine", async () => {
    const id = await threeTurns();
    await send("slower", [{ time: 0.9 }, { say: "And on." }, { hang: true }], id, (event) => event.type === "text");
    expect(await time()).toBe(0.9);
    await back(id, 1);
    expect(await time()).toBe(0.3);
    const all = await events();
    expect(all.slice(-2)).toMatchObject([{ type: "end", end: "stopped" }, { type: "rewound" }]);
    expect((await runs.news(infeed())).run?.ended).toBe(true);
    expect((await readChat(workspace, "infeed", id)).events).toEqual(JSON.parse(JSON.stringify(all)));
  });

  it("makes no change of hers that waits its turn behind the rewind", async () => {
    const id = await threeTurns();
    let free: () => void = () => {};
    const turn = new Promise<void>((resolve) => (free = resolve));
    const waiting = vi.fn();
    await runs.stopAll();
    runs = helper({ inTurn: async (_, work) => { waiting(); await turn; return work(); } });
    void send("slower", [{ time: 0.9 }, { hang: true }], id).catch(() => {});
    await vi.waitFor(() => expect(waiting).toHaveBeenCalled(), SLOW_DISK);
    await back(id, 1);
    free();
    await vi.waitFor(async () => expect((await runs.news(infeed())).run?.ended).toBe(true), SLOW_DISK);
    expect(await time()).toBe(0.3);
    expect(await talk()).toEqual(["what moves?", "— rewound"]);
  });

  it("refuses a save a page made on the machine from before the rewind", async () => {
    const id = await threeTurns();
    const madeOn = await switchMark(root, "infeed");
    await back(id, 1);
    await expect(savePlacement(held, { format: 1, up: "y" }, madeOn)).rejects.toBeInstanceOf(ModuleSwitchedError);
  });
});

describe("a rewind that can't be", () => {
  it("is refused once the module is on another STEP file, and changes nothing", async () => {
    const id = await threeTurns();
    const { revision } = await importStep(held, { name: "next.stp", body: Readable.from([Buffer.from("ISO-10303-21;\r\n/* next */\r\nEND-ISO-10303-21;\r\n")]) }, undefined, { waits: true });
    await updateRevision(held, revision.id, (was) => was);
    const now = await machine();
    expect(await look(id, 1)).toEqual({ otherFile: true });
    await expect(back(id, 1)).rejects.toBeInstanceOf(OtherStepFileError);
    expect(await machine()).toEqual(now);
    expect(await talk()).toHaveLength(3);
  });

  it("is refused in a chat from before Kinemate kept the machine", async () => {
    const id = await threeTurns();
    await runs.stopAll();
    const file = path.join(process.env.KINEMATE_HOME!, "chats", workspace, "infeed", `${id}.jsonl`);
    const lines = (await readFile(file, "utf8")).trim().split("\n").map((line) => JSON.parse(line) as { point?: object });
    await writeFile(file, lines.map((line) => `${JSON.stringify({ ...line, point: undefined })}\n`).join(""));
    runs = helper();
    await expect(look(id, 1)).rejects.toBeInstanceOf(NoCheckpointError);
    await expect(back(id, 1)).rejects.toBeInstanceOf(NoCheckpointError);
    expect(await time()).toBe(0.1);
  });

  it("changes nothing after a teammate took over building, and the chat shows it as it was", async () => {
    const id = await threeTurns();
    await releaseLock(held);
    await takeLock(root, "infeed", { user: "Engineer B", computer: "Computer B" });
    await expect(back(id, 1)).rejects.toBeInstanceOf(LockLostError);
    expect(await time()).toBe(0.1);
    expect(await talk()).toEqual(["what moves?", "faster", "faster still"]);
  });

  it("is only for the window that builds", async () => {
    const id = await threeTurns();
    const builders = createBuilders({ you: held.lock.builder, runs, jobs: { busy: () => false, start: async () => {}, cancel: async () => {}, cancelModule: async () => {}, forgetModule: async () => {} } });
    await releaseLock(held);
    const window = randomUUID();
    await builders.act(infeed(), window, "take");
    const rewind = (from: string) => builders.asBuilder(infeed(), from, (lock) => runs.rewind(lock, workspace, id, { turn: 1, keepsChat: false }));
    await expect(rewind(randomUUID())).rejects.toBeInstanceOf(NotBuildingError);
    await rewind(window);
    expect(await time()).toBe(0.3);
    await builders.releaseAll();
  });
});

it("says when a message has nothing to put back, and then leaves the machine and its drafts alone", async () => {
  const id = await send("what moves?", [finds]);
  await acceptProposal(held, "p001");
  await send("why?", [{ say: "Hm." }], id);
  expect(await look(id, 1)).toEqual({ otherFile: false, changed: false, edits: 0 });
  const mark = await switchMark(root, "infeed");
  await back(id, 1);
  expect(await switchMark(root, "infeed")).toBe(mark);
  expect(await talk()).toEqual(["what moves?", "— rewound"]);
});

it("counts nothing Kinora did as changed by hand, nor what you accepted", async () => {
  const id = await threeTurns();
  expect(await look(id, 0)).toEqual({ otherFile: false, changed: true, edits: 0 });
  expect(await look(id, 2)).toEqual({ otherFile: false, changed: true, edits: 0 });
  await setTime(0.5);
  expect(await look(id, 0)).toMatchObject({ edits: 1 });
});

it("shows the rewind at once to a window that waits for news", async () => {
  const id = await threeTurns();
  const { next } = await runs.news(infeed());
  const news = runs.news(infeed(), { after: next, run: id, waitMs: 10_000 });
  await back(id, 1);
  expect((await news).events).toMatchObject([{ type: "rewound", turn: 1, keepsChat: false }]);
});

it("keeps each machine of a chat once, and deletes them with it", async () => {
  const id = await threeTurns();
  const folder = path.join(process.env.KINEMATE_HOME!, "chats", workspace, "infeed");
  await send("why?", [{ say: "Hm." }], id);
  // Three motions, and the one content of a look and a placement nobody chose.
  expect(await readdir(path.join(folder, `${id}.points`))).toHaveLength(4);
  await runs.deleteChat(infeed(), workspace, id);
  expect(await readdir(folder)).toEqual([]);
});
