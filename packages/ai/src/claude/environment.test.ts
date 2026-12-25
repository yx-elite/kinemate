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

describe("a model service with your own sign-in", () => {
  const A = { ANTHROPIC_BASE_URL: "https://a.example/anthropic" };
  const B = { ANTHROPIC_BASE_URL: "https://b.example/anthropic" };
  const ANTHROPIC = { ANTHROPIC_BASE_URL: "https://api.anthropic.com" };
  const tokenA = { ANTHROPIC_AUTH_TOKEN: "token-of-a" };
  const tokenB = { ANTHROPIC_AUTH_TOKEN: "token-of-b" };
  const extrasOfA = { ANTHROPIC_CUSTOM_HEADERS: "x-a-key: key-of-a", ANTHROPIC_MODEL: "model-of-a", ANTHROPIC_DEFAULT_HAIKU_MODEL: "small-of-a" };
  const opus = { ANTHROPIC_MODEL: "opus" };

  /** What Claude Code is given, beside your sign-in, when your shell and your Claude Code settings name these. */
  const given = (shell: Record<string, string>, settings: Record<string, string>, platform: NodeJS.Platform = "darwin") => {
    const signIn = { CLAUDE_CODE_OAUTH_TOKEN: "your-own-sign-in" };
    const { CLAUDE_CODE_OAUTH_TOKEN, ...rest } = cleanEnvironment("claude-code", undefined, { ...signIn, ...shell }, platform, settings);
    expect(CLAUDE_CODE_OAUTH_TOKEN).toBe("your-own-sign-in");
    return rest;
  };

  // Claude Code sends your own Claude sign-in to an address that comes without a token.
  it.each([
    ["your shell names an address and its token", { ...A, ...tokenA, ...extrasOfA }, {}, { ...A, ...tokenA, ...extrasOfA }],
    ["your settings name both", {}, { ...B, ...tokenB }, { ...B, ...tokenB }],
    ["both name both: your settings win, and nothing for the other address comes along", { ...A, ...tokenA, ...extrasOfA }, { ...B, ...tokenB }, { ...B, ...tokenB }],
    ["your shell names the address, and your settings the token", A, tokenA, { ...A, ...tokenA }],
    ["your settings name the address, and your shell the token", tokenB, B, { ...B, ...tokenB }],
    ["both name the same address, and your shell the token", { ...A, ...tokenA }, A, { ...A, ...tokenA }],
  ])("follows an address with its token: %s", (_, shell, settings, expected) => {
    expect(given(shell, settings)).toEqual(expected);
  });

  it.each([
    ["your shell names only an address: its headers and models stay out too", { ...A, ...extrasOfA }, {}, {}],
    ["your shell names only an address, and your settings a model", A, opus, opus],
    ["your settings name only an address", {}, { ...B, ANTHROPIC_MODEL: "model-of-b" }, {}],
    ["the token in your shell is for another address than the one in your settings", { ...A, ...tokenA }, B, {}],
    ["the token in your shell is for Anthropic, and your settings name another address", { ...ANTHROPIC, ...tokenA }, B, {}],
    ["the token is blank", { ...A, ANTHROPIC_AUTH_TOKEN: " " }, {}, {}],
    ["the address is Anthropic's, but not encrypted", { ANTHROPIC_BASE_URL: "http://api.anthropic.com" }, {}, {}],
  ])("gives no address without its token, so your sign-in goes only to Anthropic: %s", (_, shell, settings, expected) => {
    expect(given(shell, settings)).toEqual(expected);
  });

  it("on Anthropic's own service, takes a token from your settings and never one from your shell", () => {
    expect(given({ ...tokenA, ...opus }, {})).toEqual(opus);
    expect(given({ ...ANTHROPIC, ...tokenA }, {})).toEqual(ANTHROPIC);
    expect(given(tokenA, tokenB)).toEqual(tokenB);
  });

  it("on Windows, finds the address and its token in any case", () => {
    expect(given({ Anthropic_Base_Url: A.ANTHROPIC_BASE_URL }, {}, "win32")).toEqual({});
    expect(given({ anthropic_base_url: A.ANTHROPIC_BASE_URL, anthropic_auth_token: "token-of-a" }, {}, "win32")).toEqual({ ...A, ...tokenA });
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
