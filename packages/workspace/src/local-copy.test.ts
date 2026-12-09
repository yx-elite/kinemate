import { expect, it, vi } from "vitest";
import { LocalCopy } from "./local-copy.ts";
import { localCacheFolder } from "./paths.ts";
import { tree, useTempHome } from "./test-helpers.ts";

/** Opens that have not called back yet. */
const { opening } = vi.hoisted(() => ({ opening: [] as Promise<void>[] }));

// Files open late, as on a busy disk, so a discard can come while the file still opens.
vi.mock("node:fs", async (importOriginal) => {
  const fs = await importOriginal<typeof import("node:fs")>();
  const slowOpen = ((file: string, flags: string, mode: number, callback: (...result: unknown[]) => void) => {
    opening.push(new Promise((opened) => setTimeout(() => fs.open(file, flags, mode, (...result) => (callback(...result), opened())), 20)));
  }) as unknown as typeof fs.open;
  const createWriteStream = (file: string) => fs.createWriteStream(file, { fs: { open: slowOpen, write: fs.write, writev: fs.writev, close: fs.close } });
  return { ...fs, createWriteStream };
});

useTempHome();

it("leaves no file behind when it is discarded while its file still opens", async () => {
  const copy = new LocalCopy();
  await copy.write(Buffer.from("ISO-10303-21;\n"));
  await copy.discard();
  await Promise.all(opening);
  expect(await tree(localCacheFolder())).toEqual([]);
});
