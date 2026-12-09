// A stand-in for the Python worker, for tests. It speaks the same JSON lines, and misbehaves on
// request. It reads its mode from a "stand-in-mode" file in the job folder, or else from a
// "stand-in: <mode>" comment near the start of the STEP file it is asked to scan:
//
// - ok: answers right. A scan writes a tree of one part.
// - crash: ends at once with an error, without "done".
// - error: says the STEP file can't be read.
// - broken: sends a line that isn't a message, then waits.
// - hang: starts a program of its own, then waits until it is stopped. It writes both program
//   ids to STAND_IN_PIDS, or else pids.json in the job folder, so a test can check both end.
import { spawn } from "node:child_process";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

const folder = process.argv[2];
const request = JSON.parse(readFileSync(path.join(folder, "request.json"), "utf8"));
const say = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
const wait = () => setInterval(() => {}, 1000);

function mode() {
  try {
    return readFileSync(path.join(folder, "stand-in-mode"), "utf8").trim();
  } catch {
    const head = request.step ? readFileSync(request.step, "utf8").slice(0, 2000) : "";
    return /stand-in: (\w+)/.exec(head)?.[1] ?? "ok";
  }
}

switch (mode()) {
  case "ok":
    if (request.job === "scan") {
      say({ type: "step", step: "scan" });
      const node = { path: "Stand-in", name: "Stand-in", parent: null, design: "#1", kind: "part" };
      const tree = { format: 1, sha256: request.sha256, recipe: request.recipe, scannedAt: new Date().toISOString(), nodes: [node] };
      writeFileSync(`${request.out}.tmp`, JSON.stringify(tree));
      renameSync(`${request.out}.tmp`, request.out);
    }
    say({ type: "done", peakMemory: process.memoryUsage().rss });
    break;
  case "crash":
    console.error("stand-in: crashing on purpose");
    process.exit(3);
    break;
  case "error":
    say({ type: "error", code: "READ_FAILED", message: "The stand-in can't read this file." });
    process.exit(1);
    break;
  case "broken":
    say({ type: "step", step: "scan" });
    process.stdout.write("this is not a message\n");
    wait();
    break;
  case "hang": {
    const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
    writeFileSync(process.env.STAND_IN_PIDS || path.join(folder, "pids.json"), JSON.stringify([process.pid, child.pid]));
    say({ type: "step", step: "scan" });
    wait();
    break;
  }
}
