import path from "node:path";
import { setTimeout } from "node:timers/promises";
import { runMaking } from "@kinemate/ai";
import { findPython } from "@kinemate/geometry";
import { proposalOf, soundsSmall } from "@kinemate/make";
import { type Changed, ChangeSession, type GivenMachine, GivenMaker } from "@kinemate/make/change";
import type { Conversation } from "@kinemate/make/conversation";
import { type Ai, type Finished, Maker, MakeSession } from "@kinemate/make/session";
import { type ChangeState, draftOf, FIRST_CYCLE, forCycle, type MakeState, type MakeTalk, type ModuleSummary, priceOf, type Proposal, type ProposalFile } from "@kinemate/schema";
import { say } from "@kinemate/words";
import { assertStillMine, currentRevision, designStamp, KinemateError, localPaths, localStep, ModelNotReadyError, modulePaths, PartListMissingError, readCache, readMotion, readNewestProposal, runInputs, saveProposal, saveSettings } from "@kinemate/workspace";
import { connectionOf } from "./ai-runs";
import { helperBuilders, NotBuildingError } from "./builders";
import { keptTalk, type Kept, type Kind, roomOf } from "./design-talks";
import type { ModuleRef } from "./module-ref";
import { makeIsOn } from "./make-is-on";
import type { Said } from "./talk-route";

/** How long the finished machine's part list may take. */
const PARTS_TAKE_MS = 5 * 60_000;
/** How often a page that only looks asks whether the design changed on the disk, in ms. */
const LOOKS_MS = 3000;

/**
 * The one talk of its kind in `module`. One that builds belongs to one turn of building: after it, the next is read from the disk again, because
 * somebody else may have worked on the design since. So is one that only looks, when its file changed.
 */
async function talkOf<Session extends Conversation<MakeTalk>>(kind: Kind, module: ModuleRef, window: string | undefined, open: (kept: Kept<Session>, mayWrite: () => Promise<void>) => Promise<Session>): Promise<Session> {
  if (!makeIsOn()) throw new KinemateError("NOT_FOUND", say("errors.noPage"));
  // Only who builds the module may change its design. Anyone can look, with no window.
  const held = window ? await helperBuilders().asBuilder(module, window, (lock) => lock) : undefined;
  const file = modulePaths(module.root, module.moduleId).design[kind];
  const fits = async (kept: Kept<Session>) => (held ? kept.held?.lock.token === held.lock.token : kept.held !== undefined || kept.stamp === (await designStamp(file)));
  const kept = await keptTalk<Session>(kind, module, fits, async () => {
    const fresh = { held, window: window ?? "", stamp: await designStamp(file) } as Kept<Session>;
    fresh.session = await open(fresh, async () => {
      if (!held) throw new NotBuildingError();
      await assertStillMine(held);
    });
    return fresh;
  });
  if (window) kept.window = window;
  return kept.session;
}

/** The person's own Claude Code. */
async function claudeCode() {
  const connection = await connectionOf("claude-code");
  if (connection.kind !== "claude-code") throw new KinemateError("NOT_FOUND", say("errors.noPage"));
  return connection;
}

/** Kinora for one talk, in a room of its own. The trial runs on Claude Code only, whichever AI the rest of the app uses. */
const kinoraFor = (kind: Kind, module: ModuleRef): Ai => async (settings) => {
  const connection = await claudeCode();
  return runMaking({ ...settings, folder: roomOf(kind, module) }, connection);
};

/** The machine Kinora makes in `module`. */
export const makeOf = (module: ModuleRef, window?: string): Promise<MakeSession> =>
  talkOf("make", module, window, async (kept, mayWrite) => new MakeSession({ maker: new Maker(await findPython(), modulePaths(module.root, module.moduleId).make, mayWrite), ai: kinoraFor("make", module), save: (finished, signal) => saveMade(module, kept, finished, signal), keepMakers: (suppliers) => saveSettings({ suppliers }) }).open());

/** A new module with its design begun. Whatever stops it from starting, the module goes again: nobody asked for an empty one. */
export async function startDesign(workspace: string, add: () => Promise<ModuleSummary>, root: string, window: string, { message, pictures, options }: Said): Promise<ModuleSummary> {
  if (!makeIsOn()) throw new KinemateError("NOT_FOUND", say("errors.noPage"));
  await claudeCode();
  const added = await add();
  const made = { root, moduleId: added.id };
  try {
    await helperBuilders().act(made, window, "take");
    const talk = await makeOf(made, window);
    void talk.say(message, pictures, options);
    return added;
  } catch (error) {
    await helperBuilders().deleteModule(made, workspace).catch((left: unknown) => console.error("Kinemate couldn't take back the module:", left));
    throw error;
  }
}

/** The change Kinora plans to the machine that stands in `module`. */
export const changeOf = (module: ModuleRef, window?: string): Promise<ChangeSession> =>
  talkOf("change", module, window, async (kept, mayWrite) => new ChangeSession({ maker: new GivenMaker(await findPython(), path.join(modulePaths(module.root, module.moduleId).make, "change"), mayWrite), ai: kinoraFor("change", module), load: () => given(module), save: (changed) => saveChanged(module, kept, changed) }).open());

/** The machine as the module has it now: its parts, and its motion or Kinora's newest draft of one. */
async function given({ root, moduleId }: ModuleRef): Promise<GivenMachine> {
  const revision = await currentRevision(root, moduleId);
  const parts = revision && (await readCache(root, moduleId, revision, "parts"));
  if (!revision || !parts) throw new ModelNotReadyError();
  const step = await localStep(modulePaths(root, moduleId).revision(revision).model, parts.sha256);
  return { revision, name: parts.parts[0]?.path.split("/")[0] ?? moduleId, files: { step, copy: localPaths(parts.sha256).reopen }, parts, motion: await motionNow(root, moduleId) };
}

/** The module's motion, or Kinora's newest draft of one. */
export async function motionNow(root: string, moduleId: string) {
  const [motion, draft] = await Promise.all([readMotion(root, moduleId), readNewestProposal(root, moduleId)]);
  return draftOf(motion, draft) ?? motion;
}

/** A made part with a fastener's name, such as an end washer, is no fastener on the other pages either, where the name decides. An answer of the engineer's stays. */
async function keepMadeParts(module: ModuleRef, window: string, machine: Finished["machine"]) {
  const made = soundsSmall(machine.parts);
  if (made.length > 0) await helperBuilders().changeLook(module, window, (look) => ({ ...look, fasteners: { ...Object.fromEntries(made.map((name) => [name, false])), ...look.fasteners } }));
}

/** The finished machine as the module's next STEP file, with its motion as a draft. */
async function saveMade(module: ModuleRef, kept: Kept<MakeSession>, { machine, names, step }: Finished, signal: AbortSignal): Promise<string> {
  const { revision } = await helperBuilders().importStep(module, kept.window, { name: `${machine.name}.step`, body: step }, signal);
  await keepMadeParts(module, kept.window, machine);
  if (machine.joints.length === 0) return revision.id;
  const proposal = proposalOf(machine, (copy) => `${machine.name}/${names.get(copy)}`);
  const usd = kept.session.state.usage.reduce((sum, one) => sum + one.usd, 0);
  await saveDraft(module, kept, revision.id, { ...forCycle(FIRST_CYCLE), proposal, hint: machine.purpose, run: { adapter: "claude-code", ...priceOf({ usd, usdExact: false }), seconds: kept.session.state.seconds } }, signal);
  return revision.id;
}

/**
 * The changed machine as the module's next STEP file. A motion the engineer accepted waits on the compare page, which carries it over.
 * Kinora's draft has the same part names in the new file, so it is a draft of that one too, with its steps' new ends.
 */
async function saveChanged(module: ModuleRef, kept: Kept<ChangeSession>, { name, step, motion }: Changed): Promise<string> {
  const draft = await readNewestProposal(module.root, module.moduleId);
  const accepted = await readMotion(module.root, module.moduleId);
  const { revision } = await helperBuilders().importStep(module, kept.window, { name: `${name}.step`, body: step }, new AbortController().signal);
  if (accepted || !draft || draft.past || !motion) return revision.id;
  const ends = new Map(motion.steps.flatMap((one) => (one.do === "move" ? [[one.id, one.to] as const] : [])));
  const proposal: Proposal = { ...draft.proposal, cycle: draft.proposal.cycle.map((one) => (one.do === "move" ? { ...one, to: ends.get(one.id) ?? one.to } : one)) };
  await saveDraft(module, kept, revision.id, { ...forCycle(FIRST_CYCLE), proposal, hint: draft.hint, run: draft.run });
  return revision.id;
}

/** Saves a draft of a motion on `revision` once its part list is there. */
async function saveDraft(module: ModuleRef, kept: Kept<unknown>, revision: string, draft: ReturnType<typeof forCycle> & Pick<ProposalFile, "proposal" | "hint" | "run">, signal?: AbortSignal): Promise<void> {
  const until = Date.now() + PARTS_TAKE_MS;
  while (!signal?.aborted) {
    try {
      return await helperBuilders().asBuilder(module, kept.window, async (held) => {
        const { revision: on, sha256, recipe, mark } = await runInputs(held);
        // A module with a motion stays on its own file, and the new one waits on the compare page.
        if (on !== revision) return;
        await saveProposal(held, { ...draft, revision: on, sha256, recipe, madeAt: new Date().toISOString(), madeBy: held.lock.builder, ...(mark && { mark }), questions: [] });
      });
    } catch (error) {
      if (!(error instanceof PartListMissingError) || Date.now() > until) throw error;
      await setTimeout(1000, undefined, { signal }).catch(() => undefined);
    }
  }
}

/** What a page shows, a number to ask for what comes after, and why it can't be saved. */
type News<State> = { version: number; unsaved: string | null; state: State };

/** What a page shows, as soon as it is newer than `seen`. One that only looks asks the disk again and again meanwhile. */
async function newsOf<State extends MakeTalk>(talk: () => Promise<Conversation<State>>, seen: number, ms: number): Promise<News<State>> {
  const until = Date.now() + ms;
  for (;;) {
    const session = await talk();
    const left = until - Date.now();
    if (session.version > seen || left <= 0) return { version: session.version, unsaved: session.unsaved, state: session.state };
    await session.news(seen, Math.min(left, LOOKS_MS));
  }
}
export const makeNews = (module: ModuleRef, seen: number, ms: number): Promise<News<MakeState>> => newsOf(() => makeOf(module), seen, ms);
export const changeNews = (module: ModuleRef, seen: number, ms: number): Promise<News<ChangeState>> => newsOf(() => changeOf(module), seen, ms);
