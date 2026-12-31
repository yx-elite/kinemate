import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { programOf } from "../acp/test-helpers.ts";
import { type FakeProgram, writeFakeProgram } from "../testing/index.ts";
import { scratchFolder } from "../testing/scratch.ts";
import { codexAdapter } from "./adapter.ts";
import { CODEX_PATH_VARIABLE } from "./checks.ts";
import * as home from "./home.ts";
import { withCodex } from "./probe.ts";

// Holds back the making of a probe's Codex folder while a test says so.
const gate = vi.hoisted(() => ({ held: undefined as Promise<void> | undefined }));
vi.mock("./home.ts", async (original) => {
  const real = await original<typeof home>();
  return { ...real, prepareHome: async (...args: Parameters<typeof real.prepareHome>) => (await gate.held, real.prepareHome(...args)), keepRefreshedSignIn: vi.fn(real.keepRefreshedSignIn) };
});

let scratch: string;
let fake: FakeProgram;
beforeAll(async () => {
  scratch = await scratchFolder();
  await mkdir(path.join(scratch, "yours"));
  fake = await writeFakeProgram(scratch, "codex", []);
});
afterEach(() => vi.unstubAllEnvs());

const ANY = { type: "send", label: "any", frame: "<any>" };
const answer = (id: number, result: unknown) => ({ type: "receive", label: "answer", frame: { id, result }, afterMs: 0 });
const OPENED = [ANY, answer(0, { userAgent: "kinemate/0.178.0" }), ANY];

/** Makes the fake Codex play `entries` from its next start on, with `stderr` on its error output. */
async function plays(entries: object[], stderr?: string) {
  const file = path.join(scratch, `${Math.random().toString(36).slice(2)}.ndjson`);
  const lines = [{ type: "transcript", protocol: "codex-app-server", provider: "codex", version: "0.178.0", scenario: "test", note: "Written by hand." }, ...entries];
  await writeFile(file, lines.map((line) => JSON.stringify(line)).join("\n"));
  await fake.answer([{ transcript: file, ...(stderr && { stderr }) }]);
}

describe("a short-lived Codex", () => {
  it("says why Codex ended in the middle of a turn, instead of waiting out the time", async () => {
    await plays([...OPENED, ANY, answer(1, { thread: { id: "t1" } }), ANY, answer(2, {}), { type: "exit", status: 1 }], "Out of memory.\n");
    const started = performance.now();
    await expect(withCodex(programOf(fake), { yourHome: path.join(scratch, "yours") }, 20_000, ({ ask }) => ask("Reply with the single word: ready."))).rejects.toThrow("Out of memory.");
    expect(performance.now() - started).toBeLessThan(10_000);
  }, 30_000);

  it("tells the model that answered and the tokens it used, for the test question's cost", async () => {
    const note = (method: string, params: object) => ({ type: "receive", label: method, frame: { method, params }, afterMs: 0 });
    const total = { totalTokens: 1290, inputTokens: 1200, cachedInputTokens: 800, cacheWriteInputTokens: 0, outputTokens: 90, reasoningOutputTokens: 30 };
    await plays([
      ...OPENED,
      ANY,
      answer(1, { thread: { id: "t1" }, model: "gpt-6.2-sol" }),
      ANY,
      answer(2, {}),
      note("item/agentMessage/delta", { threadId: "t1", turnId: "u1", itemId: "m1", delta: "ready" }),
      note("thread/tokenUsage/updated", { threadId: "t1", turnId: "u1", tokenUsage: { total, last: total } }),
      note("turn/completed", { threadId: "t1", turn: { id: "u1", status: "completed", error: null } }),
    ]);
    const asked = await withCodex(programOf(fake), { yourHome: path.join(scratch, "yours") }, 20_000, ({ ask }) => ask("Reply with the single word: ready."));
    expect(asked).toEqual({ said: "ready", model: "gpt-6.2-sol", tokens: { in: 400, out: 90, cacheRead: 800, cacheWrite: 0 } });
  }, 30_000);

  it("never starts Codex once its time ran out while its folder was still being made, and forgets that folder", async () => {
    let release = () => {};
    gate.held = new Promise((resolve) => (release = resolve));
    const before = (await fake.calls()).length;
    vi.mocked(home.keepRefreshedSignIn).mockClear();
    try {
      await expect(withCodex(programOf(fake), { yourHome: path.join(scratch, "yours") }, 50, async () => "done")).rejects.toThrow();
      release();
      await new Promise((resolve) => setTimeout(resolve, 500));
      // Else the next runs would go on looking for a renewed sign-in in it.
      expect(home.keepRefreshedSignIn).toHaveBeenCalledOnce();
      expect((await fake.calls()).length).toBe(before);
    } finally {
      release();
      gate.held = undefined;
    }
  });
});

describe("connecting to Codex", () => {
  it("sees a sign-in at once, never the signed-out answer from before it", async () => {
    vi.stubEnv(CODEX_PATH_VARIABLE, programOf(fake));
    vi.stubEnv("CODEX_HOME", path.join(scratch, "yours"));
    // A keychain of the test's own, with no key: a Codex key saved in yours would connect with it at once.
    vi.stubEnv("KINEMATE_KEYCHAIN_SERVICE", `Kinemate tests ${randomUUID()}`);
    const adapter = codexAdapter();
    await plays([...OPENED, ANY, answer(1, { account: null, requiresOpenaiAuth: true })]);
    expect(await adapter.connect()).toHaveProperty("missing");
    await plays([...OPENED, ANY, answer(1, { account: { type: "apiKey" }, requiresOpenaiAuth: true })]);
    expect(await adapter.connect()).toMatchObject({ kind: "codex", account: "api-key" });
  }, 30_000);
});
