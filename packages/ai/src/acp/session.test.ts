import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { InitializeResponse } from "@agentclientprotocol/sdk/unstable";
import { afterAll, describe, expect, it } from "vitest";
import { RUN_INSTRUCTIONS } from "../run-prompt.ts";
import { ANTIGRAVITY, GEMINI_CLI, OPENCODE } from "./programs.ts";
import { capabilitiesOf } from "../registry.ts";
import { acpEnvironment } from "./run.ts";
import { goOnWith, launchArgs, NoInstructions, placeInstructions, placeSettings, sessionMeta } from "./session.ts";

const scratch: string[] = [];
afterAll(() => Promise.all(scratch.map((folder) => rm(folder, { recursive: true, force: true }))));

const initialized = (agentCapabilities: InitializeResponse["agentCapabilities"]): InitializeResponse => ({ protocolVersion: 1, agentCapabilities });
const AGY = initialized({ loadSession: true, sessionCapabilities: { resume: {} }, _meta: { antigravity: { systemPrompt: { append: true } } } });

describe("Kinora's instructions", () => {
  it("go in agy's _meta with a new session only, beside its extras", () => {
    expect(sessionMeta(ANTIGRAVITY, AGY, true)).toEqual({ _meta: { antigravity: { eagerMcpServers: ["kinemate"], systemPrompt: { append: RUN_INSTRUCTIONS } } } });
    expect(sessionMeta(ANTIGRAVITY, AGY, false)).toEqual({ _meta: { antigravity: { eagerMcpServers: ["kinemate"] } } });
  });

  it("stop the run when agy doesn't advertise where they go", () => {
    expect(() => sessionMeta(ANTIGRAVITY, initialized({}), true)).toThrow(NoInstructions);
  });

  it("go in the program's own file in the folder it works in, and the other programs' files Kinemate wrote go", async () => {
    const work = await mkdtemp(path.join(os.tmpdir(), "km-acp-session-"));
    scratch.push(work);
    await placeInstructions(GEMINI_CLI, work);
    const gemini = path.join(work, "GEMINI.md");
    expect(await readFile(gemini, "utf8")).toContain(RUN_INSTRUCTIONS);
    if (process.platform !== "win32") expect((await stat(gemini)).mode & 0o777).toBe(0o600);
    // Once the chat runs on OpenCode, Kinemate's GEMINI.md goes. A file Kinemate didn't write stays.
    await writeFile(path.join(work, "CLAUDE.md"), "Not Kinemate's.");
    await placeInstructions(OPENCODE, work);
    await expect(stat(gemini)).rejects.toThrow();
    expect(await readFile(path.join(work, "AGENTS.md"), "utf8")).toContain(RUN_INSTRUCTIONS);
    expect(await readFile(path.join(work, "CLAUDE.md"), "utf8")).toBe("Not Kinemate's.");
    expect(sessionMeta(GEMINI_CLI, initialized({}), true)).toEqual({});
  });
});

describe("Gemini CLI's settings in the chat's folder", () => {
  it("offer only the web and the tool box, each asking first, and go once the chat moves on", async () => {
    const work = await mkdtemp(path.join(os.tmpdir(), "km-acp-settings-"));
    scratch.push(work);
    await placeInstructions(GEMINI_CLI, work);
    const file = path.join(work, ".gemini", "settings.json");
    const text = await readFile(file, "utf8");
    // Gemini CLI reads past a comment line.
    const settings = JSON.parse(text.split("\n").slice(1).join("\n")) as { tools: { core: string[]; confirmationRequired: string[]; allowed: string[]; discoveryCommand: string; callCommand: string }; hooksConfig: { enabled: boolean } };
    expect(settings.tools.core).toEqual(expect.arrayContaining(["google_web_search", "web_fetch", "mcp_kinemate_overview", "mcp_kinemate_ask_engineer"]));
    expect(settings.tools.core.filter((tool) => !tool.startsWith("mcp_kinemate_"))).toEqual(["google_web_search", "web_fetch"]);
    expect(settings.tools.confirmationRequired).toEqual(settings.tools.core);
    // Your own allowed tools and your own command's tools are gone.
    expect(settings.tools).toMatchObject({ allowed: [], discoveryCommand: "", callCommand: "" });
    expect(settings.hooksConfig.enabled).toBe(false);
    // Your restricted mode would make it skip these settings.
    expect(GEMINI_CLI.env).toMatchObject({ GEMINI_CLI_TRUST_WORKSPACE: "true", GEMINI_RESTRICTED_MODE: "" });
    expect(GEMINI_CLI.args).toEqual(expect.arrayContaining(["--allowed-mcp-server-names", "kinemate", "--extensions", "none"]));
    await placeInstructions(OPENCODE, work);
    await expect(stat(file)).rejects.toThrow();
  });
});

describe("OpenCode's rules", () => {
  it("deny every tool after yours, and ask before the tool box's and the web's", () => {
    const config = JSON.parse(OPENCODE.env.OPENCODE_CONFIG_CONTENT ?? "{}") as { permission: Record<string, string>; default_agent: string; agent: { build: { mode: string; permission: Record<string, string> } } };
    const keys = Object.keys(config.permission);
    expect(keys.slice(0, 2)).toEqual(["*", "**"]);
    expect(config.permission).toEqual({ "*": "deny", "**": "deny", "kinemate_*": "ask", websearch: "ask", webfetch: "ask" });
    expect(config.agent.build.permission).toEqual(config.permission);
    // A build agent of yours made a subagent would leave a run on another agent, with its own rules.
    expect(config).toMatchObject({ default_agent: "build", agent: { build: { mode: "primary" } } });
    expect(OPENCODE.env).toMatchObject({ OPENCODE_PERMISSION: "", OPENCODE_PURE: "1", OPENCODE_DISABLE_CLAUDE_CODE: "1", OPENCODE_DISABLE_EXTERNAL_SKILLS: "1" });
  });
});

describe("going on from a session", () => {
  it("uses the program's choice when it offers both, else the one it offers", () => {
    const both = initialized({ loadSession: true, sessionCapabilities: { resume: {} } });
    expect(goOnWith(ANTIGRAVITY, both)).toBe("resume");
    expect(goOnWith(OPENCODE, both)).toBe("load");
    expect(goOnWith(ANTIGRAVITY, initialized({ loadSession: true }))).toBe("load");
    expect(goOnWith(GEMINI_CLI, initialized({ sessionCapabilities: { resume: {} } }))).toBe("resume");
    expect(goOnWith(GEMINI_CLI, initialized({}))).toBeUndefined();
  });
});

describe("a saved API key", () => {
  it("runs agy on a Gemini folder of its own that says to use the key, and leaves the others' arguments alone", async () => {
    const work = await mkdtemp(path.join(os.tmpdir(), "km-acp-key-"));
    scratch.push(work);
    expect(await launchArgs(ANTIGRAVITY, work)).toEqual(["acp"]);
    const own = path.join(work, "antigravity-key");
    expect(await launchArgs(ANTIGRAVITY, work, "a-gemini-key")).toEqual(["acp", "--gemini-dir", own]);
    const settings = await readFile(path.join(own, "antigravity-cli", "settings.json"), "utf8");
    expect(JSON.parse(settings)).toEqual({ modelProvider: "gemini" });
    expect(settings).not.toContain("a-gemini-key");
    expect(await launchArgs(GEMINI_CLI, work, "a-gemini-key")).toEqual(GEMINI_CLI.args);
    expect(acpEnvironment(ANTIGRAVITY, "a-gemini-key").GEMINI_API_KEY).toBe("a-gemini-key");
  });

  it("makes Gemini CLI use the key even when your own settings choose a Google sign-in", async () => {
    const work = await mkdtemp(path.join(os.tmpdir(), "km-acp-key-"));
    scratch.push(work);
    const read = async () => JSON.parse((await readFile(path.join(work, ".gemini", "settings.json"), "utf8")).split("\n").slice(1).join("\n")) as Record<string, { auth?: unknown; core?: unknown }>;
    await placeSettings(GEMINI_CLI, work, true);
    const keyed = await read();
    expect(keyed.security).toEqual({ auth: { selectedType: "gemini-api-key" } });
    expect(keyed.tools?.core).toBeDefined();
    await placeInstructions(GEMINI_CLI, work);
    expect((await read()).security).toBeUndefined();
  });

  it("makes every run paid as it goes, with no plan", () => {
    const connection = { kind: "antigravity" as const, program: "agy" };
    expect(capabilitiesOf(connection)).toMatchObject({ paysPerRun: false, planLimit: true });
    expect(capabilitiesOf({ ...connection, via: "key", apiKey: "a-gemini-key" })).toMatchObject({ paysPerRun: true, planLimit: false });
    expect(capabilitiesOf({ kind: "gemini-cli", program: "gemini", via: "key", apiKey: "a-gemini-key" })).toMatchObject({ paysPerRun: true, planLimit: false });
  });
});
