// A stand-in for the Python worker, for tests. It speaks the same JSON lines, and misbehaves on
// request. It reads its mode from a "stand-in-mode" file in the job folder, or else from a
// "stand-in: <mode>" comment near the start of the STEP file it is asked to scan:
//
// - ok: answers right. A scan writes a tree of one part, and "process" a part list of one part
//   and a raw GLB with one 10 mm cube. Like the worker, "process" skips the step "shapes" when its
//   reopen copy is there, and saves one otherwise. "cut" cuts the file into two pieces, whose one
//   part each is "Stand-in/Piece 1" and "Stand-in/Piece 2" in the whole file.
// - onesurface: answers right, but piece 2 of a file cut into pieces holds only a surface: its
//   "process" lists its part as left out and writes no raw GLB, as the worker does.
// - allsurfaces: the same for every piece.
// - crash: ends at once with an error, without "done".
// - copycrash: "process" crashes while its reopen copy is there, as a damaged copy can crash
//   OpenCascade, and answers right without one.
// - error: says the STEP file can't be read.
// - broken: sends a line that isn't a message, then waits.
// - hang: starts a program of its own, says the job's first step, then waits until it is stopped.
//   It writes both program ids to STAND_IN_PIDS, or else pids.json in the job folder, so a test
//   can check both end.
// - hold: says the job's first step, waits until the file STAND_IN_GO exists, then answers right.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { Document, NodeIO } from "@gltf-transform/core";
import { cube } from "../cube.ts";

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

/** What each job writes, and the file it goes in. */
function result() {
  const madeFrom = { format: 1, sha256: request.sha256, recipe: request.recipe };
  if (request.job === "scan") {
    const node = { path: "Stand-in", name: "Stand-in", parent: null, design: "#1", kind: "part" };
    return [request.out, { ...madeFrom, scannedAt: new Date().toISOString(), nodes: [node] }];
  }
  if (request.job === "cut") {
    mkdirSync(request.pieces, { recursive: true });
    const pieces = [1, 2].map((number) => {
      const step = path.join(request.pieces, `piece${number}.step`);
      writeFileSync(step, readFileSync(request.step));
      return { key: `${number}`.repeat(20), step, bytes: 100, parts: { "Stand-in": `Stand-in/Piece ${number}` } };
    });
    const top = { path: "Stand-in", name: "Stand-in", parent: null, design: "#1", kind: "assembly" };
    const piece = (number) => ({ path: `Stand-in/Piece ${number}`, name: `Piece ${number}`, parent: "Stand-in", design: `#${number + 1}`, kind: "part" });
    return [request.out, { ...madeFrom, pieces, nodes: [top, piece(1), piece(2)] }];
  }
  const box = [[0, 0, 0], [10, 10, 10]];
  const shape = { name: "Stand-in", volume: 1000, area: 600, moments: [16667, 16667, 16667], box, triangles: 12, colour: null, fastener: null };
  const part = { path: partPath, shape: "s1", transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], box, center: [5, 5, 5] };
  if (surface) return [path.join(request.out, "parts.json"), { ...madeFrom, units: "mm", shapes: {}, parts: [], skipped: [{ path: partPath, why: "no-volume" }] }];
  return [path.join(request.out, "parts.json"), { ...madeFrom, units: "mm", shapes: { s1: shape }, parts: [part], skipped: [] }];
}

const firstStep = { process: "read", cut: "cut" }[request.job] ?? "scan";
/** The part's path: its path in the whole file, for a piece. */
const partPath = request.parts?.["Stand-in"] ?? "Stand-in";

/** The raw GLB of "process": one 10 mm cube, placed as the part "Stand-in", in metres. */
async function writeRawGlb() {
  const doc = new Document();
  const part = doc.createNode("Stand-in").setMesh(cube(doc)).setExtras({ part: partPath });
  doc.createScene().addChild(doc.createNode("Top").addChild(part));
  writeFileSync(path.join(request.out, "raw.glb"), await new NodeIO().writeBinary(doc));
}

let chosen = mode();
if (chosen === "copycrash") chosen = request.job === "process" && existsSync(request.reopen) ? "crash" : "ok";
/** A piece that holds only a surface. */
const surface = request.job === "process" && (chosen === "allsurfaces" || (chosen === "onesurface" && partPath.endsWith("Piece 2")));
if (chosen === "onesurface" || chosen === "allsurfaces") chosen = "ok";
if (chosen === "hold") {
  say({ type: "step", step: firstStep });
  while (!existsSync(process.env.STAND_IN_GO)) await sleep(20);
  chosen = "ok";
}

switch (chosen) {
  case "ok":
    if (request.job !== "hello") {
      const reopened = request.job === "process" && existsSync(request.reopen);
      const steps = request.job === "process" ? ["read", "shapes", "triangles", "parts", ...(surface ? [] : ["model"])] : [firstStep];
      for (const step of steps) {
        if (reopened && step === "read") say({ type: "step", step, reopen: true });
        else if (!(reopened && step === "shapes")) say({ type: "step", step });
      }
      const [file, data] = result();
      writeFileSync(`${file}.tmp`, JSON.stringify(data));
      renameSync(`${file}.tmp`, file);
      if (request.job === "cut") for (const done of [1, 2]) say({ type: "count", done, total: 2 });
      if (request.job === "process") {
        if (!surface) await writeRawGlb();
        mkdirSync(path.dirname(request.reopen), { recursive: true });
        if (!reopened) writeFileSync(request.reopen, "stand-in reopen copy");
      }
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
    say({ type: "step", step: firstStep });
    process.stdout.write("this is not a message\n");
    wait();
    break;
  case "hang": {
    const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
    writeFileSync(process.env.STAND_IN_PIDS || path.join(folder, "pids.json"), JSON.stringify([process.pid, child.pid]));
    say({ type: "step", step: firstStep });
    wait();
    break;
  }
}
