import { type ChildProcess, fork } from "node:child_process";
import { once } from "node:events";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { exists } from "./fs/exists.ts";
import { makeLocalJobFolder, removeLocalJobFolders } from "./local-jobs.ts";
import { localHelpersFolder } from "./paths.ts";
import { closeLeftoverRuns, makeRunFolder } from "./run-folders.ts";
import { useTempHome } from "./test-helpers.ts";
import { usageSummary } from "./usage.ts";

useTempHome();

const helpers: ChildProcess[] = [];
afterEach(() => helpers.splice(0).forEach((helper) => helper.kill("SIGKILL")));

/** Starts another copy of Kinemate, a program of its own, with a run and a job going on. */
async function another() {
  const helper = fork(path.join(import.meta.dirname, "..", "test", "stand-in-helper.ts"), { execArgv: [] });
  helpers.push(helper);
  const [folders] = (await once(helper, "message")) as [{ run: string; job: string }];
  return { ...folders, helper };
}

/** What a helper does as it starts. */
const starts = () => Promise.all([closeLeftoverRuns(), removeLocalJobFolders()]);
const ended = async () => (await usageSummary()).recent.map((line) => line.ended);

it("leaves the run and the job of another Kinemate that is open alone, and closes them at the first start after it crashed", async () => {
  const [open, crashed] = await Promise.all([another(), another()]);
  crashed.helper.kill("SIGKILL");
  await once(crashed.helper, "exit");

  await starts();
  expect(await Promise.all([open.run, open.job, crashed.run, crashed.job].map(exists))).toEqual([true, true, false, false]);
  expect(await ended()).toEqual(["app-closed"]);
  // Again, as when a third copy starts: still nothing of the open one's.
  await starts();
  expect(await exists(path.join(open.run, "note.json"))).toBe(true);
  expect(await ended()).toEqual(["app-closed"]);

  open.helper.kill("SIGKILL");
  await once(open.helper, "exit");
  await starts();
  expect(await Promise.all([open.run, open.job].map(exists))).toEqual([false, false]);
  expect(await ended()).toEqual(["app-closed", "app-closed"]);
  // The sockets of the dead ones go too.
  const sockets = await readdir(localHelpersFolder()).catch(() => []);
  for (const { run } of [open, crashed]) expect(sockets).not.toContain(`${path.basename(run).split("-")[1]}.sock`);
}, 30_000);

it("never takes its own folders for leftovers", async () => {
  const { folder } = await makeRunFolder({ tree: "t", parts: "p", up: "z", answerWithin: 60 });
  const job = await makeLocalJobFolder();
  await starts();
  expect(await Promise.all([folder, job].map(exists))).toEqual([true, true]);
});
