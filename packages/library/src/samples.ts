import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import type { LibrarySample } from "@kinemate/schema";
import { downloadFile, PART } from "@kinemate/workspace";
import { libraryFolder } from "./list.ts";

const editionsFolder = (id: string) => path.join(libraryFolder(), "samples", id);

/** Where a sample is once downloaded: one folder for each edition. */
export const sampleFolder = ({ id, edition }: LibrarySample) => path.join(editionsFolder(id), String(edition));

/** Whether a sample is on this computer. Its folder gets its name only once every file in it is whole. */
export const sampleHere = async (sample: LibrarySample) => (await stat(sampleFolder(sample)).catch(() => null))?.isDirectory() === true;

/** The folder of sample `id` on this computer, its newest edition, or none. */
export async function folderHere(id: string): Promise<string | undefined> {
  const editions = (await readdir(editionsFolder(id)).catch(() => [])).filter((name) => /^\d+$/.test(name)).map(Number);
  return editions.length > 0 ? path.join(editionsFolder(id), String(Math.max(...editions))) : undefined;
}

/** How many bytes a sample's download is. */
export const sampleSize = ({ files }: LibrarySample) => files.reduce((sum, file) => sum + file.size, 0);

/**
 * Downloads a sample into a folder beside its own, and names it once every file is whole. So a sample is here whole or
 * not at all. Older editions go then: what someone made from one is a copy of their own.
 */
export async function downloadSample(sample: LibrarySample, { onProgress, signal }: { onProgress?: (done: number) => void; signal?: AbortSignal } = {}): Promise<void> {
  if (await sampleHere(sample)) return;
  const folder = sampleFolder(sample);
  const part = `${folder}${PART}`;
  await rm(part, { recursive: true, force: true });
  await mkdir(part, { recursive: true });
  try {
    let before = 0;
    for (const file of sample.files) {
      await downloadFile(file, path.join(part, ...file.path.split("/")), { signal, onProgress: (done) => onProgress?.(before + done) });
      before += file.size;
    }
    await rename(part, folder);
  } finally {
    await rm(part, { recursive: true, force: true });
  }
  const others = (await readdir(editionsFolder(sample.id))).filter((name) => name !== String(sample.edition));
  await Promise.all(others.map((name) => rm(path.join(editionsFolder(sample.id), name), { recursive: true, force: true }).catch(() => {})));
}

/** Deletes what downloads left that never ended, such as when Kinemate was closed in the middle of one. Call it when the helper starts, before any download. */
export async function removeUnfinishedSamples(): Promise<void> {
  const samples = path.join(libraryFolder(), "samples");
  const ids = await readdir(samples).catch(() => []);
  const editions = await Promise.all(ids.map(async (id) => (await readdir(path.join(samples, id)).catch(() => [])).map((name) => path.join(samples, id, name))));
  await Promise.all(editions.flat().filter((folder) => folder.endsWith(PART)).map((folder) => rm(folder, { recursive: true, force: true })));
}
