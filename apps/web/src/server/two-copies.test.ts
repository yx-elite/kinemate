import { type ChildProcess, fork } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { downloadSample, removeUnfinishedSamples, sampleHere } from "@kinemate/library";
import { downloadModel, isInstalled, removeUnfinishedDownloads } from "@kinemate/speech";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { tempHome } from "./temp-home";

const home = tempHome();

/** A zip with one file, `module/a.txt`, which holds "a". */
const FILE = Buffer.from("UEsDBBQAAAAAAAAAIVxDvrfoAQAAAAEAAAAMAAAAbW9kdWxlL2EudHh0YVBLAQIUAxQAAAAAAAAAIVxDvrfoAQAAAAEAAAAMAAAAAAAAAAAAAACAAQAAAABtb2R1bGUvYS50eHRQSwUGAAAAAAEAAQA6AAAAKwAAAAAA", "base64");
const whole = { size: FILE.length, sha256: createHash("sha256").update(FILE).digest("hex") };

/** Each download stops halfway until `finish`. */
let waiting: ServerResponse[] = [];
const finish = () => waiting.splice(0).forEach((response) => response.end(FILE.subarray(10)));
const server = createServer((_, response) => {
  response.writeHead(200, { "content-length": FILE.length });
  response.write(FILE.subarray(0, 10));
  waiting.push(response);
}).listen(0, "127.0.0.1");
await once(server, "listening");
afterAll(() => void server.close());
const host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

const helpers: ChildProcess[] = [];
afterEach(async () => {
  waiting = [];
  await Promise.all(helpers.splice(0).map(crash));
});

/** Ends a program at once, with no time to clean up. */
async function crash(helper: ChildProcess) {
  if (helper.exitCode !== null || helper.signalCode !== null) return;
  helper.kill("SIGKILL");
  await once(helper, "exit");
}

const model = { id: "tiny", name: "Tiny", repo: "a/tiny", revision: "1", file: "tiny.gguf", ...whole };
const sample = { kind: "sample" as const, id: "cell", edition: 2, name: { en: "Cell" }, zip: { url: `${host}/cell.zip`, unpacked: 1, ...whole } };
const KINDS = [
  { kind: "model", item: model, folder: ["speech-models", "tiny"], ends: ["tiny.gguf"], here: () => isInstalled(model), download: () => downloadModel(model, { host }), starts: removeUnfinishedDownloads },
  { kind: "sample", item: sample, folder: ["library", "samples", "cell"], ends: ["2"], here: () => sampleHere(sample), download: () => downloadSample(sample), starts: removeUnfinishedSamples },
];

describe.each(KINDS)("the download of a $kind", ({ kind, item, folder, ends, here, download, starts }) => {
  const files = async () => (await readdir(path.join(home(), ...folder))).sort();

  /** Starts another copy of Kinemate, a program of its own, which is halfway through the download. */
  async function another() {
    const helper = fork(path.join(import.meta.dirname, "..", "..", "test", "stand-in-download.mts"), [kind, JSON.stringify(item), host], { execArgv: [] });
    helpers.push(helper);
    expect(await once(helper, "message")).toEqual(["going", undefined]);
    return helper;
  }

  it("goes on in one copy of Kinemate while another starts, and what a crashed one left goes", async () => {
    const open = await another();
    const crashed = await another();
    await crash(crashed);
    await starts();
    expect(await files()).toHaveLength(1);
    const end = once(open, "message");
    finish();
    expect(await end).toEqual(["whole", undefined]);
    expect(await files()).toEqual(ends);
    expect(await here()).toBe(true);
  });

  it("ends well in two copies at once", async () => {
    const open = await another();
    const own = download();
    await expect.poll(() => waiting.length).toBe(2);
    const end = once(open, "message");
    finish();
    await own;
    expect(await end).toEqual(["whole", undefined]);
    expect(await files()).toEqual(ends);
    expect(await here()).toBe(true);
  });

  it("goes when it is a half one of an older Kinemate, which says no owner", async () => {
    await mkdir(path.join(home(), ...folder), { recursive: true });
    await writeFile(path.join(home(), ...folder, `${ends[0]}.part`), "half");
    await starts();
    expect(await files()).toEqual([]);
  });
});
