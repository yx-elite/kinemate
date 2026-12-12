import { readFile, realpath, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { RunEvent } from "@kinemate/schema";
import { describe, expect, it, vi } from "vitest";
import { type Run, type RunSettings, startRun } from "./run.ts";
import { TOOLBOX_TOOLS } from "./run-reader.ts";
import { FAKE_CLAUDE, plantLeftovers, scratchFolder, useFakeClaude } from "./test-helpers.ts";

const REPO = fileURLToPath(new URL("../../..", import.meta.url));
/** The tool box runs on the worker's Python, as in the app. */
const PYTHON = path.join(REPO, ".venv", ...(process.platform === "win32" ? ["Scripts", "python.exe"] : ["bin", "python"]));

/** A machine of two parts: a rod on the centre line of its body. */
const ROOT = "Unit";
const ROD = `${ROOT}/Rod:1`;
const BODY = `${ROOT}/Body:1`;

/** A run folder with the tool box's request.json and a tiny part list. */
async function runFolder(): Promise<string> {
  const folder = await scratchFolder();
  const node = (name: string, kind: string, parent: string | null) => ({ path: parent ? `${parent}/${name}` : name, name, parent, design: `#${name}`, kind });
  const tree = { nodes: [node(ROOT, "assembly", null), node("Rod:1", "part", ROOT), node("Body:1", "part", ROOT)] };
  const shape = (name: string, radius: number, length: number) => ({
    name,
    volume: Math.PI * radius ** 2 * length,
    area: 1,
    moments: [1, 2, 2],
    box: [[-radius, 0, -radius], [radius, length, radius]],
    fastener: null,
  });
  const at = (y: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, y, 0, 1];
  const parts = {
    shapes: { rod: shape("Rod", 8, 80), body: shape("Body", 22, 100) },
    parts: [
      { path: ROD, shape: "rod", transform: at(50), box: [[-8, 50, -8], [8, 130, 8]], center: [0, 90, 0] },
      { path: BODY, shape: "body", transform: at(0), box: [[-22, 0, -22], [22, 100, 22]], center: [0, 50, 0] },
    ],
    skipped: [],
  };
  await writeFile(path.join(folder, "tree.json"), JSON.stringify(tree));
  await writeFile(path.join(folder, "parts.json"), JSON.stringify(parts));
  const request = {
    format: 1,
    tree: path.join(folder, "tree.json"),
    parts: path.join(folder, "parts.json"),
    up: "y",
    questions: path.join(folder, "questions"),
    proposal: path.join(folder, "proposal.json"),
    beat: path.join(folder, "beat"),
    answerWithin: 1800,
  };
  await writeFile(path.join(folder, "request.json"), JSON.stringify(request));
  return folder;
}

const PROPOSAL = {
  belts: [],
  groups: [{ id: "stop1", name: "Stopper", kind: "slide", parts: [ROD], axis: [0, 1, 0], travel: 25, modelledAt: 0, evidence: "A rod in its body", sure: "high" }],
  stations: [],
  cycle: [{ id: "s1", do: "move", group: "stop1", to: 25, start: { first: true }, time: 0.3, why: "Stops the pallet" }],
};

type Step = { say?: string; call?: string; args?: object; permission?: string; limit?: object; hang?: true };

/** Starts a run of the stand-in Claude Code, which plays `steps` against the real tool box. */
async function run(steps: Step[], { end, onEvent, ...options }: Partial<Omit<RunSettings, "onEvent">> & { end?: string; onEvent?: (event: RunEvent, run: Run) => void } = {}) {
  const folder = await runFolder();
  const script = path.join(folder, "script.json");
  await writeFile(script, JSON.stringify({ steps, end }));
  vi.stubEnv("FAKE_CLAUDE_SCRIPT", script);
  vi.stubEnv("FAKE_CLAUDE_RUN_RECORD", path.join(folder, "run.jsonl"));
  const events: RunEvent[] = [];
  let started: Run | undefined;
  const settings: RunSettings = {
    program: FAKE_CLAUDE,
    mode: "claude-code",
    python: PYTHON,
    folder,
    hint: "",
    model: "opus",
    spendingLimitUsd: 2,
    timeLimitMs: 60_000,
    ...options,
    onEvent: (event) => {
      events.push(event);
      if (started) onEvent?.(event, started);
    },
  };
  started = await startRun(settings);
  const records = async () => (await readFile(path.join(folder, "run.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line));
  return { run: started, events, folder, records };
}

const kinds = (events: RunEvent[]) => events.filter((event) => event.type !== "cost").map((event) => event.type);
const gone = (pid: number) => {
  try {
    process.kill(pid, 0);
    return false;
  } catch {
    return true;
  }
};

describe("a run", () => {
  const fake = useFakeClaude();

  it("starts your own Claude Code sealed, with the tool box as its only MCP server and its seven tools allowed", async () => {
    plantLeftovers();
    const { run: started, folder, records } = await run([{ call: "overview" }]);
    expect((await started.ended).end).toBe("done");

    const [start] = await fake.starts();
    expect(start.args).toEqual(expect.arrayContaining(["--tools=", "--setting-sources=", "--strict-mcp-config", "--no-session-persistence", "--max-budget-usd=2"]));
    expect(start.args.join(" ")).not.toMatch(/skip-permissions|bypassPermissions/);
    for (const tool of TOOLBOX_TOOLS) expect(start.args.join(" ")).toContain(tool);
    expect(start.env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(await realpath(start.cwd)).toBe(await realpath(path.join(folder, "claude")));
    const [{ mcpServers }] = await records();
    expect(mcpServers).toEqual({ kinemate: expect.objectContaining({ command: PYTHON, args: ["-m", "kinemate_toolbox", folder] }) });
  });

  it("passes the key only in API key mode", async () => {
    const { run: started } = await run([], { mode: "api-key", apiKey: "sk-ant-the-saved-key" });
    await started.ended;
    expect((await fake.starts())[0].env.ANTHROPIC_API_KEY).toBe("sk-ant-the-saved-key");
  });

  it("tells each step in plain words, asks you, takes the proposal, and ends with Claude Code's own cost", async () => {
    const { run: started, events, folder } = await run(
      [
        { say: "Looking at the stopper" },
        { call: "overview" },
        { call: "part_info", args: { path: ROD } },
        { call: "ask_engineer", args: { question: "How far does it travel?", options: ["25 mm", "20 mm"] } },
        { call: "submit_proposal", args: { proposal: PROPOSAL } },
      ],
      { onEvent: (event, run) => event.type === "question" && void run.answer(event.id, "25 mm") },
    );
    const end = await started.ended;
    expect(kinds(events)).toEqual(["text", "tool", "tool-end", "tool", "tool-end", "tool", "question", "answer", "tool-end", "tool", "tool-end", "end"]);
    expect(events).toContainEqual({ type: "tool", id: expect.any(String), words: "Looking at Rod", paths: [ROD] });
    expect(events).toContainEqual({ type: "question", id: "q1", question: "How far does it travel?", options: ["25 mm", "20 mm"] });
    expect(events.filter((event) => event.type === "tool-end").every((event) => !event.failed)).toBe(true);
    expect(end).toMatchObject({ end: "done", usdExact: true });
    expect(end.usd).toBeGreaterThan(0);
    expect(JSON.parse(await readFile(path.join(folder, "proposal.json"), "utf8"))).toEqual(PROPOSAL);
  });

  it("Stop ends Claude Code and the tool box with it, and closes the tool use that was open", async () => {
    let stopped = false;
    const { run: started, events, records } = await run([{ call: "overview" }, { call: "ask_engineer", args: { question: "Which way?" } }], {
      onEvent: (event, run) => {
        if (event.type === "question" && !stopped) {
          stopped = true;
          run.stop();
        }
      },
    });
    const claude = started.pid();
    const end = await started.ended;
    expect(end).toMatchObject({ end: "stopped", usdExact: false });
    expect(events.at(-2)).toEqual({ type: "tool-end", id: expect.any(String), failed: true });
    const [{ toolbox }] = await records();
    expect(gone(claude!)).toBe(true);
    expect(gone(toolbox)).toBe(true);
  });

  it("ends at the spending limit, whether Claude Code says so or the estimate gets there first", async () => {
    const byClaude = await run([{ say: "One turn" }], { end: "budget" });
    expect(await byClaude.run.ended).toMatchObject({ end: "spending-limit", usdExact: true });
    const byEstimate = await run([{ say: "One turn" }, { hang: true }], { spendingLimitUsd: 0.0001 });
    expect(await byEstimate.run.ended).toMatchObject({ end: "spending-limit", usdExact: false });
  });

  it("counts only the time Claude works, not the time a question waits for you", async () => {
    const { run: started, events } = await run([{ call: "ask_engineer", args: { question: "Which way?" } }, { hang: true }], {
      // Starting Claude Code and the tool box counts as work, and takes a while on Windows.
      timeLimitMs: 5000,
      onEvent: (event, run) => event.type === "question" && setTimeout(() => void run.answer(event.id, "Left"), 2000),
    });
    const end = await started.ended;
    expect(end.end).toBe("time-limit");
    expect(kinds(events)).toContain("answer");
    // 5 s of work and 2 s of waiting.
    expect(end.seconds).toBeGreaterThanOrEqual(7);
  }, 20_000);

  it("stops at once when the tool box didn't start", async () => {
    const { run: started } = await run([{ call: "overview" }], { python: path.join(REPO, "no-such-python") });
    expect(await started.ended).toMatchObject({ end: "failed", message: "The tool box didn't start (failed)." });
  });

  it("shows the plan's usage limit with a Claude Code login only", async () => {
    const limit = { status: "allowed", rateLimitType: "five_hour", unifiedWindows: { five_hour: { utilization: 0.42, resetsAt: 1_800_000_000, status: "allowed" } } };
    const plan = await run([{ limit }]);
    await plan.run.ended;
    expect(plan.events).toContainEqual({ type: "limit", window: "five_hour", used: 0.42, resetsAt: "2027-01-15T08:00:00.000Z", status: "allowed" });
    const key = await run([{ limit }], { mode: "api-key", apiKey: "sk-ant-the-saved-key" });
    await key.run.ended;
    expect(kinds(key.events)).not.toContain("limit");
  });

  it("asks you before any tool that isn't the tool box's", async () => {
    const { run: started, events, records } = await run([{ permission: "Bash" }], {
      onEvent: (event, run) => event.type === "permission" && run.permit(event.id, false),
    });
    await started.ended;
    expect(events).toContainEqual({ type: "permission", id: expect.any(String), words: "Use Bash" });
    expect(events).toContainEqual({ type: "permitted", id: expect.any(String), allow: false });
    expect((await records()).at(-1)).toEqual({ permission: "deny" });
  });

  it("keeps the heartbeat fresh while it runs", async () => {
    let beat = 0;
    const { run: started, folder } = await run([{ call: "ask_engineer", args: { question: "Which way?" } }], {
      onEvent: (event, run) => {
        if (event.type !== "question") return;
        setTimeout(async () => {
          beat = Date.now() - (await stat(path.join(folder, "beat"))).mtimeMs;
          await run.answer(event.id, null);
        }, 1500);
      },
    });
    expect((await started.ended).end).toBe("done");
    expect(beat).toBeLessThan(1500);
  });
});
