import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { afterEach, beforeEach, expect, test } from "vitest";
import { makeChatFolder } from "./chats.ts";
import { importStep } from "./revisions.ts";
import { takeLock } from "./lock/take-lock.ts";
import { clearLocalCopies, localCopies } from "./local-copies.ts";
import { makeLocalJobFolder } from "./local-jobs.ts";
import { localCacheFolder, localPaths, localQuestionsFolder, modulePaths } from "./paths.ts";
import { makeRunFolder } from "./run-folders.ts";

let root: string;
beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "km-local-"));
  process.env.KINEMATE_HOME = path.join(root, "home");
});
afterEach(() => rm(root, { recursive: true, force: true }));

const STEP = "ISO-10303-21;\nHEADER;\nENDSEC;\n";

async function importOne(): Promise<string> {
  await mkdir(modulePaths(root, "infeed").source, { recursive: true });
  const held = await takeLock(root, "infeed");
  const { revision } = await importStep(held, { name: "a.step", body: Readable.from([Buffer.from(STEP)]) });
  return revision.sha256;
}

test("counts nothing before the first import", async () => {
  expect(await localCopies()).toEqual({ folder: localCacheFolder(), steps: 0, bytes: 0 });
});

test("counts each STEP copy, its reopen copy and what a crashed import left, then clears them all", async () => {
  const sha256 = await importOne();
  await writeFile(localPaths(sha256).reopen, "1234567890");
  await writeFile(path.join(localCacheFolder(), ".copying-left-by-a-crash"), "12345");
  expect(await localCopies()).toMatchObject({ steps: 1, bytes: STEP.length + 15 });

  await clearLocalCopies();
  expect(await localCopies()).toMatchObject({ steps: 0, bytes: 0 });
  expect(await readdir(localCacheFolder())).toEqual([]);
});

test("leaves the folder of a job that starts while it clears, and those the questions run in", async () => {
  const job = await makeLocalJobFolder();
  for (const number of [1, 2]) await mkdir(localQuestionsFolder(number));
  await clearLocalCopies();
  for (const number of [1, 2]) expect(await readdir(localQuestionsFolder(number))).toEqual([]);
  expect(await readdir(job)).toEqual([]);
});

test("leaves an AI run that goes on, with the folder of its chat, and clears the folders of the other chats", async () => {
  const { folder } = await makeRunFolder({ tree: "/t", parts: "/p", up: "z", answerWithin: 60 });
  const [going, ended] = [randomUUID(), randomUUID()];
  for (const chat of [going, ended]) await writeFile(path.join(await makeChatFolder(chat), "settings.json"), "{}");

  await clearLocalCopies((chat) => chat === going);
  expect(await readdir(folder)).toEqual(["request.json"]);
  expect(await readdir(path.join(localCacheFolder(), "chats"))).toEqual([going]);
  expect(await readdir(await makeChatFolder(going))).toEqual(["settings.json"]);
});
