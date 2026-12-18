import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cleanEnvironment, gatewayHost, yourClaudeProvider } from "./environment.ts";
import { claudeCapabilities } from "./run.ts";

const scratch: string[] = [];
afterAll(() => Promise.all(scratch.map((folder) => rm(folder, { recursive: true, force: true }))));

describe("cleanEnvironment", () => {
  const yours = { PATH: "/usr/bin", HOME: "/Users/someone", CLAUDE_CONFIG_DIR: "/Users/someone/.claude-work" };

  it("keeps the rest of your environment, because the Agent SDK replaces it completely", () => {
    expect(cleanEnvironment("claude-code", undefined, { ...yours, CLAUDECODE: "1" }, "darwin")).toEqual(yours);
  });

  it("on Windows, removes names in any case, and still sets the key", () => {
    const windows = { Path: "C:\\Windows", claudecode: "1", Claude_Code_Session_Id: "x", anthropic_api_key: "sk-ant-old" };
    expect(cleanEnvironment("api-key", "sk-ant-new", windows, "win32")).toEqual({
      Path: "C:\\Windows",
      ANTHROPIC_API_KEY: "sk-ant-new",
    });
  });

  it("on Mac and Linux, names keep their case, as the system does", () => {
    expect(cleanEnvironment("claude-code", undefined, { claudecode: "1" }, "darwin", {})).toEqual({ claudecode: "1" });
  });

  it("refuses API key mode without a key", () => {
    expect(() => cleanEnvironment("api-key", undefined, yours, "darwin")).toThrow();
  });

  it("adds the model service of your Claude Code settings to your sign-in, never to Kinemate's API key", () => {
    const gateway = { ANTHROPIC_BASE_URL: "https://gateway.example/anthropic", ANTHROPIC_AUTH_TOKEN: "gw-token" };
    // A stray token in your shell still goes; the one your settings name comes in.
    expect(cleanEnvironment("claude-code", undefined, { PATH: "/usr/bin", ANTHROPIC_AUTH_TOKEN: "stray" }, "darwin", gateway)).toEqual({ PATH: "/usr/bin", ...gateway });
    expect(cleanEnvironment("api-key", "sk-ant-new", { PATH: "/usr/bin" }, "darwin", gateway)).toEqual({ PATH: "/usr/bin", ANTHROPIC_API_KEY: "sk-ant-new" });
    // Another address in your shell never gets Kinemate's key either.
    expect(cleanEnvironment("api-key", "sk-ant-new", { PATH: "/usr/bin", ANTHROPIC_BASE_URL: "https://elsewhere.example" }, "darwin")).toEqual({ PATH: "/usr/bin", ANTHROPIC_API_KEY: "sk-ant-new" });
  });
});

describe("your Claude Code settings", () => {
  async function settingsFolder(settings: unknown): Promise<string> {
    const folder = await mkdtemp(path.join(os.tmpdir(), "km-claude-settings-"));
    scratch.push(folder);
    await writeFile(path.join(folder, "settings.json"), typeof settings === "string" ? settings : JSON.stringify(settings));
    return folder;
  }

  it("give only where Claude Code runs, its sign-in there and its models, from CLAUDE_CONFIG_DIR", async () => {
    const env = {
      ANTHROPIC_BASE_URL: "https://gateway.example",
      ANTHROPIC_AUTH_TOKEN: "gw-token",
      ANTHROPIC_MODEL: "big-model",
      ANTHROPIC_DEFAULT_SONNET_MODEL: "mid-model",
      ANTHROPIC_API_KEY: "sk-ant-not-taken",
      CLAUDE_CODE_USE_BEDROCK: "1",
      ANTHROPIC_DEFAULT_HAIKU_MODEL: 3,
      DISABLE_TELEMETRY: "1",
    };
    const folder = await settingsFolder({ env, permissions: { allow: ["Bash"] } });
    expect(yourClaudeProvider({ CLAUDE_CONFIG_DIR: folder }, "/nowhere")).toEqual({
      ANTHROPIC_BASE_URL: "https://gateway.example",
      ANTHROPIC_AUTH_TOKEN: "gw-token",
      ANTHROPIC_MODEL: "big-model",
      ANTHROPIC_DEFAULT_SONNET_MODEL: "mid-model",
    });
  });

  it("read a file saved with a byte-order mark, as some Windows editors save it", async () => {
    const folder = await settingsFolder(`\uFEFF${JSON.stringify({ env: { ANTHROPIC_BASE_URL: "https://gateway.example" } })}`);
    expect(yourClaudeProvider({ CLAUDE_CONFIG_DIR: folder }, "/nowhere")).toEqual({ ANTHROPIC_BASE_URL: "https://gateway.example" });
  });

  it("give nothing when the file is missing, broken or has no env block", async () => {
    expect(yourClaudeProvider({ CLAUDE_CONFIG_DIR: path.join(os.tmpdir(), "km-no-such-folder") })).toEqual({});
    expect(yourClaudeProvider({ CLAUDE_CONFIG_DIR: await settingsFolder("{ not json") })).toEqual({});
    expect(yourClaudeProvider({ CLAUDE_CONFIG_DIR: await settingsFolder({ env: ["ANTHROPIC_MODEL"] }) })).toEqual({});
    expect(yourClaudeProvider({ CLAUDE_CONFIG_DIR: await settingsFolder(null) })).toEqual({});
  });

  it("name a gateway by its host, and Anthropic's own service by nothing", () => {
    expect(gatewayHost({ ANTHROPIC_BASE_URL: "https://gateway.example:8443/v1" })).toBe("gateway.example:8443");
    expect(gatewayHost({ ANTHROPIC_BASE_URL: "https://api.anthropic.com" })).toBeUndefined();
    expect(gatewayHost({ ANTHROPIC_BASE_URL: "not an address" })).toBeUndefined();
    expect(gatewayHost({})).toBeUndefined();
  });

  it("make the cost not exact, pay per run and leave no Claude plan to read, when Claude Code runs on another service", () => {
    expect(claudeCapabilities("claude-code")).toMatchObject({ exactCost: true, planLimit: true, paysPerRun: false });
    expect(claudeCapabilities("claude-code", "gateway.example")).toMatchObject({ exactCost: false, planLimit: false, paysPerRun: true });
  });
});
