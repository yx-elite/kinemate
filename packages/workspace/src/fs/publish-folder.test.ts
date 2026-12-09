import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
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
