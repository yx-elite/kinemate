// The pack program: `node main.ts <job folder>`. It packs the raw GLB that the worker wrote into
// the 3D files the browser opens, in a program of its own, so the helper never stalls while it
// works. It reads request.json and answers in the worker's JSON lines (see docs/worker.md).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { packModel } from "./pack-model.ts";
import { PACKED_FILE } from "./packed.ts";

const say = (message: object) => process.stdout.write(`${JSON.stringify(message)}\n`);

const folder = process.argv[2];
const request: { raw: string; out: string } = JSON.parse(await readFile(path.join(folder, "request.json"), "utf8"));
await mkdir(request.out, { recursive: true });
say({ type: "step", step: "model" });
const packed = await packModel(request.raw, request.out, (step) => say({ type: "step", step }));
await writeFile(path.join(folder, PACKED_FILE), JSON.stringify(packed));
// The resident peak: Node can't read the macOS footprint, and packing uses far less than the worker.
say({ type: "done", peakMemory: process.resourceUsage().maxRSS * 1024 });
