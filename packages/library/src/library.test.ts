import { createHash } from "node:crypto";
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { LibraryList, type LibrarySample } from "@kinemate/schema";
import { findWorkspacePath, listModules } from "@kinemate/workspace";
import { zipSync } from "fflate";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { libraryList } from "./list.ts";
import { openSample, recordingOf } from "./open-sample.ts";
import { downloadSample, editionHere, removeSample, removeUnfinishedSamples, roomFor, sampleFolder, sampleHere, samplePicture } from "./samples.ts";
import { unzip } from "./unzip.ts";

const STEP = Buffer.from("ISO-10303-21; ".repeat(5000));
const MOTION = Buffer.from("{}");
const FILES = { "module/source/rev01/model.step": STEP, "module/motion.json": MOTION };
const zipped = (files: Record<string, Buffer>) => Buffer.from(zipSync(files));
const ZIP = zipped(FILES);
const served = new Map<string, Buffer>([["/cell.zip", ZIP], ["/cut.zip", ZIP.subarray(0, 40)]]);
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
const zip = { url: `${host}/cell.zip`, size: ZIP.length, sha256: sha(ZIP), unpacked: STEP.length + MOTION.length };
const cell = (change: Partial<LibrarySample> = {}): LibrarySample => ({ kind: "sample", id: "cell", edition: 2, name: { en: "Cell" }, zip, ...change });
/** The sample with another zip, which the list names rightly. */
const cellOf = (bytes: Buffer, unpacked = 1000) => {
  served.set("/other.zip", bytes);
  return cell({ zip: { url: `${host}/other.zip`, size: bytes.length, sha256: sha(bytes), unpacked } });
};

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
const VERSION = "0.1.1";

describe("the list", () => {
  it("is asked for once a day, not each time", async () => {
    expect(await libraryList(VERSION, NOW)).toEqual({ format: 1, items: [cell()] });
    await libraryList(VERSION, NOW + DAY - 1);
    expect(asked).toHaveLength(1);
    await libraryList(VERSION, NOW + DAY);
    expect(asked).toHaveLength(2);
  });

  it("is asked for again by another version of Kinemate, which shows the one from before while the internet is away", async () => {
    await libraryList(VERSION, NOW);
    served.set("/list.json", Buffer.from(JSON.stringify({ format: 1, items: [cell(), cell({ id: "vehicle" })] })));
    down = true;
    expect((await libraryList("0.1.2", NOW + 1))?.items).toEqual([cell()]);
    down = false;
    expect((await libraryList("0.1.2", NOW + 2))?.items).toHaveLength(2);
    await libraryList("0.1.2", NOW + 3);
    expect(asked).toHaveLength(3);
  });

  it("is read as Kinemate 0.1.1 kept it, which didn't say its version, and asked for again", async () => {
    await mkdir(path.join(home, "library"));
    await writeFile(path.join(home, "library", "list.json"), JSON.stringify({ format: 1, from: `${host}/list.json`, askedAt: new Date(NOW).toISOString(), list: { format: 1, items: [cell({ id: "older" })] } }));
    down = true;
    expect((await libraryList(VERSION, NOW + 1))?.items).toEqual([cell({ id: "older" })]);
    down = false;
    expect((await libraryList(VERSION, NOW + 2))?.items).toEqual([cell()]);
  });

  it("stays the one from before while the internet is away", async () => {
    await libraryList(VERSION, NOW);
    down = true;
    expect((await libraryList(VERSION, NOW + 2 * DAY))?.items).toEqual([cell()]);
  });

  it("is none when it was never read", async () => {
    down = true;
    expect(await libraryList(VERSION, NOW)).toBeNull();
  });

  it("is none when the answer is something else, such as a sign-in page of a hotel", async () => {
    served.set("/list.json", Buffer.from("<html>Sign in</html>"));
    expect(await libraryList(VERSION, NOW)).toBeNull();
  });

  it("leaves out what this app doesn't know, and keeps the rest", () => {
    expect(LibraryList.parse({ format: 1, items: [{ kind: "shader", id: "toon" }, cell()] }).items).toEqual([cell()]);
  });

  it("leaves out a sample whose zip doesn't come over https", () => {
    expect(LibraryList.parse({ format: 1, items: [cell({ zip: { ...zip, url: "http://example.com/cell.zip" } })] }).items).toEqual([]);
  });
});

const fixture = async (name: string): Promise<unknown> => JSON.parse(await readFile(path.join(import.meta.dirname, "..", "test", name), "utf8"));

describe("the published list, in any Kinemate", () => {
  /**
   * How Kinemate 0.1.0 reads the list, word for word. People still have it, so never change this copy. It offers the
   * first sample only, and runs its guide on it.
   */
  const name = z.object({ en: z.string().min(1).max(40) }).catchall(z.string().min(1).max(40));
  const url = z.url().refine((text) => /^(https:|http:\/\/127\.0\.0\.1[:/])/.test(text));
  const file = z.object({ url, size: z.number().int().positive(), sha256: z.string().regex(/^[0-9a-f]{64}$/), unpacked: z.number().int().positive() });
  const sample = z.object({ kind: z.literal("sample"), id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), edition: z.number().int().positive(), name, zip: file });
  const ListIn010 = z.object({ format: z.literal(1), items: z.array(z.unknown()).transform((items) => items.flatMap((item) => sample.safeParse(item).data ?? [])) });

  it("from the days of 0.1.0, with one machine and none of the newer facts, is read whole", async () => {
    const list = LibraryList.parse(await fixture("list-as-in-0.1.0.json"));
    expect(list).toEqual(await fixture("list-as-in-0.1.0.json"));
    expect(list.items).toHaveLength(1);
  });

  it("with more machines and facts is read whole, but for a kind this app doesn't know", async () => {
    const written = (await fixture("list-with-three.json")) as { items: unknown[] };
    expect(LibraryList.parse(written)).toEqual({ ...written, items: written.items.slice(0, 3) });
  });

  it("with more machines still opens in 0.1.0, with the palletizing cell first and the same download", async () => {
    const before = ListIn010.parse(await fixture("list-as-in-0.1.0.json"));
    const now = ListIn010.parse(await fixture("list-with-three.json"));
    expect(now.items).toHaveLength(3);
    expect(now.items[0]).toEqual(before.items[0]);
  });

  it("says of a machine 0.1.0 can't open that it is no sample, so only newer ones show it", () => {
    const several = { ...cell({ id: "several-cycles", motions: 3 }), kind: "machine" as const };
    const items = [cell(), several];
    expect(ListIn010.parse({ format: 1, items }).items.map(({ id }) => id)).toEqual(["cell"]);
    expect(LibraryList.parse({ format: 1, items }).items).toEqual(items);
  });

  it("keeps a machine with a wrong fact, without that fact", () => {
    const wrong = { model: "", about: "no languages", parts: -1, motions: 0, guide: "yes", tags: { kind: "Big Cell" }, picture: { light: { url: "http://example.com/a.webp" } } };
    expect(LibraryList.parse({ format: 1, tags: "none", items: [{ ...cell(), ...wrong, author: "Kinemate" }] })).toEqual({ format: 1, items: [cell({ author: "Kinemate" })] });
  });
});

describe("a sample", () => {
  it("is downloaded whole, unpacked, and tells how far it is", async () => {
    const seen: number[] = [];
    expect(await sampleHere(cell())).toBe(false);
    await downloadSample(cell(), { onProgress: (done) => seen.push(done) });
    expect(await sampleHere(cell())).toBe(true);
    expect(await readFile(path.join(sampleFolder(cell()), "module/source/rev01/model.step"))).toEqual(STEP);
    expect(await readdir(sampleFolder(cell()))).toEqual(["module"]);
    expect(seen.at(-1)).toBe(ZIP.length);
  });

  it("is not downloaded again while it is here, and takes the place of an older edition", async () => {
    await downloadSample(cell({ edition: 1 }));
    asked = [];
    await downloadSample(cell({ edition: 1 }));
    expect(asked).toEqual([]);
    await downloadSample(cell());
    expect(await readdir(path.dirname(sampleFolder(cell())))).toEqual(["2"]);
  });

  it("of an older edition, from a copy of Kinemate with an older list, never takes a newer one away", async () => {
    await downloadSample(cell());
    await downloadSample(cell({ edition: 1 }));
    expect((await readdir(path.dirname(sampleFolder(cell())))).sort()).toEqual(["1", "2"]);
  });

  it("says which edition is here, and goes when you remove it", async () => {
    expect(await editionHere("cell")).toBeUndefined();
    await downloadSample(cell({ edition: 1 }));
    await downloadSample(cell({ id: "other" }));
    expect(await editionHere("cell")).toBe(1);
    // The list has edition 2 by now.
    await removeSample(cell());
    expect(await editionHere("cell")).toBeUndefined();
    expect(await editionHere("other")).toBe(2);
  });

  describe.skipIf(process.platform === "win32" || process.getuid?.() === 0)("when a file of it can't be deleted", () => {
    /** Keeps what is in `folder` from being deleted or renamed, as Windows does with a file another program reads. */
    const held = async (folder: string) => {
      await chmod(folder, 0o500);
      return () => chmod(folder, 0o700);
    };
    const inCell = () => readdir(path.dirname(sampleFolder(cell())));

    it("is gone all the same, and the rest of its files goes the next time you remove it", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      await downloadSample(cell());
      await held(path.join(sampleFolder(cell()), "module/source/rev01"));
      await removeSample(cell());
      expect(await sampleHere(cell())).toBe(false);
      expect(await editionHere("cell")).toBeUndefined();
      const [left, ...others] = await inCell();
      expect([left, others]).toEqual([expect.stringMatching(/\.part$/), []]);

      await chmod(path.join(path.dirname(sampleFolder(cell())), left, "module/source/rev01"), 0o700);
      await downloadSample(cell());
      await removeSample(cell());
      expect(await inCell()).toEqual([]);
    });

    it("stays whole when its folder can't be taken away at all, and says so", async () => {
      await downloadSample(cell());
      const letGo = await held(path.dirname(sampleFolder(cell())));
      await expect(removeSample(cell())).rejects.toThrow();
      await letGo();
      expect(await readFile(path.join(sampleFolder(cell()), "module/source/rev01/model.step"))).toEqual(STEP);
      expect(await readFile(path.join(sampleFolder(cell()), "module/motion.json"))).toEqual(MOTION);
    });
  });

  it("needs room for its zip and for what comes out of it", async () => {
    expect(await roomFor(cell())).toMatchObject({ needs: zip.size + zip.unpacked, enough: true });
    expect(await roomFor(cell({ zip: { ...zip, unpacked: 1e18 } }))).toMatchObject({ enough: false });
  });

  it("has a picture for each theme, which is asked for once and then shows with no internet", async () => {
    const [light, dark] = [Buffer.from("a light picture"), Buffer.from("a dark one")];
    served.set("/light.webp", light).set("/dark.webp", dark);
    const small = (name: string, bytes: Buffer) => ({ url: `${host}/${name}.webp`, size: bytes.length, sha256: sha(bytes) });
    const shown = cell({ picture: { light: small("light", light), dark: small("dark", dark) } });
    expect(await samplePicture(shown, "light")).toEqual(light);
    expect(asked).toEqual(["/light.webp"]);
    down = true;
    expect(await samplePicture(shown, "light")).toEqual(light);
    await expect(samplePicture(shown, "dark")).rejects.toThrow("answered 503");
    expect(await samplePicture(cell(), "light")).toBeNull();
  });

  const nothingLeft = async () => {
    expect(await sampleHere(cell())).toBe(false);
    expect(await readdir(path.dirname(sampleFolder(cell())))).toEqual([]);
  };

  it.each([
    ["has another hash", { sha256: "0".repeat(64) }, "not the one Kinemate expects"],
    ["is bigger than it says", { size: ZIP.length - 1 }, "not the one Kinemate expects"],
    ["unpacks to more than it says", { unpacked: STEP.length }, "not the one Kinemate expects"],
    ["stops halfway", { url: `${host}/cut.zip` }, "stopped short"],
    ["is gone", { url: `${host}/gone` }, "answered 404"],
  ])("leaves nothing behind when its zip %s", async (_, bad, why) => {
    await expect(downloadSample(cell({ zip: { ...zip, ...bad } }))).rejects.toThrow(why);
    await nothingLeft();
  });

  it.each(["../motion.json", "../../../settings.json", "/etc/hosts", "a/../../b", "a\\..\\..\\b", "C:/x", "a//b", ".hidden", "a/b."])("refuses a zip with a file at %j", async (bad) => {
    await expect(downloadSample(cellOf(zipped({ "module/motion.json": MOTION, [bad]: MOTION })))).rejects.toThrow("not the one Kinemate expects");
    await nothingLeft();
    expect((await readdir(home, { recursive: true })).filter((name) => /motion|settings|hidden/.test(name))).toEqual([]);
  });

  it("refuses a file that is no zip, and one whose entry says less than comes out", async () => {
    await expect(downloadSample(cellOf(Buffer.from("<html>Sign in</html>")))).rejects.toThrow("not the one Kinemate expects");
    const liar = zipped({ "module/model.step": STEP });
    // The size of the only file, in the zip's list of files.
    liar.writeUInt32LE(10, liar.indexOf("PK\x01\x02", 0, "latin1") + 24);
    await expect(downloadSample(cellOf(liar))).rejects.toThrow("not the one Kinemate expects");
    await nothingLeft();
  });

  it("refuses a zip with a damaged file, and one with two names a Mac takes for one", async () => {
    const damaged = zipped({ "module/model.step": STEP });
    // The first bytes of the packed file: 30 bytes and its name stand before them.
    damaged.fill(0xff, 30 + "module/model.step".length, 40 + "module/model.step".length);
    await expect(downloadSample(cellOf(damaged, STEP.length))).rejects.toThrow("not the one Kinemate expects");
    await expect(downloadSample(cellOf(zipped({ "module/A.step": MOTION, "module/a.step": MOTION })))).rejects.toThrow("not the one Kinemate expects");
    await nothingLeft();
  });

  it("stops when you cancel after the last file", async () => {
    const from = path.join(home, "empty.zip");
    await writeFile(from, zipped({ "module/": Buffer.alloc(0) }));
    await expect(unzip(from, home, 1000, AbortSignal.abort())).rejects.toThrow(/abort/i);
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
