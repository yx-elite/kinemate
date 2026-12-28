import { mkdir, utimes } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { EMPTY_MOTION } from "@kinemate/schema";
import { beforeEach, describe, expect, it } from "vitest";
import { publishModel } from "./cache.ts";
import { recordEvent } from "./history.ts";
import { moduleChangedAt, moduleFilesStamp } from "./list-modules.ts";
import { releaseLock, takeLock } from "./lock/take-lock.ts";
import { changeLook } from "./look.ts";
import { saveMotion } from "./motion.ts";
import { saveProposal } from "./proposals.ts";
import { modulePaths } from "./paths.ts";
import { savePlacement } from "./placement.ts";
import { importStep } from "./revisions.ts";
import { finishedModel, stepText, tempFolder, tree, useTempHome } from "./test-helpers.ts";
import { deleteVersion, saveVersion, setVersionNote } from "./versions.ts";

// Imports also keep a local copy, which must never land in your real cache folder.
useTempHome();
let root: string;
beforeEach(async () => {
  root = await tempFolder("changed");
  await mkdir(modulePaths(root, "infeed").root, { recursive: true });
});

/** Sets every file of the module back to the year 2000, so the next write moves the time however fast the disk is. */
async function backdate() {
  const folder = modulePaths(root, "infeed").root;
  const old = new Date("2000-01-01T00:00:00Z");
  await Promise.all((await tree(folder)).map((name) => utimes(path.join(folder, name), old, old)));
}

async function withImportedStep() {
  await Promise.all([mkdir(modulePaths(root, "infeed").source), mkdir(modulePaths(root, "infeed").versions)]);
  const held = await takeLock(root, "infeed");
  await importStep(held, { name: "a.step", body: Readable.from([stepText("a")]) });
  return held;
}

describe("moduleChangedAt", () => {
  it("moves after the builder changes the look, the motion, the placement, the history or the proposals", async () => {
    const held = await takeLock(root, "infeed");
    const writes = [
      () => changeLook(held, (look) => ({ ...look, light: { scene: "warehouse" } })),
      () => changeLook(held, (look) => ({ ...look, fasteners: { Bolt: true } })),
      () => saveMotion(held, EMPTY_MOTION),
      () => savePlacement(held, { format: 1, up: "y" }),
      () => recordEvent(root, "infeed", { kind: "stop", by: held.lock.builder }),
      () =>
        saveProposal(held, {
          ...{ format: 1, revision: "rev01", sha256: "b".repeat(64), recipe: 1, madeAt: new Date().toISOString(), madeBy: held.lock.builder, hint: "" },
          run: { adapter: "claude-code", model: "claude-opus-5-5", usd: 0, usdExact: true, seconds: 1 },
          proposal: { belts: [], groups: [], stations: [], cycle: [] },
          questions: [],
        }),
    ];
    for (const write of writes) {
      await backdate();
      const before = await moduleChangedAt(root, "infeed");
      await write();
      expect(await moduleChangedAt(root, "infeed")).not.toBe(before);
    }
  });

  it("moves once processing made the 3D model, so a page that read the module before that reads it again", async () => {
    await mkdir(modulePaths(root, "infeed").source, { recursive: true });
    const held = await takeLock(root, "infeed");
    const { revision } = await importStep(held, { name: "a.step", body: Readable.from([stepText("a")]) });
    await backdate();
    const before = await moduleChangedAt(root, "infeed");
    await publishModel(held, "rev01", await finishedModel(revision.sha256));
    expect(await moduleChangedAt(root, "infeed")).not.toBe(before);
  });

  it("moves after a version's note is written, changed or taken away, and after a version is deleted", async () => {
    const held = await withImportedStep();
    await saveVersion(held);
    const changes = [
      () => setVersionNote(held, "v001", "Before the gripper change"),
      () => setVersionNote(held, "v001", "Sent out"),
      () => setVersionNote(held, "v001", null),
      () => deleteVersion(held, "v001"),
    ];
    for (const change of changes) {
      await backdate();
      const before = await moduleChangedAt(root, "infeed");
      await change();
      expect(await moduleChangedAt(root, "infeed")).not.toBe(before);
    }
  });

  it("stays put while nothing changes, also when the lock changes hands", async () => {
    const held = await takeLock(root, "infeed");
    await changeLook(held, (look) => ({ ...look, light: { scene: "warehouse" } }));
    await backdate();
    const before = await moduleChangedAt(root, "infeed");
    await releaseLock(held);
    await takeLock(root, "infeed", { user: "Engineer B", computer: "Computer B" });
    expect(await moduleChangedAt(root, "infeed")).toBe(before);
  });
});

describe("moduleFilesStamp", () => {
  it("changes after look, motion, placement, and version saves and stays put on lock handoff", async () => {
    const held = await withImportedStep();
    const changes = [
      () => changeLook(held, (look) => ({ ...look, light: { scene: "warehouse" } })),
      () => saveMotion(held, EMPTY_MOTION),
      () => savePlacement(held, { format: 1, up: "y" }),
      () => saveVersion(held),
    ];
    for (const change of changes) {
      const before = await moduleFilesStamp(root, "infeed");
      await change();
      expect(await moduleFilesStamp(root, "infeed")).not.toBe(before);
    }
    const steady = await moduleFilesStamp(root, "infeed");
    await releaseLock(held);
    await takeLock(root, "infeed", { user: "Engineer B", computer: "Computer B" });
    expect(await moduleFilesStamp(root, "infeed")).toBe(steady);
  });
});
