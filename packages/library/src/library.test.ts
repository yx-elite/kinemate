import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { LibraryList, type LibrarySample } from "@kinemate/schema";
import { findWorkspacePath, listModules } from "@kinemate/workspace";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { libraryList } from "./list.ts";
import { openSample, recordingOf } from "./open-sample.ts";
import { downloadSample, removeUnfinishedSamples, sampleFolder, sampleHere, sampleSize } from "./samples.ts";

const STEP = Buffer.from("ISO-10303-21; ".repeat(5000));
const PACKED = gzipSync(STEP);
const MOTION = Buffer.from("{}");
const served = new Map<string, Buffer>([["/model.step.gz", PACKED], ["/motion.json", MOTION], ["/cut.gz", PACKED.subarray(0, 40)]]);
let asked: string[] = [];
let down = false;
const server = createServer((request, response) => {
  asked.push(request.url!);
  const file = served.get(request.url!);
  if (down || !file) return response.writeHead(down ? 503 : 404).end();
  response.end(file);
});
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
afterAll(() => new Promise<void>((done) => server.close(() => done())));
const host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const step = { path: "module/source/rev01/model.step", url: `${host}/model.step.gz`, size: PACKED.length, sha256: sha(PACKED), unpacked: STEP.length };
const motion = { path: "module/motion.json", url: `${host}/motion.json`, size: MOTION.length, sha256: sha(MOTION) };
const cell = (change: Partial<LibrarySample> = {}): LibrarySample => ({ kind: "sample", id: "cell", edition: 2, name: { en: "Cell" }, files: [step, motion], ...change });

let home = "";
beforeEach(async () => {
  home = await mkdtemp(path.join(os.tmpdir(), "km-library-"));
  vi.stubEnv("KINEMATE_HOME", home);
  vi.stubEnv("KINEMATE_LIBRARY", `${host}/list.json`);
  served.set("/list.json", Buffer.from(JSON.stringify({ format: 1, items: [cell()] })));
  asked = [];
  down = false;
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

const DAY = 24 * 60 * 60_000;
const NOW = Date.parse("2026-12-29T12:00:00Z");

describe("the list", () => {
  it("is asked for once a day, not each time", async () => {
    expect(await libraryList(NOW)).toEqual({ format: 1, items: [cell()] });
    await libraryList(NOW + DAY - 1);
    expect(asked).toHaveLength(1);
    await libraryList(NOW + DAY);
    expect(asked).toHaveLength(2);
  });

  it("stays the one from before while the internet is away", async () => {
    await libraryList(NOW);
    down = true;
    expect((await libraryList(NOW + 2 * DAY))?.items).toEqual([cell()]);
  });

  it("is none when it was never read", async () => {
    down = true;
    expect(await libraryList(NOW)).toBeNull();
  });

  it("is none when the answer is something else, such as a sign-in page of a hotel", async () => {
    served.set("/list.json", Buffer.from("<html>Sign in</html>"));
    expect(await libraryList(NOW)).toBeNull();
  });

  it("leaves out what this app doesn't know, and keeps the rest", () => {
    expect(LibraryList.parse({ format: 1, items: [{ kind: "shader", id: "toon" }, cell()] }).items).toEqual([cell()]);
  });

  it.each(["../motion.json", "/etc/hosts", "a/../../b", "a\\b", "C:/x", "a//b", ".hidden", "a/b."])("leaves out a sample with a file at %j", (bad) => {
    expect(LibraryList.parse({ format: 1, items: [cell({ files: [{ ...motion, path: bad }] })] }).items).toEqual([]);
  });

  it("leaves out a sample whose file doesn't come over https", () => {
    expect(LibraryList.parse({ format: 1, items: [cell({ files: [{ ...motion, url: "http://example.com/motion.json" }] })] }).items).toEqual([]);
  });
});

describe("a sample", () => {
  it("is downloaded whole, unpacked, and tells how far it is", async () => {
    const seen: number[] = [];
    expect(await sampleHere(cell())).toBe(false);
    await downloadSample(cell(), { onProgress: (done) => seen.push(done) });
    expect(await sampleHere(cell())).toBe(true);
    expect(await readFile(path.join(sampleFolder(cell()), "module/source/rev01/model.step"))).toEqual(STEP);
    expect(seen.at(-1)).toBe(sampleSize(cell()));
  });

  it("is not downloaded again while it is here, and takes the place of an older edition", async () => {
    await downloadSample(cell({ edition: 1 }));
    asked = [];
    await downloadSample(cell({ edition: 1 }));
    expect(asked).toEqual([]);
    await downloadSample(cell());
    expect(await readdir(path.dirname(sampleFolder(cell())))).toEqual(["2"]);
  });

  it.each([
    ["has another hash", { ...step, sha256: "0".repeat(64) }, "not the one Kinemate expects"],
    ["is bigger than it says", { ...step, size: step.size - 1 }, "not the one Kinemate expects"],
    ["unpacks to more than it says", { ...step, unpacked: STEP.length - 1 }, "not the one Kinemate expects"],
    ["stops halfway", { ...step, url: `${host}/cut.gz` }, "stopped short"],
    ["is gone", { ...step, url: `${host}/gone` }, "answered 404"],
  ])("leaves nothing behind when a file %s", async (_, bad, why) => {
    await expect(downloadSample(cell({ files: [motion, bad] }))).rejects.toThrow(why);
    expect(await sampleHere(cell())).toBe(false);
    expect(await readdir(path.dirname(sampleFolder(cell())))).toEqual([]);
  });

  it("clears what a closed app left of a download", async () => {
    await mkdir(`${sampleFolder(cell())}.part`, { recursive: true });
    await removeUnfinishedSamples();
    expect(await readdir(path.dirname(sampleFolder(cell())))).toEqual([]);
  });
});

describe("opening a sample", () => {
  it("makes a workspace of its own each time, and leaves the download as it was", async () => {
    await downloadSample(cell());
    const parent = path.join(home, "work");
    await mkdir(parent);
    const first = await openSample(cell(), parent);
    const second = await openSample(cell(), parent);
    expect((await readdir(parent)).sort()).toEqual(["Cell 2.kinemate", "Cell.kinemate"]);
    expect(first.workspaceId).not.toBe(second.workspaceId);
    const root = await findWorkspacePath(first.workspaceId);
    expect((await listModules(root)).modules.map((module) => module.id)).toEqual([first.moduleId]);
    expect(await readFile(path.join(root, "modules", first.moduleId, "source/rev01/model.step"))).toEqual(STEP);
    expect(await sampleHere(cell())).toBe(true);
  });

  it("leaves no workspace behind when the sample can't be copied", async () => {
    const parent = path.join(home, "work");
    await mkdir(parent);
    await expect(openSample(cell(), parent)).rejects.toThrow();
    expect(await readdir(parent)).toEqual([]);
  });
});

describe("a sample's recorded run", () => {
  const way = { answer: "One carton", seconds: 340, after: [{ type: "text", text: "Done." }] };
  const recording = { format: 1, sha256: sha(STEP), model: "a-model", before: [{ type: "text", text: "I look." }], question: "What?" };

  it("is there only for the STEP file it is about", async () => {
    await downloadSample(cell());
    await writeFile(path.join(sampleFolder(cell()), "recording.json"), JSON.stringify({ ...recording, ways: [{ ...way, proposal: { belts: [], groups: [], stations: [], cycle: [] } }] }));
    expect(await recordingOf("cell", sha(STEP))).toMatchObject({ question: "What?" });
    expect(await recordingOf("cell", sha(MOTION))).toBeUndefined();
    expect(await recordingOf("other", sha(STEP))).toBeUndefined();
  });
});
