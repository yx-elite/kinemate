import { beforeEach, describe, expect, it, vi } from "vitest";
import { codexCheck } from "./checks.ts";
import type { Probe } from "./probe.ts";

// An installed Codex signed in with ChatGPT, whose test question answers as `answer` says.
const answer = vi.hoisted(() => ({ now: {} as Awaited<ReturnType<Probe["ask"]>> }));
vi.mock("@napi-rs/keyring", () => ({ AsyncEntry: class { async getSecret() { return null; } } }));
vi.mock("../acp/find-program.ts", async (actual) => ({ ...(await actual<object>()), findCommand: async () => "codex", programVersion: async () => ({ program: "codex", version: "0.178.0" }) }));
vi.mock("./probe.ts", async (actual) => ({
  ...(await actual<object>()),
  withCodex: async (_program: string, _way: unknown, _ms: number, work: (probe: Probe) => Promise<unknown>) =>
    work({ peer: { request: async () => ({ account: { type: "chatgpt", planType: "plus" } }) }, prepared: {}, ask: async () => answer.now } as unknown as Probe),
}));

beforeEach(() => {
  answer.now = { said: "ready" };
});

describe("Codex's test question", () => {
  it("says about what it cost, estimated from the tokens of the model Codex used", async () => {
    answer.now = { said: "ready", model: "gpt-6.2-sol", tokens: { in: 100, out: 20, cacheRead: 0, cacheWrite: 0 } };
    // 100 in at $2 and 20 out at $10 per million.
    expect(await codexCheck("test-question")).toMatchObject({ ok: true, detail: expect.stringMatching(/^Answered in \d+\.\d s · about US \$0\.0004$/) });
  });

  it("says only the seconds when it knows no price for the model, or no tokens", async () => {
    answer.now = { said: "ready", model: "a-model-of-your-own", tokens: { in: 100, out: 20, cacheRead: 0, cacheWrite: 0 } };
    expect(await codexCheck("test-question")).toMatchObject({ ok: true, detail: expect.stringMatching(/^Answered in \d+\.\d s$/) });
    answer.now = { said: "ready" };
    expect(await codexCheck("test-question")).toMatchObject({ ok: true, detail: expect.stringMatching(/^Answered in \d+\.\d s$/) });
  });
});
