import { randomUUID } from "node:crypto";
import { readFile, realpath, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { RunEvent } from "@kinemate/schema";
import { describe, expect, it, vi } from "vitest";
import type { Run, RunSettings } from "../adapter.ts";
import { gone, PYTHON, REPO, ROD, TWO_PART_PROPOSAL as PROPOSAL, writeRunFolder } from "../testing/index.ts";
import { claudeAdapter } from "./adapter.ts";
import { type ClaudeConnection, CLAUDE_TOOLBOX_TOOLS, CLAUDE_WEB, startClaudeRun } from "./run.ts";
import { FAKE_CLAUDE, plantLeftovers, playScript, type ScriptStep, scratchFolder, useFakeClaude } from "./test-helpers.ts";

/** Starts a run of the stand-in Claude Code, which plays `steps` against the real tool box. */
async function run(
  steps: ScriptStep[],
  {
    end,
    onEvent,
    sessions,
    motion,
    request,
    kind = "claude-code",
    apiKey,
    runsOn,
    provider,
    ...options
  }: Partial<Omit<RunSettings, "onEvent">> & Partial<Pick<ClaudeConnection, "kind" | "apiKey" | "runsOn" | "provider">> & { end?: string; onEvent?: (event: RunEvent, run: Run) => void; sessions?: string; motion?: boolean; request?: object } = {},
) {
  const folder = await writeRunFolder(await scratchFolder(), motion);
  const file = path.join(folder, "request.json");
  if (request) await writeFile(file, JSON.stringify({ ...JSON.parse(await readFile(file, "utf8")), ...request }));
  await playScript(folder, { steps, end }, sessions);
  const events: RunEvent[] = [];
  let started: Run | undefined;
  const settings: RunSettings = {
    python: PYTHON,
    folder,
    message: "Find what moves in this machine.",
    model: "opus",
    spendingLimitUsd: 2,
    quietLimitMs: 60_000,
    ...options,
    onEvent: (event) => {
      events.push(event);
      if (started) onEvent?.(event, started);
    },
  };
  started = await startClaudeRun(settings, { kind, program: FAKE_CLAUDE, ...(apiKey && { apiKey }), ...(runsOn && { runsOn }), ...(provider && { provider }) });
  const records = async () => (await readFile(path.join(folder, "run.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line));
  return { run: started, events, folder, records };
}

const kinds = (events: RunEvent[]) => events.filter((event) => event.type !== "cost").map((event) => event.type);

describe("a run", () => {
  const fake = useFakeClaude();

  it("starts your own Claude Code sealed, with the tool box as its only MCP server, the web as its only own tools, and thinking on", async () => {
    plantLeftovers();
    const { run: started, folder, records } = await run([{ call: "overview" }]);
    expect((await started.ended).end).toBe("done");

    const [start] = await fake.starts();
    expect(start.args).toEqual(expect.arrayContaining(["--tools=WebSearch,WebFetch", "--setting-sources=", "--strict-mcp-config", "--thinking=adaptive", "--max-budget-usd=2"]));
    // Claude Code keeps the session, so the next turn can resume it.
    expect(start.args).not.toContain("--no-session-persistence");
    expect(start.args.join(" ")).not.toMatch(/skip-permissions|bypassPermissions/);
    for (const tool of [...CLAUDE_TOOLBOX_TOOLS, ...CLAUDE_WEB]) expect(start.args.join(" ")).toContain(tool);
    expect(start.env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(await realpath(start.cwd)).toBe(await realpath(path.join(folder, "claude")));
    const [{ mcpServers }] = await records();
    expect(mcpServers).toEqual({ kinemate: expect.objectContaining({ command: PYTHON, args: ["-m", "kinemate_toolbox", folder] }) });
  });

  it("tells why the tool box didn't start, in its own words", async () => {
    // A request with a field this tool box doesn't know, as a newer Kinemate would write.
    const { run: started } = await run([{ say: "Never said." }], { request: { fromTheFuture: true } });
    const end = await started.ended;
    expect(end).toMatchObject({ end: "failed", message: expect.stringContaining("Kinora's tools didn't start") });
    expect(end.log?.[0]).toBe("The AI program said of the tool box: failed");
    expect(end.log?.join("\n")).toMatch(/The tool box can't start: request\.json doesn't fit its shape: .*fromTheFuture/);
    expect(end.log?.at(-1)).toBe("It ended with code 1.");
  });

  it("passes the key only in API key mode", async () => {
    const { run: started } = await run([], { kind: "api-key", apiKey: "sk-ant-the-saved-key" });
    await started.ended;
    expect((await fake.starts())[0].env.ANTHROPIC_API_KEY).toBe("sk-ant-the-saved-key");
  });

  it("tells each step in plain words, asks you, saves the proposal, and ends with Claude Code's own cost", async () => {
    const saved: unknown[] = [];
    const { run: started, events, folder } = await run(
      [
        { say: "Looking at the stopper" },
        { call: "overview" },
        { call: "part_info", args: { path: ROD } },
        { call: "ask_engineer", args: { question: "How far does it travel?", options: ["25 mm", "20 mm"] } },
        { call: "submit_proposal", args: { proposal: PROPOSAL } },
      ],
      {
        onEvent: (event, run) => event.type === "question" && void run.answer(event.id, "25 mm"),
        onProposal: async (proposal) => (saved.push(proposal), "p001"),
      },
    );
    const end = await started.ended;
    // The proposal is saved while Claude Code says what the session cost, so either may come first: both come after the hand-in and before the end.
    const told = kinds(events);
    expect(told.filter((kind) => kind !== "proposal")).toEqual(["session", "text", "tool", "tool-end", "tool", "tool-end", "tool", "question", "answer", "tool-end", "tool", "tool-end", "session", "end"]);
    expect(told.indexOf("proposal")).toBeGreaterThan(told.lastIndexOf("tool-end"));
    expect(told.indexOf("proposal")).toBeLessThan(told.indexOf("end"));
    expect(events).toContainEqual({ type: "proposal", proposal: "p001" });
    expect(saved).toEqual([PROPOSAL]);
    expect(started.models()).toEqual({ "claude-opus-5-5": end.tokens });
    expect(events).toContainEqual({ type: "tool", id: expect.any(String), tool: "part_info", words: "Looking at Rod", paths: [ROD] });
    expect(events).toContainEqual({ type: "question", id: "q1", question: "How far does it travel?", options: ["25 mm", "20 mm"] });
    expect(events.filter((event) => event.type === "tool-end").every((event) => !event.failed)).toBe(true);
    expect(end).toMatchObject({ end: "done", usdExact: true });
    expect(end.usd).toBeGreaterThan(0);
    expect(JSON.parse(await readFile(path.join(folder, "proposal.json"), "utf8"))).toEqual(PROPOSAL);
  });

  it("saves nothing when the tool box turned the proposal down, and fails the run when saving fails", async () => {
    const saved: unknown[] = [];
    const wrong = { ...PROPOSAL, groups: [{ ...PROPOSAL.groups[0], parts: ["Unit/Nothing:1"] }] };
    const turnedDown = await run([{ call: "submit_proposal", args: { proposal: wrong } }], { onProposal: async (proposal) => (saved.push(proposal), "p001") });
    expect((await turnedDown.run.ended).end).toBe("done");
    expect(kinds(turnedDown.events)).not.toContain("proposal");
    expect(saved).toEqual([]);

    const failing = await run([{ call: "submit_proposal", args: { proposal: PROPOSAL } }, { hang: true }], {
      onProposal: () => Promise.reject(new Error("the disk is full")),
    });
    expect(await failing.run.ended).toMatchObject({ end: "failed", message: "Kinemate couldn't save the proposal: the disk is full" });
    // Two runs, each with its own Claude Code and tool box.
  }, 20_000);

  it("hands a change of the saved motion to the helper, waits for its answer, and saves no proposal for it", async () => {
    const changes: unknown[] = [];
    const saved: unknown[] = [];
    const { run: started, events } = await run(
      [
        { call: "change_steps", args: { changes: [{ step: "s1", time: 0.2, why: "Faster." }] } },
        { call: "change_steps", args: { changes: [{ step: "s1", time: 0.1, why: "Faster still." }] } },
      ],
      { motion: true, onChange: async (id, change) => (changes.push([id, change]), changes.length === 1 ? "Accept" : "Reject"), onProposal: async (proposal) => (saved.push(proposal), "p002") },
    );
    await started.ended;
    expect(changes).toEqual([
      [expect.stringMatching(/^c\d+$/), { format: 1, why: "Faster.", steps: [{ id: "s1", step: { ...PROPOSAL.cycle[0], time: 0.2, why: "Faster.", profile: "smooth" } }] }],
      [expect.stringMatching(/^c\d+$/), expect.objectContaining({ why: "Faster still." })],
    ]);
    expect(saved).toEqual([]);
    expect(kinds(events)).not.toContain("proposal");
    expect(events.filter((event) => event.type === "tool-end").every((event) => !event.failed)).toBe(true);
  }, 20_000);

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
    // The run ends once Claude Code exits. The tool box got the same signal, but on a busy computer
    // it may take a moment longer to exit.
    await expect.poll(() => gone(claude!), { timeout: 5000 }).toBe(true);
    await expect.poll(() => gone(toolbox), { timeout: 5000 }).toBe(true);
  });

  it("ends at the spending limit, whether Claude Code says so or the estimate gets there first", async () => {
    const byClaude = await run([{ say: "One turn" }], { end: "budget" });
    expect(await byClaude.run.ended).toMatchObject({ end: "spending-limit", usdExact: true });
    const byEstimate = await run([{ say: "One turn" }, { hang: true }], { spendingLimitUsd: 0.0001 });
    expect(await byEstimate.run.ended).toMatchObject({ end: "spending-limit", usdExact: false });
  });

  it("holds a run through a gateway to the spending limit by Claude Code's own estimate, with no price of Kinemate's for the model", async () => {
    const byClaude = await run([{ say: "One turn" }], { end: "budget", runsOn: "gateway.example", model: "claude-opus-5-5" });
    expect(await byClaude.run.ended).toMatchObject({ end: "spending-limit", usdExact: false });
    const [start] = await fake.starts();
    expect(start.args).toContain("--max-budget-usd=2");
    const byEstimate = await run([{ say: "One turn" }, { hang: true }], { spendingLimitUsd: 0.0001, runsOn: "gateway.example", model: "claude-opus-5-5" });
    expect(await byEstimate.run.ended).toMatchObject({ end: "spending-limit", usdExact: false });
  });

  it("goes to the service your Claude Code settings named when it connected, even if they changed since", async () => {
    vi.stubEnv("CLAUDE_CONFIG_DIR", path.join(REPO, "no-such-claude-folder"));
    const provider = { ANTHROPIC_BASE_URL: "https://gateway.example", ANTHROPIC_AUTH_TOKEN: "gw-token" };
    const { run: started } = await run([{ say: "One turn" }], { runsOn: "gateway.example", provider });
    await started.ended;
    const [start] = await fake.starts();
    expect(start.env).toMatchObject(provider);
  });

  it("never sends your own Claude sign-in to an address in your shell that has no token", async () => {
    vi.stubEnv("CLAUDE_CONFIG_DIR", path.join(REPO, "no-such-claude-folder"));
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://gateway.example");
    const { runsOn, provider } = (await claudeAdapter("claude-code").connect()) as ClaudeConnection;
    expect(runsOn).toBeUndefined();
    const { run: started } = await run([{ say: "One turn" }], { runsOn, provider });
    await started.ended;
    const [start] = await fake.starts();
    expect(start.env.ANTHROPIC_BASE_URL).toBeUndefined();
  });

  it("stops a run that went quiet, not counting the time a question waits for you", async () => {
    const { run: started, events } = await run([{ call: "ask_engineer", args: { question: "Which way?" } }, { hang: true }], {
      // Starting Claude Code and the tool box counts as work, and takes a while on Windows.
      quietLimitMs: 5000,
      onEvent: (event, run) => event.type === "question" && setTimeout(() => void run.answer(event.id, "Left"), 2000),
    });
    const end = await started.ended;
    expect(end.end).toBe("time-limit");
    expect(kinds(events)).toContain("answer");
    // 2 s of waiting, then 5 s of quiet.
    expect(end.seconds).toBeGreaterThanOrEqual(7);
  }, 20_000);

  it("goes on past the quiet limit while Kinora writes a long hand-in, says so, and keeps the pieces out of the chat", async () => {
    const writing: boolean[] = [];
    const { run: started, events } = await run([{ writes: "submit_proposal", pieces: 35, every: 200 }, { call: "submit_proposal", args: { proposal: PROPOSAL } }], {
      quietLimitMs: 5000,
      onWriting: (now) => writing.push(now),
    });
    const end = await started.ended;
    expect(end).toMatchObject({ end: "done", usdExact: true });
    // 7 s of writing, with no event in it.
    expect(end.seconds).toBeGreaterThanOrEqual(7);
    expect(writing).toEqual([true, false]);
    expect(kinds(events)).toEqual(["session", "tool", "tool-end", "session", "end"]);
  }, 20_000);

  it("stops a run that sends only empty pieces: it hangs", async () => {
    const writing: boolean[] = [];
    const { run: started } = await run([{ writes: "submit_proposal", pieces: 100, every: 200, empty: true }], { quietLimitMs: 5000, onWriting: (now) => writing.push(now) });
    expect((await started.ended).end).toBe("time-limit");
    expect(writing).toEqual([]);
  }, 20_000);

  it("stops at once when the tool box didn't start", async () => {
    const { run: started } = await run([{ call: "overview" }], { python: path.join(REPO, "no-such-python") });
    expect(await started.ended).toMatchObject({ end: "failed", message: "Kinora's tools didn't start. Restart Kinemate. If it happens again, install it again.", log: expect.arrayContaining([expect.stringContaining("ENOENT")]) });
  });

  it("fails the start itself in API key mode with no key, and starts no Claude Code", async () => {
    await expect(run([], { kind: "api-key" })).rejects.toThrow("API key mode needs a key.");
    expect(await fake.starts()).toEqual([]);
  });

  it("shows the plan's usage limit with a Claude Code login only", async () => {
    const limit = { status: "allowed", rateLimitType: "five_hour", unifiedWindows: { five_hour: { utilization: 0.42, resetsAt: 1_800_000_000, status: "allowed" } } };
    const plan = await run([{ limit }]);
    await plan.run.ended;
    const shown = { window: "five_hour", used: 0.42, resetsAt: "2027-01-15T08:00:00.000Z", status: "allowed" };
    expect(plan.events).toContainEqual({ type: "limit", ...shown, windows: [shown] });
    const key = await run([{ limit }], { kind: "api-key", apiKey: "sk-ant-the-saved-key" });
    await key.run.ended;
    expect(kinds(key.events)).not.toContain("limit");
  }, 20_000);

  it("asks you before any tool that isn't the tool box's", async () => {
    const { run: started, events, records } = await run([{ permission: "Bash" }], {
      onEvent: (event, run) => event.type === "permission" && run.permit(event.id, false),
    });
    await started.ended;
    expect(events).toContainEqual({ type: "permission", id: expect.any(String), words: "Using Bash" });
    expect(events).toContainEqual({ type: "permitted", id: expect.any(String), allow: false });
    expect((await records()).at(-1)).toEqual({ permission: "deny" });
  });

  /** A run with Ask first that asks to use `tool`, and is allowed. */
  async function allowed(tool: string, input: object) {
    const asked = await run([{ permission: tool, input }], { ask: true, onEvent: (event, run) => event.type === "permission" && run.permit(event.id, true) });
    await asked.run.ended;
    return asked;
  }

  it("with Ask first, asks you before the tool box's own tools too, in plain words", async () => {
    const tool = "mcp__kinemate__part_info";
    const { events, records } = await allowed(tool, { path: "Line/Stopper Rod" });
    expect(events).toContainEqual({ type: "permission", id: expect.any(String), words: "Looking at Stopper Rod" });
    expect((await records()).at(-1)).toEqual({ permission: "allow" });
    const [start] = await fake.starts();
    expect(start.args.join(" ")).not.toContain(tool);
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

  it("searches the web without asking, in plain words, and says why a page couldn't be read", async () => {
    const { run: started, events } = await run([
      { web: "WebSearch", args: { query: "AB32-25 cylinder stroke" } },
      { web: "WebFetch", args: { url: "https://www.example.com/cylinders/ab32", prompt: "What is the stroke?" }, fails: "The site refused the request (403)." },
    ]);
    expect((await started.ended).end).toBe("done");
    expect(events).toContainEqual({ type: "tool", id: expect.any(String), tool: "web_search", words: "Searching the web for AB32-25 cylinder stroke", paths: [] });
    expect(events).toContainEqual({ type: "tool", id: expect.any(String), tool: "web_fetch", words: "Reading example.com", paths: [] });
    expect(events).toContainEqual({ type: "tool-end", id: expect.any(String), failed: true, why: "The site refused the request (403)." });
    expect(kinds(events)).not.toContain("permission");
  });

  it("with Ask first, asks you before a web search too", async () => {
    const { events } = await allowed("WebSearch", { query: "AB32-25 cylinder" });
    expect(events).toContainEqual({ type: "permission", id: expect.any(String), words: "Searching the web for AB32-25 cylinder" });
  });
});

describe("a chat's Claude Code session", () => {
  const fake = useFakeClaude();

  it("is kept by the first turn and resumed by the next in the same folder, which counts only its own cost", async () => {
    const work = path.join(await scratchFolder(), "chat");
    const first = await run([{ say: "A stopper." }], { work });
    const firstEnd = await first.run.ended;
    const kept = first.events.filter((event) => event.type === "session");
    // One when the session starts, one at the end with what it cost so far.
    expect(kept).toEqual([
      { type: "session", id: expect.any(String) },
      { type: "session", id: kept[0]!.type === "session" ? kept[0]!.id : "", total: { usd: firstEnd.usd, models: { "claude-opus-5-5": firstEnd.tokens } } },
    ]);
    const [, counted] = kept as Extract<RunEvent, { type: "session" }>[];

    // The stand-in keeps its sessions in the first run's folder: the second run uses the same.
    const sessions = path.join(first.folder, "sessions");
    const second = await run([{ say: "It rises 25 mm." }], { work, resume: counted!.id, before: counted!.total, fresh: "The chat so far: …", message: "How far?", sessions });
    const secondEnd = await second.run.ended;
    expect(secondEnd.end).toBe("done");
    const [, resumed] = await fake.starts();
    expect(resumed!.args).toContain(`--resume=${counted!.id}`);
    expect(await realpath(resumed!.cwd)).toBe(await realpath(work));
    const [{ prompt }] = await second.records();
    expect(prompt).toBe("How far?");
    // The session goes on, so no new one is told; its total counts both turns, the run only its own.
    expect(second.events.filter((event) => event.type === "session")).toEqual([{ type: "session", id: counted!.id, total: { usd: expect.closeTo(firstEnd.usd * 2, 9), models: expect.any(Object) } }]);
    expect(secondEnd.usd).toBeCloseTo(firstEnd.usd, 9);
    expect(secondEnd.tokens).toEqual(firstEnd.tokens);
  });

  it("tells what it cost so far even when that number ends the run at the spending limit, as through a gateway", async () => {
    const work = path.join(await scratchFolder(), "chat");
    const first = await run([{ say: "A stopper." }], { work, runsOn: "gateway.example" });
    const { usd } = await first.run.ended;
    const [session] = first.events.filter((event) => event.type === "session");
    // The first turn's cost is unknown here, so what Claude Code says at the end counts both, past the limit of one and a half.
    const second = await run([{ say: "It rises 25 mm." }], { work, runsOn: "gateway.example", resume: session?.type === "session" ? session.id : "", fresh: "The chat so far: …", spendingLimitUsd: usd * 1.5, sessions: path.join(first.folder, "sessions") });
    expect((await second.run.ended).end).toBe("spending-limit");
    expect(second.events).toContainEqual(expect.objectContaining({ type: "session", total: expect.objectContaining({ usd: expect.closeTo(usd * 2, 9) }) }));
  });

  it("starts a new session from the chat so far when it can't resume, and nobody sees the try that failed", async () => {
    const gone = randomUUID();
    const { run: started, events, records } = await run([{ say: "From the summary." }], { resume: gone, fresh: "The chat so far: …\n\nNow: How far?", message: "How far?" });
    const end = await started.ended;
    expect(end.end).toBe("done");
    expect(kinds(events)).toEqual(["session", "text", "session", "end"]);
    const [session] = events;
    expect(session).toEqual({ type: "session", id: expect.any(String) });
    expect(session).not.toEqual({ type: "session", id: gone });
    const starts = await fake.starts();
    expect(starts.map((start) => start.args.some((arg) => arg.startsWith("--resume=")))).toEqual([true, false]);
    // Only the second start played the script, from the chat so far.
    expect((await records()).map((record) => record.prompt)).toEqual(["The chat so far: …\n\nNow: How far?"]);
  });
});
