import { randomUUID } from "node:crypto";
import { mkdir, open, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import type { SharedFile } from "@kinemate/schema";
import { ExportNotFoundError } from "./errors.ts";
import { createNewFile } from "./fs/create-new.ts";
import { exists } from "./fs/exists.ts";
import { retryWhileBusy } from "./fs/retry-while-busy.ts";
import { workspacePaths } from "./paths.ts";

/** A file on its way that is older than this was left by a computer that stopped halfway. */
const LEFTOVER_MS = 60 * 60 * 1000;
/** The name of a file on its way. */
const ON_ITS_WAY = /^\.[0-9a-f-]{36}\.tmp$/;

/**
 * Writes `pieces` as a new file in the workspace's exports folder, named `name` and `ending`, such as
 * "Conveyor v003" and ".html". It never writes over another export: a name that is taken gets a
 * number, "Conveyor v003 2.html". The file is written under another name first, and nothing stays
 * when the writing fails, or when `signal` stops it. Anyone can export, also someone who only looks.
 */
export async function saveExport(root: string, { name, ending }: { name: string; ending: string }, pieces: AsyncIterable<string | Uint8Array>, signal?: AbortSignal): Promise<SharedFile> {
  const folder = workspacePaths(root).exports;
  await mkdir(folder, { recursive: true });
  await sweep(folder);
  const temp = path.join(folder, `.${randomUUID()}.tmp`);
  let target: string | undefined;
  try {
    let bytes = 0;
    const handle = await open(temp, "wx");
    try {
      for await (const piece of pieces) {
        signal?.throwIfAborted();
        // `write` may stop halfway through a piece. This one goes on until all of it is there.
        await handle.writeFile(piece);
        bytes += Buffer.byteLength(piece);
      }
      // As in `writeTextSafely`: a power cut must not leave an empty file under the real name.
      await handle.sync();
    } finally {
      await handle.close();
    }
    signal?.throwIfAborted();
    const file = await claimName(folder, name, ending);
    // Without the comment, the build takes this path for a file of its own and packs the whole repo.
    target = path.join(/*turbopackIgnore: true*/ folder, file);
    await retryWhileBusy(async () => {
      signal?.throwIfAborted();
      await rename(temp, target!);
    });
    return { file, folder, bytes };
  } catch (error) {
    await Promise.all([temp, target].map((left) => left && rm(left, { force: true })));
    throw error;
  }
}

/** Deletes what a computer that stopped halfway left. A file still being written is newer. */
async function sweep(folder: string): Promise<void> {
  for (const file of (await readdir(folder)).filter((name) => ON_ITS_WAY.test(name))) {
    const left = path.join(folder, file);
    const found = await stat(left).catch(() => null);
    if (found && Date.now() - found.mtimeMs > LEFTOVER_MS) await rm(left, { force: true }).catch(() => undefined);
  }
}

/** The first free name, held by an empty file: when two people export at once, each gets their own. */
async function claimName(folder: string, name: string, ending: string): Promise<string> {
  for (let number = 1; ; number++) {
    const file = `${name}${number === 1 ? "" : ` ${number}`}${ending}`;
    if (await createNewFile(path.join(folder, file), "")) return file;
  }
}

/** The full path of the export `file`. Fails when it is gone, or when `file` is no plain file name. */
export async function exportPath(root: string, file: string): Promise<string> {
  const target = path.join(workspacePaths(root).exports, file);
  if (file === "" || path.basename(file) !== file || file.startsWith(".") || !(await exists(target))) throw new ExportNotFoundError();
  return target;
}
