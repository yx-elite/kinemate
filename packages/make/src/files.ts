import { rename } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import { type FileSchema, InvalidFileError, readJson, retryWhileBusy, writeJsonSafely } from "@kinemate/workspace";

/** Fails when somebody else may write into the module by now. Asked right before every write. */
export type MayWrite = () => Promise<void>;

/** The files that say how a design is, in `folder`. Each is written whole or not at all, and only while the module is still ours. */
export class DesignFiles {
  private readonly folder: string;
  private readonly mayWrite: MayWrite;
  /** What was written last, by the file's name. Most changes touch one file only. */
  private readonly written = new Map<string, string>();
  /** The files that could not be read. They are kept beside the new ones. */
  readonly damaged = new Set<string>();

  constructor(folder: string, mayWrite: MayWrite) {
    this.folder = folder;
    this.mayWrite = mayWrite;
  }

  /** What a damaged file is called once a new one takes its place. */
  static aside = (name: string) => name.replace(/\.json$/, ".damaged.json");

  /** The file, or null when there is none or it is damaged. Fails when a newer Kinemate wrote it. */
  async read<S extends FileSchema>(name: string, shape: S): Promise<z.infer<S> | null> {
    try {
      return (await retryWhileBusy(() => readJson(path.join(this.folder, name), shape))) ?? null;
    } catch (error) {
      if (!(error instanceof InvalidFileError)) throw error;
      this.damaged.add(name);
      return null;
    }
  }

  async write<S extends FileSchema>(name: string, shape: S, data: z.infer<S>): Promise<void> {
    const text = JSON.stringify(data);
    if (this.written.get(name) === text) return;
    await this.mayWrite();
    const file = path.join(this.folder, name);
    if (this.damaged.has(name)) await retryWhileBusy(() => rename(file, path.join(this.folder, DesignFiles.aside(name))));
    this.damaged.delete(name);
    await writeJsonSafely(file, shape, data, { compact: true, beforeRename: this.mayWrite });
    this.written.set(name, text);
  }
}
