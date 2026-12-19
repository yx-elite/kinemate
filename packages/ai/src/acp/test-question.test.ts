import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Probe } from "./probe.ts";
import { acpCheck } from "./checks.ts";
import { ANTIGRAVITY, GEMINI_CLI, OPENCODE } from "./programs.ts";

// An installed program with no saved key, whose test question answers as `answer` says.
const answer = vi.hoisted(() => ({ now: {} as Awaited<ReturnType<Probe["ask"]>>, model: undefined as string | undefined }));
vi.mock("@napi-rs/keyring", () => ({ AsyncEntry: class { async getSecret() { return null; } } }));
vi.mock("./find-program.ts", async (actual) => ({ ...(await actual<object>()), acpProgramVersion: async () => ({ program: "program", version: "9.9.9" }) }));
vi.mock("./probe.ts", async (actual) => ({
  ...(await actual<object>()),
  withProbe: async (_spec: unknown, _program: string, _key: unknown, _ms: number, work: (probe: Probe) => Promise<unknown>) =>
    work({
      peer: { agent: { request: async () => ({}) } },
      initialized: {},
      session: { sessionId: "s1", configOptions: answer.model ? [{ id: "model", name: "Model", category: "model", type: "select", currentValue: answer.model, options: [] }] : [] },
      ask: async () => answer.now,
    } as unknown as Probe),
}));

const said = { stopReason: "end_turn", said: "ready" };
beforeEach(() => {
  answer.model = undefined;
});

describe("the test question of an ACP program", () => {
  it("says the cost the program said, as OpenCode does", async () => {
    answer.now = { ...said, usage: { inputTokens: 400, outputTokens: 90, totalTokens: 490 }, usd: 0.00084 };
    expect(await acpCheck(OPENCODE, "test-question")).toMatchObject({ ok: true, detail: expect.stringMatching(/^Answered in \d+\.\d s · US \$0\.0008$/) });
  });

  it("estimates the cost from the tokens of the model that answered, as Gemini CLI on Auto names it after", async () => {
    answer.model = "auto";
    const meta = { quota: { model_usage: [{ model: "gemini-3.1-pro-preview-customtools", token_count: { input_tokens: 1200, output_tokens: 60 } }] } };
    answer.now = { ...said, usage: { inputTokens: 1200, outputTokens: 60, cachedReadTokens: 800, thoughtTokens: 30, totalTokens: 1260 }, meta };
    // 400 in at $2, 90 out at $12 and 800 cache reads at $0.20 per million.
    expect(await acpCheck(GEMINI_CLI, "test-question")).toMatchObject({ ok: true, detail: expect.stringMatching(/^Answered in \d+\.\d s · about US \$0\.0020$/) });
  });

  it("estimates it from the model the session runs on, as Antigravity names it", async () => {
    answer.model = "gemini-4-neon";
    answer.now = { ...said, usage: { inputTokens: 100, outputTokens: 20, totalTokens: 120 } };
    // 100 in at $3 and 20 out at $15 per million.
    expect(await acpCheck(ANTIGRAVITY, "test-question")).toMatchObject({ ok: true, detail: expect.stringMatching(/^Answered in \d+\.\d s · about US \$0\.0006$/) });
  });

  it("says only the seconds when it knows neither the cost nor the price", async () => {
    answer.model = "a-model-of-your-own";
    answer.now = { ...said, usage: { inputTokens: 100, outputTokens: 20, totalTokens: 120 } };
    expect(await acpCheck(ANTIGRAVITY, "test-question")).toMatchObject({ ok: true, detail: expect.stringMatching(/^Answered in \d+\.\d s$/) });
    answer.now = said;
    expect(await acpCheck(ANTIGRAVITY, "test-question")).toMatchObject({ ok: true, detail: expect.stringMatching(/^Answered in \d+\.\d s$/) });
  });
});
