import { createHash } from "node:crypto";
import { copyFile, link, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { gunzip, gzip } from "node:zlib";
import { type Checkpoint, cycleOfProposal, draftsAt, keptDrafts, LookFile, PlacementFile, ProposalFile, SavedMotion } from "@kinemate/schema";
import { chatFiles } from "./chats.ts";
import { CheckpointGoneError, NoSourceRevisionError } from "./errors.ts";
import { exists } from "./fs/exists.ts";
import { type FileSchema, parseJsonText, readJson } from "./fs/read-json.ts";
import { formatJson, writeFileSafely } from "./fs/write-json-safely.ts";
import type { HeldLock } from "./lock/lock.ts";
import { type Machine, readMachine } from "./machine.ts";
import { modulePaths } from "./paths.ts";
import { newestProposal, saveProposal, waitingProposals } from "./proposals.ts";
import { currentRevision, showRevision } from "./revisions.ts";

const [zip, unzip] = [promisify(gzip), promisify(gunzip)];

const hashOf = (text: string) => createHash("sha256").update(text).digest("hex");

/** Which chat on this computer. */
export type ChatRef = { workspaceId: string; moduleId: string; id: string };

/** The file that keeps the content `hash`. It is named by what is in it, so the same motion is kept once however often it is saved. */
const keptIn = (folder: string, hash: string) => path.join(folder, `${hash}.json.gz`);

/** The text `file` keeps as `hash`, or undefined when it is missing or damaged. */
async function keptText(file: string, hash: string): Promise<string | undefined> {
  const text = await readFile(file).then(async (packed) => (await unzip(packed)).toString("utf8")).catch(() => undefined);
  return text !== undefined && hashOf(text) === hash ? text : undefined;
}

/** A machine, with what names each part of it. `texts` are the parts as their files keep them, by those names. */
type Named = { machine: Machine; point: Checkpoint; texts: Map<string, string> };

/** The machine as it is now, for anyone to compare with a checkpoint. Nothing is written. */
export async function checkpointNow(root: string, moduleId: string): Promise<Named> {
  const [revision, machine] = await Promise.all([currentRevision(root, moduleId), readMachine(modulePaths(root, moduleId))]);
  if (!revision) throw new NoSourceRevisionError();
  const texts = new Map<string, string>();
  const named = (data: unknown) => {
    const text = formatJson(data, true);
    const hash = hashOf(text);
    texts.set(hash, text);
    return hash;
  };
  const { motion, look, placement } = machine;
  const drafts = Object.fromEntries((await waitingProposals(root, moduleId, motion)).map((proposal) => [cycleOfProposal(proposal), proposal.copyOf ?? proposal.id]));
  return { machine, point: { revision, ...(motion && { motion: named(motion) }), look: named(look), placement: named(placement), ...keptDrafts(drafts) }, texts };
}

/**
 * Keeps the machine as it is now in the chat's own folder on this computer, for its builder, and gives what names it.
 * The files are packed: the motion of a big machine is some hundred KB of JSON, and a tenth of it so. One that is there
 * already is read first, and written again when it is damaged: it may be the only copy.
 */
export async function saveCheckpoint(held: HeldLock, chat: ChatRef): Promise<Checkpoint> {
  const { point, texts } = await checkpointNow(held.root, held.moduleId);
  const { points } = chatFiles(chat.workspaceId, chat.moduleId, chat.id);
  await Promise.all(
    [...texts].map(async ([hash, text]) => {
      const file = keptIn(points, hash);
      if ((await keptText(file, hash)) === undefined) await writeFileSafely(file, await zip(text));
    }),
  );
  return point;
}

/** The machine a checkpoint of the chat keeps. Fails with `CheckpointGoneError` when a file of it is missing or damaged. */
export async function readCheckpoint(chat: ChatRef, { motion, look, placement }: Checkpoint): Promise<Machine> {
  const { points } = chatFiles(chat.workspaceId, chat.moduleId, chat.id);
  const read = async <S extends FileSchema>(hash: string, schema: S) => {
    const file = keptIn(points, hash);
    const text = await keptText(file, hash);
    if (text === undefined) throw new CheckpointGoneError();
    return parseJsonText(file, schema, text);
  };
  const [was, seen, stood] = await Promise.all([motion ? read(motion, SavedMotion) : null, read(look, LookFile), read(placement, PlacementFile)]);
  return { motion: was, look: seen, placement: stood };
}

/** Gives chat `to` the files of `checkpoints` of the chat `from`, whose turns it goes on from. They never change, so both use the same ones where the disk can. Fails when one can't be shared: `from` must stay then. One that is gone already stays gone, and rewinding to it says so. */
export async function shareCheckpoints(from: ChatRef, to: ChatRef, checkpoints: readonly Checkpoint[]): Promise<void> {
  const hashes = new Set(checkpoints.flatMap(({ motion, look, placement }) => [...(motion ? [motion] : []), look, placement]));
  if (hashes.size === 0) return;
  const [source, target] = [from, to].map((chat) => chatFiles(chat.workspaceId, chat.moduleId, chat.id).points);
  await mkdir(target, { recursive: true });
  for (const hash of hashes) {
    const [old, made] = [keptIn(source, hash), keptIn(target, hash)];
    await link(old, made)
      .catch(() => copyFile(old, made))
      .catch(async (error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT" || (await exists(old))) throw error;
      });
  }
}

/**
 * Puts the module back on `machine`, which `point` names, in one step and for its builder. `mark` becomes the module's
 * last switch, so what a page or a run made on the machine from before is refused. The proposals so far are no draft any more,
 * but those that waited at `point`, one at most in each cycle, wait again, as new copies: which proposal waits goes by the newest number.
 */
export async function switchToCheckpoint(held: HeldLock, point: Checkpoint, machine: Machine, mark: string): Promise<void> {
  const paths = modulePaths(held.root, held.moduleId);
  const pastProposal = await newestProposal(paths);
  const drafts = Object.values(draftsAt(point));
  // Saved before the switch: until then its mark isn't the module's, so a copy counts for nothing (see `standing` in proposals.ts).
  for (const copyOf of drafts) {
    const draft = await readJson(paths.proposal(copyOf).file, ProposalFile);
    if (draft) await saveProposal(held, { ...draft, mark, copyOf });
  }
  await showRevision(held, point.revision, { machine, pastProposal, mark });
}
