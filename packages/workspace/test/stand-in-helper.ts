// Another copy of Kinemate on this computer, for tests: it makes one run folder, with its note, and one job folder in
// KINEMATE_HOME, sends their paths, and goes on until the test ends it.
import { NO_COST, type UsageLine } from "@kinemate/schema";
import { makeLocalJobFolder } from "../src/local-jobs.ts";
import { makeRunFolder, noteRun } from "../src/run-folders.ts";

const { folder } = await makeRunFolder({ tree: "t", parts: "p", up: "z", answerWithin: 60 });
const named = { id: "w", name: "Line A" };
const usage: UsageLine = { format: 1, at: new Date().toISOString(), workspace: named, module: named, adapter: "claude-code", ...NO_COST, models: {}, seconds: 30, ended: "app-closed" };
await noteRun(folder, { format: 1, usage });
const job = await makeLocalJobFolder();
process.send?.({ run: folder, job });
setInterval(() => {}, 60_000);
