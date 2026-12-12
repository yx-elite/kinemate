import { mkdir, rm } from "node:fs/promises";
import { ProposalFile, type ProposalListed } from "@kinemate/schema";
import { createNextNumberedFolder, listRecords, type NumberedRecords } from "./fs/numbered-folders.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { assertStillMine, type HeldLock } from "./lock/lock.ts";
import { type ModulePaths, modulePaths } from "./paths.ts";

/** proposals/p001/proposal.json, proposals/p002/proposal.json, … */
export const proposalsIn = (paths: ModulePaths): NumberedRecords => ({
  parent: paths.proposals,
  prefix: "p",
  width: 3,
  record: (id) => paths.proposal(id).file,
});

/**
 * Saves what an AI run handed in as the module's next proposal, proposals/pNNN/proposal.json, and
 * gives its id. Each one is written once. Fails with `LockLostError` when someone took over, and
 * then nothing is saved.
 */
export async function saveProposal(held: HeldLock, file: ProposalFile): Promise<string> {
  const paths = modulePaths(held.root, held.moduleId);
  const saved = ProposalFile.parse(file);
  await assertStillMine(held);
  // Modules made before Milestone 4 have no proposals folder yet.
  await mkdir(paths.proposals, { recursive: true });
  const id = await createNextNumberedFolder(proposalsIn(paths));
  try {
    // Written last: a folder without proposal.json is not a proposal yet.
    await writeJsonSafely(paths.proposal(id).file, ProposalFile, saved);
  } catch (error) {
    await rm(paths.proposal(id).folder, { recursive: true, force: true });
    throw error;
  }
  return id;
}

/** Every proposal of a module, newest first. Anyone can read them. */
export function listProposals(root: string, moduleId: string): Promise<ProposalListed[]> {
  return listRecords(proposalsIn(modulePaths(root, moduleId)), ProposalFile);
}
