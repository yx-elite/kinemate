import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { type Connection, startRun } from "@kinemate/ai";
import { FAKE_CLAUDE, type FakeProgram, PYTHON, writeFakeProgram } from "@kinemate/ai/testing";
import { isClaude, type ProviderKind, type RunNews, type UsageLine } from "@kinemate/schema";
import { type HeldLock, usageReport } from "@kinemate/workspace";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRuns, type Runs } from "./ai-runs";
import { makeLine } from "./run-test-line";

// Each test starts a stand-in program and the real tool box. The first start took over 20 s on a slow Windows computer.
vi.setConfig({ testTimeout: 60_000 });

const RECORDINGS = fileURLToPath(new URL("../../../../packages/ai/test/", import.meta.url));

let scratch: string;
let held: HeldLock;
let runs: Runs | undefined;
let fakes: FakeProgram[];

beforeEach(async () => {
  scratch = await mkdtemp(path.join(os.tmpdir(), "km-usage-"));
  ({ held } = await makeLine(scratch));
  fakes = [];
});

afterEach(async () => {
  await runs?.stopAll();
  runs = undefined;
  for (const fake of fakes) expect(await fake.mismatch()).toBeNull();
  vi.unstubAllEnvs();
  await rm(scratch, { recursive: true, force: true, maxRetries: 5 });
});

/** The newest recording of `program` playing one turn, as the adapter contract plays it. */
async function oneTurn(folder: string, program: string): Promise<string> {
  const found = (await readdir(folder)).filter((file) => file.startsWith(`${program}-`) && file.endsWith("-one-turn.ndjson")).sort();
  if (!found.length) throw new Error(`No one-turn recording of ${program}.`);
  return path.join(folder, found.at(-1)!);
}

/**
 * Plays one turn of `kind` from its recorded answer, through the helper as Kinemate runs it, and
 * gives the usage line it wrote and the Usage page of that provider. The program works in a folder
 * of the test's own, which the recording expects.
 */
async function playOn(kind: ProviderKind, model?: string): Promise<{ line: UsageLine; report: Awaited<ReturnType<typeof usageReport>> }> {
  const chat = path.join(scratch, "chat");
  await mkdir(chat, { recursive: true });
  const connection = async (): Promise<Connection> => {
    if (isClaude(kind)) return { kind, program: FAKE_CLAUDE, ...(kind === "api-key" && { apiKey: "sk-ant-test" }) };
    const fake = await writeFakeProgram(await mkdtemp(path.join(scratch, "fake-")), kind, [
      { transcript: await oneTurn(path.join(RECORDINGS, kind === "codex" ? "codex/contract" : "acp/contract"), kind), workspace: scratch },
    ]);
    fakes.push(fake);
    const program = process.platform === "win32" ? fake.script : fake.program;
    if (kind === "codex") {
      const yourHome = path.join(scratch, "your-codex");
      await mkdir(yourHome, { recursive: true });
      return { kind, program, yourHome, account: "chatgpt" };
    }
    return { kind, program } as Connection;
  };
  runs = createRuns({
    setup: async () => ({ connection: await connection(), python: PYTHON }),
    // Codex's recording was made with no effort chosen, as the adapter contract runs it.
    launch: (settings, how) => startRun({ ...settings, work: chat, ...(kind === "codex" && { effort: undefined }) }, how),
    lockCheckEvery: 50,
  });
  if (isClaude(kind)) {
    const script = path.join(scratch, "script.json");
    await writeFile(script, JSON.stringify({ steps: [{ say: "A stopper rises 25 mm." }] }));
    await mkdir(path.join(scratch, "sessions"), { recursive: true });
    vi.stubEnv("FAKE_CLAUDE_SCRIPT", script);
    vi.stubEnv("FAKE_CLAUDE_SESSIONS", path.join(scratch, "sessions"));
  }
  await runs.start(held, "", { ...(model && { model }), effort: "high", ask: false });
  const until = Date.now() + 45_000;
  for (let news: RunNews | undefined; !news?.run?.ended; ) {
    if (Date.now() > until) throw new Error(`The run didn't end: ${JSON.stringify(news?.events.at(-1))}`);
    news = await runs.news({ root: held.root, moduleId: "infeed" }, { after: news?.next ?? 0, run: news?.run?.id, waitMs: 2_000 });
  }
  await runs.stopAll();
  const report = await usageReport({ provider: kind });
  expect(report.runs).toHaveLength(1);
  return { line: report.runs[0], report };
}

describe("a run's usage line, for every AI", () => {
  it("Claude Code: the model chosen, its tokens and the cost Claude Code said", async () => {
    const { line, report } = await playOn("claude-code");
    expect(line).toMatchObject({ adapter: "claude-code", model: "claude-opus-5-5", usdExact: true, ended: "done" });
    expect(line.unpriced).toBeUndefined();
    expect(line.tokens.in + line.tokens.out).toBeGreaterThan(0);
    expect(report.total).toMatchObject({ runs: 1, estimated: 0, unpriced: 0, usd: line.usd });
  });

  it("API key: the same, under its own provider", async () => {
    const { line, report } = await playOn("api-key");
    expect(line).toMatchObject({ adapter: "api-key", model: "claude-opus-5-5", usdExact: true });
    expect(report.byProvider).toEqual([{ provider: "api-key", total: expect.objectContaining({ runs: 1 }) }]);
  });

  it("Codex: the model it ran on, its tokens, and a cost estimated from them", async () => {
    // The recording was made with a model chosen, as the adapter contract runs it.
    const { line, report } = await playOn("codex", "gpt-6.2-sol");
    // The recording's Codex runs gpt-6.2-sol: 1,200 in of which 800 from the cache, and 90 out.
    expect(line).toMatchObject({ adapter: "codex", model: "gpt-6.2-sol", tokens: { in: 400, out: 90, cacheRead: 800, cacheWrite: 0 }, usdExact: false });
    expect(line.unpriced).toBeUndefined();
    expect(line.usd).toBeCloseTo((400 * 2 + 90 * 10 + 800 * 0.1) / 1e6, 10);
    expect(report.total).toMatchObject({ runs: 1, estimated: 1, unpriced: 0 });
    expect(report.choices.models).toEqual(["gpt-6.2-sol"]);
  });

  it("Antigravity: the model it runs on, its tokens, and an estimated cost", async () => {
    const { line, report } = await playOn("antigravity");
    // Its total counts the thinking inside the 180 out.
    expect(line).toMatchObject({ adapter: "antigravity", model: "gemini-4-neon", tokens: { in: 2400, out: 180, cacheRead: 28000, cacheWrite: 0 }, usdExact: false });
    expect(line.usd).toBeCloseTo((2400 * 3 + 180 * 15 + 28000 * 0.15) / 1e6, 10);
    expect(report.total.estimated).toBe(1);
  });

  it("Gemini CLI on Auto: the model that answered, its tokens with the cache out of the input, and an estimated cost", async () => {
    const { line } = await playOn("gemini-cli");
    expect(line).toMatchObject({ adapter: "gemini-cli", model: "gemini-3.1-pro-preview-customtools", tokens: { in: 400, out: 90, cacheRead: 800, cacheWrite: 0 }, usdExact: false });
    expect(line.unpriced).toBeUndefined();
    expect(line.usd).toBeCloseTo((400 * 2 + 90 * 12 + 800 * 0.2) / 1e6, 10);
  });

  it("OpenCode: the cost OpenCode said, as exact, and a model Kinemate has no price for still keeps its tokens", async () => {
    const { line, report } = await playOn("opencode");
    expect(line).toMatchObject({ adapter: "opencode", model: "stand-in/model", tokens: { in: 400, out: 90, cacheRead: 800 }, usd: 0.00084, usdExact: true });
    expect(report.total).toMatchObject({ runs: 1, estimated: 0, unpriced: 0 });
  });
});
