import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import type { LibrarySample } from "@kinemate/schema";
import { downloadFile, ownPart, removeLeftoverParts, removeScratch, retryWhileBusy } from "@kinemate/workspace";
import { libraryFolder } from "./list.ts";
import { unzip } from "./unzip.ts";

const samplesFolder = () => path.join(libraryFolder(), "samples");
const editionsFolder = (id: string) => path.join(samplesFolder(), id);

/** Where a sample is once downloaded: one folder for each edition. */
export const sampleFolder = ({ id, edition }: LibrarySample) => path.join(editionsFolder(id), String(edition));

/** Whether a sample is on this computer. Its folder gets its name only once every file in it is whole. */
export const sampleHere = async (sample: LibrarySample) => (await stat(sampleFolder(sample)).catch(() => null))?.isDirectory() === true;

/** The editions of sample `id` on this computer, whole ones only. */
const editionsHere = async (id: string) => (await readdir(editionsFolder(id)).catch(() => [])).filter((name) => /^\d+$/.test(name)).map(Number);

/** The folder of sample `id` on this computer, its newest edition, or none. */
export async function folderHere(id: string): Promise<string | undefined> {
  const editions = await editionsHere(id);
  return editions.length > 0 ? path.join(editionsFolder(id), String(Math.max(...editions))) : undefined;
}

/**
 * Downloads a sample and unpacks it into a folder beside its own (`ownPart`), and names that once every file is whole. So a sample is here
 * whole or not at all. When another copy of Kinemate downloads it too, the first one that is whole stays. Older editions go then: what
 * someone made from one is a copy of their own.
 */
export async function downloadSample(sample: LibrarySample, { onProgress, signal }: { onProgress?: (done: number) => void; signal?: AbortSignal } = {}): Promise<void> {
  if (await sampleHere(sample)) return;
  const folder = sampleFolder(sample);
  const part = await ownPart(folder);
  await mkdir(part, { recursive: true });
  try {
    // No file of a sample begins with a dot.
    const zip = path.join(part, ".zip");
    await downloadFile(sample.zip, zip, { signal, onProgress });
    await unzip(zip, part, sample.zip.unpacked, signal);
    await rm(zip);
    // A folder can't take the place of a full one, on any system.
    if (!(await sampleHere(sample))) {
      await retryWhileBusy(() => rename(part, folder)).catch(async (error: unknown) => {
        if (!(await sampleHere(sample))) throw error;
      });
    }
  } finally {
    await removeScratch(part);
  }
  const older = (await editionsHere(sample.id)).filter((edition) => edition < sample.edition);
  await Promise.all(older.map((edition) => rm(path.join(editionsFolder(sample.id), String(edition)), { recursive: true, force: true }).catch(() => {})));
}

/** Deletes the half downloads of a Kinemate that no longer runs (`removeLeftoverParts`). Call it when the helper starts. */
export const removeUnfinishedSamples = () => removeLeftoverParts(samplesFolder());
