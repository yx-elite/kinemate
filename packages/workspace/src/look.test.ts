import { mkdir } from "node:fs/promises";
import { beforeEach, describe, expect, it } from "vitest";
import { LockLostError } from "./errors.ts";
import { releaseLock, takeLock } from "./lock/take-lock.ts";
import { changeLook, readLook } from "./look.ts";
import { modulePaths } from "./paths.ts";
import { tempFolder } from "./test-helpers.ts";

let root: string;
beforeEach(async () => {
  root = await tempFolder("look");
  await mkdir(modulePaths(root, "infeed").root, { recursive: true });
});

describe("look.json", () => {
  it("reads as nothing chosen until the builder changes it, and then keeps the change", async () => {
    expect(await readLook(root, "infeed")).toEqual({ format: 1 });
    const held = await takeLock(root, "infeed");
    await changeLook(held, (look) => ({ ...look, up: "y" }));
    expect(await readLook(root, "infeed")).toEqual({ format: 1, up: "y" });
  });

  it("writes nothing once someone took over", async () => {
    const held = await takeLock(root, "infeed");
    await releaseLock(held);
    await takeLock(root, "infeed", { user: "Engineer B", computer: "Computer B" });
    await expect(changeLook(held, (look) => ({ ...look, up: "y" }))).rejects.toBeInstanceOf(LockLostError);
    expect(await readLook(root, "infeed")).toEqual({ format: 1 });
  });
});
