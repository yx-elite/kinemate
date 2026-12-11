import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createWorkspace, ModuleNotFoundError } from "@kinemate/workspace";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DELETE as deleteVersion } from "@/app/api/workspaces/[id]/modules/[module]/versions/[version]/route";
import { moduleOf } from "./module-ref";

let home: string;

beforeEach(async () => {
  home = await mkdtemp(path.join(os.tmpdir(), "km-module-ref-"));
  vi.stubEnv("KINEMATE_HOME", home);
  vi.stubEnv("PORT", "3000");
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

// Next.js hands a route its dynamic parts already decoded, so "%2F" in the address arrives as "/".
it("refuses a module id that would reach outside the workspace", async () => {
  for (const moduleParam of ["..", "../outside", "a/b", "a\\b", "", ".hidden"]) {
    await expect(moduleOf({ id: crypto.randomUUID(), module: moduleParam })).rejects.toBeInstanceOf(ModuleNotFoundError);
  }
});

it("takes a module id with a % sign as it is, without decoding it again", async () => {
  const workspace = await createWorkspace(home, "Line");
  expect(await moduleOf({ id: workspace.id, module: "50%" })).toEqual({ root: workspace.path, moduleId: "50%" });
  expect(await moduleOf({ id: workspace.id, module: "a%41" })).toEqual({ root: workspace.path, moduleId: "a%41" });
});

it("answers a version id with a % sign as a version like any other, not as a crash", async () => {
  const workspace = await createWorkspace(home, "Line");
  const request = new Request("http://127.0.0.1:3000/api/x", {
    method: "DELETE",
    headers: { host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000", "content-type": "application/json" },
    body: JSON.stringify({ window: crypto.randomUUID() }),
  });
  const answer = await deleteVersion(request, { params: Promise.resolve({ id: workspace.id, module: "infeed", version: "%zz" }) });
  expect(answer.status).toBe(409);
  expect((await answer.json()).error.code).toBe("NOT_BUILDING");
});
