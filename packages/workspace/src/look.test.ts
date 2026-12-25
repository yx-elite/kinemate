import { mkdir, readFile, writeFile } from "node:fs/promises";
import { beforeEach, describe, expect, it } from "vitest";
import { LockLostError } from "./errors.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { releaseLock, takeLock } from "./lock/take-lock.ts";
import { changeLook, readLook } from "./look.ts";
import { modulePaths } from "./paths.ts";
import { readPlacement, savePlacement } from "./placement.ts";
import { FIRST_TOUR, OldLookFile } from "@kinemate/schema";
import { tempFolder } from "./test-helpers.ts";

let root: string;
beforeEach(async () => {
  root = await tempFolder("look");
  await mkdir(modulePaths(root, "infeed").root, { recursive: true });
});

const light = { scene: "warehouse" } as const;

/** Takes the lock, saves the light and checks that it was kept. Returns the lock. */
async function lightKept() {
  const held = await takeLock(root, "infeed");
  await changeLook(held, (look) => ({ ...look, light }));
  expect(await readLook(root, "infeed")).toEqual({ format: 1, light });
  return held;
}

/** A lock on the module that was let go, and that someone else then took. */
async function takenOver() {
  const held = await takeLock(root, "infeed");
  await releaseLock(held);
  await takeLock(root, "infeed", { user: "Engineer B", computer: "Computer B" });
  return held;
}

describe("look.json", () => {
  it("reads as nothing chosen until the builder changes it, and then keeps the change", async () => {
    expect(await readLook(root, "infeed")).toEqual({ format: 1 });
    await lightKept();
  });

  it("writes nothing once someone took over", async () => {
    const held = await takenOver();
    await expect(changeLook(held, (look) => ({ ...look, light }))).rejects.toBeInstanceOf(LockLostError);
    expect(await readLook(root, "infeed")).toEqual({ format: 1 });
  });

  it("keeps the tour of a file from before there were several as the first one, at the next change of anything", async () => {
    const { look: file } = modulePaths(root, "infeed");
    await writeFile(file, JSON.stringify({ format: 1, tour: { look: "caption" } }));
    await changeLook(await takeLock(root, "infeed"), (look) => ({ ...look, light }));
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({ format: 1, light, tours: [{ id: FIRST_TOUR, look: "caption" }] });
  });
});

describe("placement.json", () => {
  it("reads as nothing chosen until the builder saves it, and then keeps it", async () => {
    expect(await readPlacement(root, "infeed")).toEqual({ format: 1 });
    const held = await takeLock(root, "infeed");
    await savePlacement(held, { format: 1, up: "y", front: "-x", floor: -12.5 });
    expect(await readPlacement(root, "infeed")).toEqual({ format: 1, up: "y", front: "-x", floor: -12.5 });
  });

  it("writes nothing once someone took over", async () => {
    const held = await takenOver();
    await expect(savePlacement(held, { format: 1, up: "y" })).rejects.toBeInstanceOf(LockLostError);
    expect(await readPlacement(root, "infeed")).toEqual({ format: 1 });
  });

  it("takes the up axis from an older look.json, and keeps it when the look is saved without it", async () => {
    const paths = modulePaths(root, "infeed");
    await writeJsonSafely(paths.look, OldLookFile, { format: 1, up: "y" });
    expect(await readPlacement(root, "infeed")).toEqual({ format: 1, up: "y" });
    const held = await lightKept();
    expect(await readPlacement(root, "infeed")).toEqual({ format: 1, up: "y" });
    // A later save wins.
    await savePlacement(held, { format: 1, up: "z" });
    expect(await readPlacement(root, "infeed")).toEqual({ format: 1, up: "z" });
  });
});
