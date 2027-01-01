import { mkdir, readdir, readFile, rename, rm, stat, statfs } from "node:fs/promises";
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

/** The newest edition of sample `id` on this computer, or none. */
export async function editionHere(id: string): Promise<number | undefined> {
  const editions = await editionsHere(id);
  return editions.length > 0 ? Math.max(...editions) : undefined;
}

/** The folder of sample `id` on this computer, its newest edition, or none. */
export async function folderHere(id: string): Promise<string | undefined> {
  const edition = await editionHere(id);
  return edition === undefined ? undefined : path.join(editionsFolder(id), String(edition));
}

/** Deletes the download of a sample, to get its room back. A workspace made from it is a copy of its own, and stays. */
export const removeSample = ({ id }: LibrarySample) => rm(editionsFolder(id), { recursive: true, force: true });

/** Whether the disk has room for a sample: its zip and what comes out of it, for a moment both. */
export async function roomFor({ zip }: LibrarySample): Promise<{ needs: number; free: number; enough: boolean }> {
  await mkdir(samplesFolder(), { recursive: true });
  const { bavail, bsize } = await statfs(samplesFolder());
  const [needs, free] = [zip.size + zip.unpacked, bavail * bsize];
  return { needs, free, enough: free >= needs };
}

/** The picture of a sample, for a light or a dark page. It is downloaded once and kept, so it shows with no internet too. */
export async function samplePicture({ picture }: LibrarySample, theme: "light" | "dark"): Promise<Buffer<ArrayBuffer> | null> {
  if (!picture) return null;
  const file = path.join(libraryFolder(), "pictures", `${picture[theme].sha256}.webp`);
  const kept = await readFile(file).catch(() => null);
  if (kept) return kept;
  await downloadFile(picture[theme], file);
  return readFile(file);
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
