// Another copy of Kinemate on this computer, for tests: it makes one run folder, with its note, one job folder and one
// half download in KINEMATE_HOME, sends their paths, and goes on until the test ends it. With STAND_IN_MUTE it can't
// listen anywhere, so it can't show that it runs.
import { mkdir, writeFile } from "node:fs/promises";
import { Server } from "node:net";
import path from "node:path";
import { NO_COST, type UsageLine } from "@kinemate/schema";
import { makeLocalJobFolder } from "../src/local-jobs.ts";
import { ownPart } from "../src/own-folders.ts";
import { localDataFolder } from "../src/paths.ts";
import { makeRunFolder, noteRun } from "../src/run-folders.ts";

if (process.env.STAND_IN_MUTE) {
  Server.prototype.listen = () => {
    throw new Error("The stand-in can't listen.");
  };
}

const { folder } = await makeRunFolder({ tree: "t", parts: "p", up: "z", answerWithin: 60 });
const named = { id: "w", name: "Line A" };
const usage: UsageLine = { format: 1, at: new Date().toISOString(), workspace: named, module: named, adapter: "claude-code", ...NO_COST, models: {}, seconds: 30, ended: "app-closed" };
await noteRun(folder, { format: 1, usage });
const job = await makeLocalJobFolder();
const part = await ownPart(path.join(localDataFolder(), "speech-models", "tiny", "tiny.gguf"));
await mkdir(path.dirname(part), { recursive: true });
await writeFile(part, "half");
process.send?.({ run: folder, job, part });
setInterval(() => {}, 60_000);
