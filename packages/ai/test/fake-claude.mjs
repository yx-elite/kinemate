#!/usr/bin/env node
// A stand-in for `claude`, for tests. It answers like Claude Code 2.1.337 does through the
// Agent SDK: the message shapes are copied from real runs. Set by the test:
//   FAKE_CLAUDE_CASE    ok (the default), signed-out, sign-in-fails, sign-out-fails, key-rejected,
//                       usage-limit, billing, too-old, hang
//   FAKE_CLAUDE_CASE_FILE  a file that holds the case. It wins over FAKE_CLAUDE_CASE when it exists.
//                       Browser tests use it to change the case while the helper keeps running.
//   FAKE_CLAUDE_RECORD  a file. Each start adds one line: its arguments, environment, folder and pid.
//   FAKE_CLAUDE_RESETS_AT  when the usage limit resets, in seconds since 1970. Two hours away if unset.
//   FAKE_CLAUDE_SIGNED_IN  a file that says "in" or "out". A test writes "in" when the person
//                       "finished signing in in the browser", and `auth logout` writes "out". While
//                       it exists, it wins over the case: "in" is signed in, "out" is signed out.
//   BROWSER             the program `auth login` opens the sign-in page with, as real Claude Code does.
//                       Tests set it to a recorder. A `.js` or `.mjs` file runs with Node.
//   FAKE_CLAUDE_SESSIONS  a folder that stands in for Claude Code's own: a run keeps its session there,
//                       with the folder it ran in and its totals so far, and `--resume` goes on from
//                       one only in that same folder, as real Claude Code keeps sessions by folder.
//                       Unset, every `--resume` goes on.
//
// `auth login` prints what real Claude Code 2.1.337 prints, opens BROWSER, then waits. It ends
// with code 0 once FAKE_CLAUDE_SIGNED_IN says "in". With sign-in-fails it ends with code 1 at once.
// `auth logout` writes "out" and ends with code 0, or with code 1 for sign-out-fails. With hang it waits.
import { spawn } from "node:child_process";
import { appendFileSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { createInterface } from "node:readline";

const SIGNED_OUT = ["signed-out", "sign-in-fails"];
/** The address real Claude Code prints, with made-up values. It holds no secret. */
const SIGN_IN_PAGE =
  "https://claude.ai/oauth/authorize?code=true&client_id=fake-client&response_type=code" +
  "&redirect_uri=http%3A%2F%2Flocalhost%3A54545%2Fcallback&scope=user%3Aprofile&state=fake-state";
const chosen = caseFromFile() || process.env.FAKE_CLAUDE_CASE || "ok";
const answer = { in: SIGNED_OUT.includes(chosen) ? "ok" : chosen, out: "signed-out" }[signInFile()] ?? chosen;
const args = process.argv.slice(2);

if (process.env.FAKE_CLAUDE_RECORD) {
  const start = { args, env: process.env, cwd: process.cwd(), pid: process.pid, script: process.argv[1] };
  appendFileSync(process.env.FAKE_CLAUDE_RECORD, `${JSON.stringify(start)}\n`);
}

if (args[0] === "--version") {
  console.log("2.1.337 (Claude Code)");
} else if (args[0] === "auth" && args[1] === "status") {
  // Real Claude Code also prints your email and organisation. Tests check Kinemate drops them.
  const signedIn = !SIGNED_OUT.includes(answer);
  const status = signedIn
    ? {
        loggedIn: true,
        authMethod: "claude.ai",
        apiProvider: "firstParty",
        email: "fake.person@example.org",
        orgId: "7d1f0c3e-5a7b-4c2d-9e8f-123456789abc",
        orgName: "Fake Machines Ltd",
        subscriptionType: "max",
      }
    : { loggedIn: false, authMethod: "none", apiProvider: "firstParty" };
  console.log(JSON.stringify(status, null, 2));
  process.exitCode = signedIn ? 0 : 1;
} else if (args[0] === "auth" && args[1] === "login") {
  signIn();
} else if (args[0] === "auth" && args[1] === "logout") {
  signOut();
} else {
  converse();
}

function signIn() {
  process.stdout.write(`Opening browser to sign in…\nIf the browser didn't open, visit:\n${SIGN_IN_PAGE}\nPaste code here if prompted > `);
  openBrowser(SIGN_IN_PAGE);
  if (answer === "sign-in-fails") {
    process.stderr.write("Login failed: the sign-in was refused.\n");
    process.exit(1);
  }
  setInterval(() => signInFile() === "in" && process.exit(0), 50);
}

function signOut() {
  if (answer === "hang") return void setInterval(() => {}, 60_000);
  if (answer === "sign-out-fails") {
    process.stderr.write("Logout failed: the sign-out was refused.\n");
    process.exit(1);
  }
  if (process.env.FAKE_CLAUDE_SIGNED_IN) writeFileSync(process.env.FAKE_CLAUDE_SIGNED_IN, "out");
  console.log("Successfully logged out from your Anthropic account.");
}

function openBrowser(page) {
  const browser = process.env.BROWSER;
  if (!browser) return;
  const [file, args] = /\.[cm]?js$/i.test(browser) ? [process.execPath, [browser, page]] : [browser, [page]];
  spawn(file, args, { stdio: "ignore", windowsHide: true }).unref();
}

/** "in", "out", or "" when no test has written the file yet. */
function signInFile() {
  try {
    return process.env.FAKE_CLAUDE_SIGNED_IN ? readFileSync(process.env.FAKE_CLAUDE_SIGNED_IN, "utf8").trim() : "";
  } catch {
    return "";
  }
}

const EFFORTS = ["low", "medium", "high", "xhigh", "max"];
/** The model menu Claude Code 2.1.337 sends in its answer to `initialize`, cut short. */
const MODELS = [
  { value: "default", resolvedModel: "claude-opus-5-5", displayName: "Default (recommended)", description: "Opus 5.5 · Best for everyday, complex tasks", supportedEffortLevels: EFFORTS },
  { value: "opus", resolvedModel: "claude-opus-5-5", displayName: "Opus 5.5", description: "For complex work and everyday tasks", supportedEffortLevels: EFFORTS },
  { value: "fable", resolvedModel: "claude-fable-5-2", displayName: "Fable 5.2", description: "For your toughest challenges", supportedEffortLevels: EFFORTS },
  { value: "sonnet", resolvedModel: "claude-sonnet-5-5", displayName: "Sonnet 5.5", description: "Most efficient for simpler tasks", supportedEffortLevels: EFFORTS },
  { value: "haiku", resolvedModel: "claude-haiku-5-5", displayName: "Haiku 5.5", description: "Fastest for quick answers", supportedEffortLevels: ["low", "medium", "high"] },
];

/** Who is signed in, as Claude Code 2.1.337 sends it in its answer to `initialize`. */
const ACCOUNT = { email: "engineer@example.com", organization: "Example", subscriptionType: "Claude Max", apiProvider: "firstParty" };

/** A time `hours` from now, as Claude Code writes it: microseconds and an offset, such as 2026-12-12T15:50:00.489008+00:00. */
const later = (hours) => new Date(Date.now() + hours * 3_600_000).toISOString().replace("Z", "008+00:00");

/**
 * Claude Code 2.1.337's answer to `get_usage` on a plan login, cut short: the 5-hour window, the
 * weekly one, and the weekly one of one model, which is full, with extra usage off. It resets 3 hours
 * and 3 days from now, so a test never sees a window that already reset.
 */
function usage() {
  const [hours, days] = [later(3), later(72)];
  return {
    session: { total_cost_usd: 0, total_api_duration_ms: 0, total_duration_ms: 0, total_lines_added: 0, total_lines_removed: 0, model_usage: {} },
    subscription_type: "max",
    rate_limits_available: true,
    rate_limits: {
      five_hour: { utilization: 5, utilization_precise: 4.2, resets_at: hours },
      seven_day: { utilization: 71, utilization_precise: 70.4, resets_at: days },
      seven_day_opus: null,
      extra_usage: { is_enabled: false, monthly_limit: null, used_credits: null, utilization: null },
      limits: [
        { kind: "session", group: "session", percent: 5, percent_precise: 4.2, resets_at: hours, severity: "normal", is_active: false, scope: null },
        { kind: "weekly_all", group: "weekly", percent: 71, percent_precise: 70.4, resets_at: days, severity: "normal", is_active: true, scope: null },
        { kind: "weekly_scoped", group: "weekly", percent: 100, percent_precise: 100, resets_at: days, severity: "critical", is_active: false, scope: { model: { display_name: "Fable", id: null }, surface: null } },
      ],
      model_scoped: [{ display_name: "Fable", utilization: 100, utilization_precise: 100, resets_at: days }],
    },
    behaviors: null,
  };
}

/**
 * The SDK's side: one `initialize` request, then one user message, then stdin closes. With
 * FAKE_CLAUDE_SCRIPT set and a tool box sent in `initialize`, the user message starts a run instead
 * (fake-claude-run.mjs). The test question sends no tool box, so it still gets its short answer
 * while a browser test's helper has a script set.
 */
function converse() {
  // A run script with `hangAtStart`: started, but it never reads or answers anything.
  if (hangsAtStart()) return void setInterval(() => {}, 60_000);
  const resumed = args.find((arg) => arg.startsWith("--resume="))?.slice("--resume=".length);
  const kept = resumed && keptSession(resumed);
  const session = resumed ?? randomUUID();
  const write = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
  const send = (message) => write({ ...message, uuid: randomUUID(), session_id: session });
  const waiting = new Map();
  const ask = (request) =>
    new Promise((resolve) => {
      const id = randomUUID();
      waiting.set(id, resolve);
      write({ type: "control_request", request_id: id, request });
    });
  let servers, system;
  const lines = createInterface({ input: process.stdin });
  lines.on("line", async (line) => {
    const message = JSON.parse(line);
    if (message.type === "control_request") {
      // Claude Code 2.1.326 and newer take MCP servers in `initialize`, and say they did.
      const applied = "mcpServers" in message.request ? { mcp_servers_applied: true } : {};
      const initialize = message.request.subtype === "initialize";
      if (initialize) [servers, system] = [message.request.mcpServers, message.request.systemPrompt];
      const answers = { initialize: { ...applied, models: MODELS, account: ACCOUNT }, get_usage: usage() };
      write({ type: "control_response", response: { subtype: "success", request_id: message.request_id, response: answers[message.request.subtype] ?? applied } });
    }
    if (message.type === "control_response") waiting.get(message.response.request_id)?.(message.response.response);
    if (message.type !== "user") return;
    if (kept === null) return noSession(send, resumed);
    const sessions = process.env.FAKE_CLAUDE_SESSIONS;
    const keep = sessions && { file: path.join(sessions, `${session}.json`), cwd: realpathSync(process.cwd()), before: kept || undefined };
    const run = { id: session, resumed, ...(keep && { keep }) };
    if (process.env.FAKE_CLAUDE_SCRIPT && servers?.kinemate) (await import("./fake-claude-run.mjs")).playRun({ send, ask, servers, system, prompt: textOf(message.message?.content), session: run });
    else reply(send);
  });
  lines.on("close", () => {
    if (answer !== "hang") process.exit(0);
  });
}

/** True when the run script asks the stand-in to never answer. A missing or odd script asks nothing. */
function hangsAtStart() {
  try {
    return JSON.parse(readFileSync(process.env.FAKE_CLAUDE_SCRIPT ?? "", "utf8")).hangAtStart === true;
  } catch {
    return false;
  }
}

function reply(send) {
  send({
    type: "system",
    subtype: "init",
    cwd: process.cwd(),
    tools: [],
    mcp_servers: [],
    model: "claude-haiku-5-5",
    permissionMode: "default",
    apiKeySource: process.env.ANTHROPIC_API_KEY ? "ANTHROPIC_API_KEY" : "none",
    claude_code_version: "2.1.337",
  });
  if (answer === "hang") {
    setInterval(() => {}, 60_000);
    return;
  }
  if (answer === "ok") {
    send(assistant("ready"));
    send(rateLimit("allowed"));
    send(result({ is_error: false, result: "ready", total_cost_usd: 0.0001316 }));
    return;
  }
  const failure = FAILURES[answer];
  if (failure.rateLimit) send(rateLimit("rejected"));
  send({ ...assistant(failure.text, "<synthetic>"), error: failure.error });
  send(result({ is_error: true, result: failure.text, total_cost_usd: 0 }));
}

/**
 * The typed error and words for each failure. The typed errors come from the Agent SDK's types.
 * The words for signed-out and key-rejected are copied from real runs of Claude Code 2.1.337.
 */
const FAILURES = {
  "signed-out": { error: "authentication_failed", text: "Not logged in · Please run /login" },
  "key-rejected": { error: "authentication_failed", text: "Invalid API key · Fix external API key" },
  "usage-limit": { error: "rate_limit", text: "You've hit your limit", rateLimit: true },
  billing: { error: "billing_error", text: "Credit balance is too low" },
  "too-old": {
    error: "invalid_request",
    text: "API Error: claude-haiku-5-5 does not support this model; version 2.2.0 or newer is required",
  },
};

function rateLimit(status) {
  return { type: "rate_limit_event", rate_limit_info: { status, resetsAt: inTwoHours(), rateLimitType: "five_hour" } };
}

function assistant(text, model = "claude-haiku-5-5") {
  return {
    type: "assistant",
    message: { id: "msg_fake", type: "message", role: "assistant", model, content: [{ type: "text", text }], stop_reason: null },
    parent_tool_use_id: null,
  };
}

function result(fields) {
  return {
    type: "result",
    subtype: "success",
    duration_ms: 900,
    duration_api_ms: 600,
    num_turns: 1,
    stop_reason: "end_turn",
    usage: {},
    modelUsage: {},
    permission_denials: [],
    ...fields,
  };
}

/** Seconds since 1970, as Claude Code sends `resetsAt`. */
function inTwoHours() {
  return Number(process.env.FAKE_CLAUDE_RESETS_AT) || Math.floor(Date.now() / 1000) + 7200;
}

function caseFromFile() {
  const file = process.env.FAKE_CLAUDE_CASE_FILE;
  try {
    return file ? readFileSync(file, "utf8").trim() : "";
  } catch {
    return "";
  }
}

/** The words of a message's content, which the Agent SDK sends as a string or as blocks. */
function textOf(content) {
  return typeof content === "string" ? content : (content ?? []).map((block) => block.text ?? "").join("");
}

/**
 * The session `--resume` names, as FAKE_CLAUDE_SESSIONS keeps it: its totals so far, or false when
 * nothing keeps sessions. Null when it isn't there, or was kept for another folder.
 */
function keptSession(id) {
  const sessions = process.env.FAKE_CLAUDE_SESSIONS;
  if (!sessions) return false;
  try {
    const kept = JSON.parse(readFileSync(path.join(sessions, `${id}.json`), "utf8"));
    return kept.cwd === realpathSync(process.cwd()) ? kept : null;
  } catch {
    return null;
  }
}

/** A resume of a session that isn't there: Claude Code fails before it does anything, and exits with code 1. */
function noSession(send, id) {
  const said = `No conversation found with session ID: ${id}`;
  process.stderr.write(`${said}\n`);
  send({ type: "result", subtype: "error_during_execution", is_error: true, duration_ms: 10, duration_api_ms: 0, num_turns: 0, stop_reason: null, total_cost_usd: 0, usage: {}, modelUsage: {}, permission_denials: [], errors: [said] });
  setTimeout(() => process.exit(1), 50);
}
