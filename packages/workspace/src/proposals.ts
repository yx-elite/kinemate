import { randomUUID } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { CurrentFile, ProposalFile, type ProposalListed } from "@kinemate/schema";
import { tryCreateFolder } from "./fs/create-new.ts";
import { listRecords, moveToNextNumberedFolder, type NumberedRecords, namesIn, newestRecord, removeUnfinished } from "./fs/numbered-folders.ts";
import { readJson } from "./fs/read-json.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { assertStillMine, type HeldLock } from "./lock/lock.ts";
import { type ModulePaths, modulePaths } from "./paths.ts";

/** proposals/p001/proposal.json, proposals/p002/proposal.json, … */
const proposalsIn = (paths: ModulePaths): NumberedRecords => ({
  parent: paths.proposals,
  prefix: "p",
  width: 3,
  record: (id) => paths.proposal(id).file,
});

/** A save makes its proposal here first, inside proposals/, so the last move stays on the same disk. */
const SAVING = ".saving-";

/**
 * Saves what an AI run handed in as the module's next proposal, proposals/pNNN/proposal.json, and
 * gives its id. Each one is written once, in a folder of its own that is moved into place as the last
 * step, so it never lands in a proposal the next builder saved. Fails with `LockLostError` when
 * someone took over, and then nothing is saved.
 */
export async function saveProposal(held: HeldLock, file: ProposalFile): Promise<string> {
  const paths = modulePaths(held.root, held.moduleId);
  const saved = ProposalFile.parse(file);
  await assertStillMine(held);
  // Modules made before Milestone 4 have no proposals folder yet.
  await tryCreateFolder(paths.proposals);
  const temp = path.join(paths.proposals, `${SAVING}${randomUUID()}`);
  try {
    await mkdir(temp);
    await writeJsonSafely(path.join(temp, "proposal.json"), ProposalFile, saved, { makeFolder: false });
    await assertStillMine(held);
    return await moveToNextNumberedFolder(temp, proposalsIn(paths));
  } catch (error) {
    // The next builder deletes what this one left halfway, so a missing folder can mean a takeover.
    await assertStillMine(held);
    throw error;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

/** Every proposal of a module, newest first, the ones from before the last restore marked `past`. Anyone can read them. */
export async function listProposals(root: string, moduleId: string): Promise<ProposalListed[]> {
  const paths = modulePaths(root, moduleId);
  const [proposals, current] = await Promise.all([listRecords(proposalsIn(paths), ProposalFile), readJson(paths.current, CurrentFile).catch(() => undefined)]);
  const last = current?.pastProposal ? numberOf(current.pastProposal) : 0;
  return proposals.map((proposal) => (numberOf(proposal.id) <= last ? { ...proposal, past: true } : proposal));
}

/** The number in a proposal's id: 12 in "p012". */
const numberOf = (id: string) => Number(id.slice(1));

/** The id of the module's newest proposal, or undefined when it has none. */
export const newestProposal = async (paths: ModulePaths) => (await newestRecord(proposalsIn(paths))) ?? undefined;

/** Deletes what a crashed save left in a module: its folder, and numbered folders without proposal.json from older Kinemates. */
export async function removeProposalLeftovers(paths: ModulePaths): Promise<void> {
  const temps = (await namesIn(paths.proposals)).filter((name) => name.startsWith(SAVING));
  await Promise.all([...temps.map((name) => rm(path.join(paths.proposals, name), { recursive: true, force: true })), removeUnfinished(proposalsIn(paths))]);
}
