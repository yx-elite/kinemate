import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { asIs } from "@kinemate/words";
import { describe, expect, it } from "vitest";
import type { SpeechModel } from "./catalog.ts";
import { deleteModelFiles, downloadModel, installedModels, modelPath, speechModelsFolder } from "./files.ts";
import { localServer, useTempHome } from "./test-helpers.ts";

const FILE = Buffer.from("a tiny pretend speech model ".repeat(2000));

/** A catalog entry for the tiny file the local server hands out. */
const tiny = (change: Partial<SpeechModel> = {}): SpeechModel => ({
  id: "tiny",
  name: "Tiny",
  note: asIs("Test."),
  repo: "people/tiny-gguf",
  revision: "abc123",
  file: "tiny.gguf",
  size: FILE.length,
  sha256: createHash("sha256").update(FILE).digest("hex"),
  quality: "fair",
  licence: "MIT",
  englishOnly: false,
  ...change,
});

// It serves the file at the same path as Hugging Face, slowly when asked, so a download can be cancelled.
const host = await localServer((request, response) => {
  if (!request.url?.startsWith("/people/tiny-gguf/resolve/abc123/tiny.gguf")) return response.writeHead(404).end();
  response.writeHead(200, { "content-length": FILE.length });
  if (!request.url.includes("slow")) return response.end(FILE);
  response.write(FILE.subarray(0, 1000));
  setTimeout(() => response.end(FILE.subarray(1000)), 2000);
});

describe("speech model files", () => {
  const home = useTempHome();

  it("live in speech-models, one folder per model", () => {
    expect(speechModelsFolder()).toBe(path.join(home(), "speech-models"));
    expect(modelPath(tiny())).toBe(path.join(home(), "speech-models", "tiny", "tiny.gguf"));
  });

  it("downloads a model, checks it, and lists it as here", async () => {
    const seen: number[] = [];
    await downloadModel(tiny(), { host, onProgress: (done) => seen.push(done) });
    expect(await readFile(modelPath(tiny()))).toEqual(FILE);
    expect(seen.at(-1)).toBe(FILE.length);
    expect(await installedModels([tiny()])).toEqual(new Set(["tiny"]));
    await deleteModelFiles(tiny());
    expect(await installedModels([tiny()])).toEqual(new Set());
  });

  it("deletes a download whose hash is wrong, and keeps nothing", async () => {
    const wrong = tiny({ sha256: "0".repeat(64) });
    await expect(downloadModel(wrong, { host })).rejects.toThrow("not the one Kinemate expects");
    expect(await readdir(path.join(home(), "speech-models", "tiny"))).toEqual([]);
  });

  it("deletes a download that came short", async () => {
    await expect(downloadModel(tiny({ size: FILE.length + 1 }), { host })).rejects.toThrow("stopped short");
    expect(await readdir(path.join(home(), "speech-models", "tiny"))).toEqual([]);
  });

  it("says when the server has no such file", async () => {
    await expect(downloadModel(tiny({ revision: "gone" }), { host })).rejects.toThrow("answered 404");
  });

  it("deletes its part file when cancelled", async () => {
    const cancel = new AbortController();
    const going = downloadModel(tiny({ file: "tiny.gguf?slow" }), { host, signal: cancel.signal, onProgress: () => cancel.abort() });
    await expect(going).rejects.toThrow();
    expect(await readdir(path.join(home(), "speech-models", "tiny"))).toEqual([]);
  });
});
