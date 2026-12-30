import { type ChildProcess, fork } from "node:child_process";
import { once } from "node:events";
import { readdir, utimes } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { exists } from "./fs/exists.ts";
import { makeLocalJobFolder, removeLocalJobFolders } from "./local-jobs.ts";
import { removeLeftoverParts } from "./own-folders.ts";
import { localHelpersFolder } from "./paths.ts";
import { closeLeftoverRuns, makeRunFolder } from "./run-folders.ts";
import { tempFolder, useTempHome } from "./test-helpers.ts";
import { usageSummary } from "./usage.ts";

useTempHome();

const helpers: ChildProcess[] = [];
afterEach(() => helpers.splice(0).forEach((helper) => helper.kill("SIGKILL")));

/** Starts another copy of Kinemate, a program of its own, with a run, a job and a download going on. */
async function another(env: NodeJS.ProcessEnv = {}) {
  const helper = fork(path.join(import.meta.dirname, "..", "test", "stand-in-helper.ts"), { execArgv: [], env: { ...process.env, ...env } });
  helpers.push(helper);
  const [made] = (await once(helper, "message")) as [{ run: string; job: string; part: string }];
  return { ...made, helper };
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

it("leaves the work of another Kinemate that can't show it runs alone for a week, then takes it for a dead one's", async () => {
  const { run, job, part } = await another({ STAND_IN_MUTE: "1" });
  const starting = async () => {
    await Promise.all([starts(), removeLeftoverParts(path.dirname(path.dirname(part)))]);
    return Promise.all([run, job, part].map(exists));
  };
  expect(await starting()).toEqual([true, true, true]);
  const longAgo = new Date(Date.now() - 8 * 24 * 60 * 60_000);
  for (const old of [run, job, part]) await utimes(old, longAgo, longAgo);
  expect(await starting()).toEqual([false, false, false]);
}, 30_000);

it("finds another Kinemate with a temporary folder of its own, also when Kinemate's folder has a long path", async () => {
  process.env.KINEMATE_HOME = path.join(process.env.KINEMATE_HOME!, "a-long-name-".repeat(8));
  const { run, job, helper } = await another({ TMPDIR: await tempFolder("tmp") });
  await starts();
  expect(await Promise.all([run, job].map(exists))).toEqual([true, true]);
  helper.kill("SIGKILL");
  await once(helper, "exit");
  await starts();
  expect(await Promise.all([run, job].map(exists))).toEqual([false, false]);
}, 30_000);

it("never takes its own folders for leftovers", async () => {
  const { folder } = await makeRunFolder({ tree: "t", parts: "p", up: "z", answerWithin: 60 });
  const job = await makeLocalJobFolder();
  await starts();
  expect(await Promise.all([folder, job].map(exists))).toEqual([true, true]);
});
