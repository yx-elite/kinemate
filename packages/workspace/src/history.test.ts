import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { exists } from "./fs/exists.ts";
import { listHistory, recordEvent } from "./history.ts";
import { modulePaths } from "./paths.ts";
import { tempFolder } from "./test-helpers.ts";

const ADA = { user: "Ada", computer: "Computer A" };

describe("the module's history", () => {
  it("keeps each event in a file of its own, and lists the newest first, as many as asked, with how many there are", async () => {
    const root = await tempFolder("history");
    await mkdir(modulePaths(root, "infeed").root, { recursive: true });
    for (const kind of ["build", "save", "stop"] as const) await recordEvent(root, "infeed", { kind, by: ADA, ...(kind === "save" ? { version: "v001" } : {}) });

    const all = await listHistory(root, "infeed");
    expect(all.total).toBe(3);
    expect(all.events.map((event) => event.kind)).toEqual(["stop", "save", "build"]);
    expect(all.events[1]).toEqual({ id: expect.any(String), kind: "save", at: expect.any(String), by: ADA, version: "v001" });
    expect(await listHistory(root, "infeed", 2)).toMatchObject({ total: 3, events: [{ kind: "stop" }, { kind: "save" }] });
  });

  it("leaves out a file it can't read, and is empty before anything happened", async () => {
    const root = await tempFolder("history");
    expect(await listHistory(root, "infeed")).toEqual({ events: [], total: 0 });
    await mkdir(modulePaths(root, "infeed").root, { recursive: true });
    await recordEvent(root, "infeed", { kind: "build", by: ADA });
    await writeFile(path.join(modulePaths(root, "infeed").history, "2026-12-17T10-00-00-000Z-broken.json"), "{");
    expect((await listHistory(root, "infeed")).events.map((event) => event.kind)).toEqual(["build"]);
  });

  it("never fails the work when the history can't be written", async () => {
    const root = await tempFolder("history");
    // A file where the module's folder should be: nothing can be written under it.
    await mkdir(path.dirname(modulePaths(root, "infeed").root), { recursive: true });
    await writeFile(modulePaths(root, "infeed").root, "");
    await expect(recordEvent(root, "infeed", { kind: "build", by: ADA })).resolves.toBeUndefined();
  });

  it("never makes the folder of a module someone deleted again", async () => {
    const root = await tempFolder("history");
    await recordEvent(root, "infeed", { kind: "stop", by: ADA });
    expect(await exists(modulePaths(root, "infeed").root)).toBe(false);
  });
});
