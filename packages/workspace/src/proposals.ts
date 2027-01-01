import { randomUUID } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { cycleOfProposal, cyclesOf, EMPTY_MOTION, FIRST_CYCLE, ProposalFile, type ProposalListed, type SavedMotion } from "@kinemate/schema";
import { tryCreateFolder } from "./fs/create-new.ts";
import { listRecords, moveToNextNumberedFolder, namesIn, newestRecord, numbered, removeRecordLeftovers, withId } from "./fs/numbered-folders.ts";
import { readJson } from "./fs/read-json.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { assertStillMine, type HeldLock } from "./lock/lock.ts";
import { readCurrent } from "./machine.ts";
import { NewerFormatError } from "./errors.ts";
import { type ModulePaths, modulePaths } from "./paths.ts";
import { proposalsIn } from "./records.ts";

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

/** Every proposal of a module, newest first, the ones that are no draft any more marked `past`. One only a newer Kinemate can read is left out: `newerIn` says so. Anyone can read them. */
export async function listProposals(root: string, moduleId: string): Promise<ProposalListed[]> {
  const [proposals, { isPast, isStray }] = await Promise.all([listRecords(proposalsIn(modulePaths(root, moduleId)), ProposalFile, onlyNewer), standing(root, moduleId)]);
  return proposals.filter((proposal) => !isStray(proposal)).map((proposal) => (isPast(proposal) ? { ...proposal, past: true } : proposal));
}

/** Leaves out a record only a newer Kinemate can read. A damaged one still fails the list. */
function onlyNewer(_: string, error: Error): void {
  if (!(error instanceof NewerFormatError)) throw error;
}

/** The module's newest finished proposal for one cycle, marked `past` when it is no draft any more, or undefined when there is none. Without `cycle`, for the one a module starts with. */
export async function readNewestProposal(root: string, moduleId: string, cycle: string = FIRST_CYCLE): Promise<ProposalListed | undefined> {
  const records = proposalsIn(modulePaths(root, moduleId));
  const [names, { isPast, isStray }] = await Promise.all([namesIn(records.parent), standing(root, moduleId)]);
  for (const { name } of numbered(names, records)) {
    const saved = await readJson(records.record(name), ProposalFile);
    if (!saved) continue;
    const listed = withId(name, saved);
    if (cycleOfProposal(listed) !== cycle || isStray(listed)) continue;
    return isPast(listed) ? { ...listed, past: true } : listed;
  }
  return undefined;
}

/** The proposals that wait for the engineer, one at most for each cycle of the module's `motion`. */
export async function waitingProposals(root: string, moduleId: string, motion: SavedMotion | null): Promise<ProposalListed[]> {
  const newest = await Promise.all(cyclesOf(motion ?? EMPTY_MOTION).map(({ id, fromProposal }) => readNewestProposal(root, moduleId, id).then((proposal) => (proposal && !proposal.past && proposal.id !== fromProposal ? [proposal] : []))));
  return newest.flat();
}

/**
 * Says of a proposal whether it is no draft any more: it, or the start of its run, is from before the last
 * restore or update. A plain import ends no draft.
 */
export const pastProposals = async (root: string, moduleId: string) => (await standing(root, moduleId)).isPast;

/**
 * How the module's proposals stand: `isPast` as in `pastProposals`, and `isStray` for the copy a rewind made just before
 * it failed, or a crash stopped it. That one never waited, so it counts for nothing and must not hide a draft that does.
 */
async function standing(root: string, moduleId: string) {
  const current = await readCurrent(modulePaths(root, moduleId));
  const last = current?.pastProposal ? numberOf(current.pastProposal) : 0;
  const isPast = ({ id, mark }: Pick<ProposalListed, "id" | "mark">) => numberOf(id) <= last || mark !== current?.mark;
  const isStray = ({ id, mark, copyOf }: Pick<ProposalListed, "id" | "mark" | "copyOf">) => copyOf !== undefined && numberOf(id) > last && mark !== current?.mark;
  return { isPast, isStray };
}

/** The number in a proposal's id: 12 in "p012". */
const numberOf = (id: string) => Number(id.slice(1));

/** The id of the module's newest proposal, or undefined when it has none. */
export const newestProposal = async (paths: ModulePaths) => (await newestRecord(proposalsIn(paths))) ?? undefined;

/** Deletes what a crashed save left in a module: its folder, and numbered folders without proposal.json from older Kinemates. */
export const removeProposalLeftovers = (paths: ModulePaths) => removeRecordLeftovers(proposalsIn(paths), SAVING);
