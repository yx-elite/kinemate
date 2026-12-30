import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { parse } from "smol-toml";
import { describe, expect, it, vi } from "vitest";
import { scratchFolder } from "../testing/scratch.ts";
import { KEY_VARIABLE, keepRefreshedSignIn, ownProvider, prepareHome, readYourChoice, SEALED, yourCodexHome } from "./home.ts";
import { codexCapabilities, codexEnvironment } from "./run.ts";

// Holds the next hand-over of a sign-in just before it swaps yours, while a test says so.
const swap = vi.hoisted(() => ({ held: undefined as Promise<void> | undefined }));
vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof import("node:fs/promises")>();
  const rename: typeof real.rename = async (...args) => {
    const { held } = swap;
    swap.held = undefined;
    await held;
    return real.rename(...args);
  };
  return { ...real, rename };
});

/** Your Codex folder with `files` in it, and an empty folder for the run's own. */
async function folders(files: Record<string, string>) {
  const root = await scratchFolder();
  const yours = path.join(root, "yours");
  await mkdir(yours, { recursive: true });
  for (const [name, text] of Object.entries(files)) await writeFile(path.join(yours, name), text);
  return { yours, home: path.join(root, "chat", "codex-home") };
}

/** Your settings with a provider a switcher tool set, and much the run must not take. */
const SWITCHED = `
model_provider = "relay"
model = "gpt-6.2-sol"
model_reasoning_effort = "high"
approval_policy = "never"
sandbox_mode = "danger-full-access"

[model_providers.relay]
name = "My relay"
base_url = "https://api.relay.example/v1"
env_key = "RELAY_API_KEY"
wire_api = "responses"

[model_providers.other]
base_url = "https://other.example/v1"

[mcp_servers.files]
command = "npx"
args = ["files-server"]

[features]
shell_tool = true
`;

describe("a run's own Codex folder", () => {
  it("takes from yours only the provider you chose, its model and its table, then seals the rest", async () => {
    const { yours, home } = await folders({ "config.toml": SWITCHED, "auth.json": '{"OPENAI_API_KEY":null}', "AGENTS.md": "Your own rules", "hooks.json": "{}" });
    const prepared = await prepareHome(yours, home);
    expect(prepared.provider).toEqual({ id: "relay", host: "api.relay.example" });
    const config = parse(await readFile(path.join(home, "config.toml"), "utf8"));
    expect(config).toEqual({
      model_provider: "relay",
      model: "gpt-6.2-sol",
      ...SEALED,
      model_providers: { relay: { name: "My relay", base_url: "https://api.relay.example/v1", env_key: "RELAY_API_KEY", wire_api: "responses" } },
    });
    expect(await readFile(path.join(home, "auth.json"), "utf8")).toBe('{"OPENAI_API_KEY":null}');
    // Nothing else of yours comes along.
    await expect(readFile(path.join(home, "AGENTS.md"))).rejects.toThrow();
    await expect(readFile(path.join(home, "hooks.json"))).rejects.toThrow();
  });

  it("runs on OpenAI with your ChatGPT sign-in when you chose nothing else", async () => {
    const { yours, home } = await folders({ "auth.json": '{"tokens":{}}' });
    const prepared = await prepareHome(yours, home);
    expect(prepared.provider).toBeUndefined();
    expect(prepared.signIn).toBe('{"tokens":{}}');
    expect(parse(await readFile(path.join(home, "config.toml"), "utf8"))).toEqual(SEALED);
    expect(ownProvider({ provider: "openai", model: "gpt-6.3-astra" })).toBeUndefined();
  });

  it("reads settings it can't parse as none, and names a provider without an address by its own name", async () => {
    const { yours } = await folders({ "config.toml": "model_provider = " });
    expect(await readYourChoice(yours)).toEqual({});
    expect(ownProvider({ provider: "ollama" })).toEqual({ id: "ollama", host: "ollama" });
  });

  it("gives a sign-in Codex renewed back to your folder, unless you changed yours meanwhile", async () => {
    const { yours, home } = await folders({ "auth.json": "old" });
    const prepared = await prepareHome(yours, home);
    await writeFile(path.join(home, "auth.json"), "renewed");
    await keepRefreshedSignIn(yours, prepared);
    expect(await readFile(path.join(yours, "auth.json"), "utf8")).toBe("renewed");

    const again = await prepareHome(yours, home);
    await writeFile(path.join(home, "auth.json"), "renewed twice");
    await writeFile(path.join(yours, "auth.json"), "you signed in again");
    await keepRefreshedSignIn(yours, again);
    expect(await readFile(path.join(yours, "auth.json"), "utf8")).toBe("you signed in again");
    expect(await readdir(yours)).toEqual(["auth.json"]);
  });

  it("starts a second run on the sign-in the first one renewed, and takes a later one of the first back too", async () => {
    const { yours, home } = await folders({ "auth.json": "old" });
    const first = await prepareHome(yours, home);
    await writeFile(path.join(home, "auth.json"), "renewed");
    const other = path.join(yours, "..", "other-chat", "codex-home");
    const second = await prepareHome(yours, other);
    expect([second.signIn, await readFile(path.join(other, "auth.json"), "utf8"), await readFile(path.join(yours, "auth.json"), "utf8")]).toEqual(["renewed", "renewed", "renewed"]);
    await keepRefreshedSignIn(yours, second);
    await writeFile(path.join(home, "auth.json"), "renewed twice");
    await keepRefreshedSignIn(yours, first);
    expect(await readFile(path.join(yours, "auth.json"), "utf8")).toBe("renewed twice");
  });

  it("hands sign-ins over one at a time, so no older one comes back and no run starts on one", async () => {
    const { yours, home } = await folders({ "auth.json": "old" });
    const chat = (name: string) => path.join(yours, "..", name, "codex-home");
    const first = await prepareHome(yours, home);
    await writeFile(path.join(home, "auth.json"), "renewed");
    swap.held = new Promise((resolve) => setTimeout(resolve, 200));
    const second = prepareHome(yours, chat("second"));
    // The hand-over for the second run waits at its swap now. The first run's Codex renews again, and that run ends.
    await vi.waitFor(() => expect(swap.held).toBeUndefined(), { interval: 5 });
    await writeFile(path.join(home, "auth.json"), "renewed twice");
    const over = keepRefreshedSignIn(yours, first);
    const third = await prepareHome(yours, chat("third"));
    await Promise.all([second, over]);
    expect([third.signIn, await readFile(path.join(yours, "auth.json"), "utf8")]).toEqual(["renewed twice", "renewed twice"]);
  });

  it("takes the chat's copy of your sign-in away once you signed out", async () => {
    const { yours, home } = await folders({ "auth.json": "signed in" });
    await prepareHome(yours, home);
    expect(await readFile(path.join(home, "auth.json"), "utf8")).toBe("signed in");
    await rm(path.join(yours, "auth.json"));
    const prepared = await prepareHome(yours, home);
    expect(prepared.signIn).toBeUndefined();
    await expect(readFile(path.join(home, "auth.json"))).rejects.toThrow();
  });

  it("runs on OpenAI with your saved key from the environment, never your sign-in, and never writes the key", async () => {
    const { yours, home } = await folders({ "config.toml": 'model = "gpt-6.2-sol"\n', "auth.json": '{"tokens":"yours"}' });
    // An earlier run's copy of your sign-in goes too.
    await mkdir(home, { recursive: true });
    await writeFile(path.join(home, "auth.json"), '{"tokens":"yours"}');
    const prepared = await prepareHome(yours, home, "sk-saved-key");
    expect(prepared).toEqual({ home, apiKey: "sk-saved-key" });
    const config = parse(await readFile(path.join(home, "config.toml"), "utf8"));
    expect(config).toMatchObject({ model_provider: "kinemate-openai-key", model: "gpt-6.2-sol", model_providers: { "kinemate-openai-key": { base_url: "https://api.openai.com/v1", env_key: KEY_VARIABLE, wire_api: "responses" } } });
    await expect(readFile(path.join(home, "auth.json"))).rejects.toThrow();
    for (const file of await readdir(home)) expect(await readFile(path.join(home, file), "utf8")).not.toContain("sk-saved-key");
    expect(codexEnvironment(prepared)).toMatchObject({ CODEX_HOME: home, [KEY_VARIABLE]: "sk-saved-key" });
    expect(codexCapabilities("api-key")).toMatchObject({ paysPerRun: true, planLimit: false, exactCost: false });
  });

  it("takes your model with the key only when you chose it for OpenAI", async () => {
    const { yours, home } = await folders({ "config.toml": SWITCHED });
    await prepareHome(yours, home, "sk-saved-key");
    const config = parse(await readFile(path.join(home, "config.toml"), "utf8"));
    expect(config.model).toBeUndefined();
    expect(Object.keys(config.model_providers as object)).toEqual(["kinemate-openai-key"]);
  });

  it("finds your Codex folder where CODEX_HOME says, with ~ as your home", () => {
    expect(yourCodexHome({}, "/home/you")).toBe(path.join("/home/you", ".codex"));
    expect(yourCodexHome({ CODEX_HOME: "~/codex-work" }, "/home/you")).toBe(path.join("/home/you", "codex-work"));
    expect(yourCodexHome({ CODEX_HOME: "/elsewhere" }, "/home/you")).toBe("/elsewhere");
  });
});
