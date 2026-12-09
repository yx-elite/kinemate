import { mkdtemp, readdir, rm, truncate, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { AppSettings, DEFAULT_SETTINGS } from "@kinemate/schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InvalidFileError } from "../errors.ts";

const fsFailures = vi.hoisted(() => ({ rename: null as NodeJS.ErrnoException | null }));
vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof import("node:fs/promises")>();
  return {
    ...real,
    rename: async (from: string, to: string) => {
      if (fsFailures.rename) throw fsFailures.rename;
      return real.rename(from, to);
    },
  };
});

const { readJson } = await import("./read-json.ts");
const { writeJsonSafely } = await import("./write-json-safely.ts");

async function tempFile(): Promise<string> {
  return path.join(await mkdtemp(path.join(os.tmpdir(), "km-write-")), "settings.json");
}

afterEach(() => {
  fsFailures.rename = null;
});

describe("writeJsonSafely", () => {
  it("writes a file that reads back the same", async () => {
    const file = await tempFile();
    await writeJsonSafely(file, AppSettings, { ...DEFAULT_SETTINGS, theme: "dark" });
    expect(await readJson(file, AppSettings)).toEqual({ ...DEFAULT_SETTINGS, theme: "dark" });
  });

  it("leaves the old file whole when stopped halfway", async () => {
    const file = await tempFile();
    await writeJsonSafely(file, AppSettings, { ...DEFAULT_SETTINGS, theme: "light" });

    fsFailures.rename = Object.assign(new Error("crash"), { code: "EIO" });
    await expect(writeJsonSafely(file, AppSettings, { ...DEFAULT_SETTINGS, theme: "dark" })).rejects.toThrow("crash");

    expect(await readJson(file, AppSettings)).toEqual({ ...DEFAULT_SETTINGS, theme: "light" });
    expect(await readdir(path.dirname(file))).toEqual(["settings.json"]);
  });

  it("refuses data that doesn't match the shape, and writes nothing", async () => {
    const file = await tempFile();
    const bad = { ...DEFAULT_SETTINGS, theme: "purple" } as unknown as AppSettings;
    await expect(writeJsonSafely(file, AppSettings, bad)).rejects.toMatchObject({ code: "INVALID_FILE", field: "theme" });
    expect(await readdir(path.dirname(file))).toEqual([]);
  });
});

describe("readJson", () => {
  it("names the wrong field", async () => {
    const file = await tempFile();
    await writeFile(file, JSON.stringify({ ...DEFAULT_SETTINGS, theme: "purple" }));
    await expect(readJson(file, AppSettings)).rejects.toMatchObject({ code: "INVALID_FILE", field: "theme" });
  });

  it("gives NewerFormatError for a file from a newer Kinemate", async () => {
    const file = await tempFile();
    await writeFile(file, JSON.stringify({ ...DEFAULT_SETTINGS, format: 2 }));
    await expect(readJson(file, AppSettings)).rejects.toMatchObject({ name: "NewerFormatError", code: "NEWER_FORMAT" });
  });

  it("returns undefined when the file doesn't exist", async () => {
    expect(await readJson(path.join(os.tmpdir(), "km-missing", "nope.json"), AppSettings)).toBeUndefined();
  });

  it("says so when the file isn't JSON", async () => {
    const file = await tempFile();
    await writeFile(file, "{ not json");
    await expect(readJson(file, AppSettings)).rejects.toMatchObject({ code: "INVALID_FILE" });
  });

  it("refuses a file far too big to be a Kinemate file, such as one a teammate wrote to fill your memory", async () => {
    const file = await tempFile();
    await writeFile(file, "");
    // Longer than any text JavaScript can hold. The disk keeps no data for it.
    await truncate(file, 600 * 2 ** 20);
    try {
      await expect(readJson(file, AppSettings)).rejects.toBeInstanceOf(InvalidFileError);
    } finally {
      await rm(file);
    }
  });
});
