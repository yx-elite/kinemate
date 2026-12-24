import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { publishFolder } from "./publish-folder.ts";

let root: string;
beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "km-publish-"));
});
afterEach(() => rm(root, { recursive: true, force: true }));

async function finished(name: string): Promise<string> {
  const folder = path.join(root, name);
  await mkdir(folder);
  await writeFile(path.join(folder, "model.json"), name);
  return folder;
}

test("two jobs publish at the same moment: exactly one wins, and the other's folder is deleted", async () => {
  const target = path.join(root, "cache", "model");
  const won = await Promise.all([publishFolder(await finished("a"), target), publishFolder(await finished("b"), target)]);
  expect(won.filter(Boolean)).toHaveLength(1);
  expect(await readFile(path.join(target, "model.json"), "utf8")).toBe(won[0] ? "a" : "b");
  expect((await readdir(root)).sort()).toEqual(["cache"]);
  // The copies made beside the target are gone too.
  expect(await readdir(path.dirname(target))).toEqual(["model"]);
});

test("a folder that is already published stays as it is", async () => {
  const target = path.join(root, "model");
  expect(await publishFolder(await finished("a"), target)).toBe(true);
  expect(await publishFolder(await finished("b"), target)).toBe(false);
  expect(await readFile(path.join(target, "model.json"), "utf8")).toBe("a");
});

test("a folder is published, also when the one it came from can't be deleted", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const source = await finished("a");
  // A folder that can't be changed stands for a file that a virus scanner has open on Windows.
  await chmod(source, 0o500);
  const target = path.join(root, "model");
  try {
    expect(await publishFolder(source, target)).toBe(true);
    expect(await readFile(path.join(target, "model.json"), "utf8")).toBe("a");
  } finally {
    await Promise.all([source, target].map((folder) => chmod(folder, 0o700).catch(() => {})));
    log.mockRestore();
  }
});
