import { CHECK_STEPS, type CheckProblem, KNOWN_MODELS, type ProviderEntry, ProviderKind } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { describe, expect, it } from "vitest";
import { ENGINES } from "@/lib/agent";
import { detailOf, fixOf, idOf, infoOf, keyProblem, kindOf, modelFor, PROVIDERS, summaryOf } from "./providers";

const failed = (problem: CheckProblem["problem"], message = "Something went wrong."): CheckProblem => ({ step: "signed-in", ok: false, problem, message, fix: { label: "Install Codex", href: "https://example.org/codex" } });
const ready = (extra: object = {}): ProviderEntry => ({ kind: "codex", status: { state: "ready", kind: "codex", version: "0.178.0", ...extra }, takesKey: true, keySaved: false });
const broken = (problem: CheckProblem["problem"]): ProviderEntry => ({ kind: "codex", status: { state: "problem", kind: "codex", check: failed(problem) }, takesKey: true, keySaved: false });

describe("the AIs on the list", () => {
  it("has a row and an engine name for every way to the AI, and a key only goes to a way that has ticks", () => {
    for (const kind of ProviderKind.options) {
      expect(infoOf(kind).id).toBe(idOf(kind));
      expect(ENGINES[kind]).toBeTruthy();
    }
    expect(PROVIDERS.map((info) => info.name)).toEqual(["Claude Code", "Codex", "Antigravity", "Gemini CLI", "OpenCode"]);
    for (const { key } of PROVIDERS) if (key) expect(CHECK_STEPS[key.mode].length).toBe(3);
  });

  it("keeps what stands beside a setting short", () => {
    for (const { note } of PROVIDERS) {
      if (!note) continue;
      const text = "command" in note ? t("provider.notes.services.about", note) : note.text();
      expect(text.split(" ").length).toBeLessThanOrEqual(10);
    }
  });

  it("counts an API key as Claude Code's other way", () => {
    expect(idOf("api-key")).toBe("claude-code");
    expect(kindOf("claude-code", "api-key")).toBe("api-key");
    expect(kindOf("claude-code", "codex")).toBe("claude-code");
    expect(kindOf("codex", "api-key")).toBe("codex");
  });
});

describe("an AI in a few words", () => {
  it("says its version and how it is signed in", () => {
    expect(summaryOf(undefined, false)).toEqual({ dot: null, text: "Checking…" });
    expect(summaryOf(ready(), false)).toEqual({ dot: "ok", text: "0.178.0 · Signed in" });
    expect(summaryOf(ready({ via: "key" }), true)).toEqual({ dot: "ok", text: "0.178.0 · API key" });
    expect(summaryOf(ready({ version: "" }), true).text).toBe("Signed in");
  });

  it("shows a problem in red only on the one you use, and never for one that isn't installed", () => {
    expect(summaryOf(broken("signed-out"), false)).toEqual({ dot: "empty", text: "Not signed in" });
    expect(summaryOf(broken("signed-out"), true)).toEqual({ dot: "bad", text: "Not signed in" });
    expect(summaryOf(broken("missing"), true)).toEqual({ dot: "empty", text: "Not installed" });
    expect(summaryOf(broken("too-old"), false).text).toBe("Needs an update");
    expect(summaryOf(broken("failed"), true)).toEqual({ dot: "bad", text: "Needs attention" });
  });

  it("says where it runs before who is signed in", () => {
    const runsOn = "Runs on llm.example.com (from your Codex settings)";
    expect(detailOf(ready({ runsOn, account: "ana@example.org" }))).toBe(runsOn);
    expect(detailOf(ready({ account: "ana@example.org" }))).toBe("Signed in as ana@example.org.");
    expect(detailOf(ready({ via: "key" }))).toBe("Runs with your API key from the keychain.");
    expect(detailOf(broken("failed"))).toBe("Something went wrong.");
  });

  it("gives a missing program its install command, and any other problem its own fix", () => {
    expect(fixOf(failed("missing"), infoOf("codex"), false)).toEqual({ label: "Open a terminal and run", command: "npm install -g @openai/codex" });
    expect(fixOf(failed("missing"), infoOf("codex"), true)).toEqual({ label: "Open a terminal and run", command: "npm install -g @openai/codex" });
    expect(fixOf(failed("signed-out"), infoOf("codex"), false)).toEqual(failed("signed-out").fix);
  });

  it("gives Antigravity its own installer, as the line for this system", () => {
    expect(fixOf(failed("missing"), infoOf("antigravity"), false)).toMatchObject({ command: "curl -fsSL https://antigravity.google/cli/install.sh | bash" });
    expect(fixOf(failed("missing"), infoOf("antigravity"), true)).toMatchObject({ command: 'powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://antigravity.google/cli/install.ps1 | iex"' });
  });
});

describe("a typed key", () => {
  it("is caught when it can't be its maker's, and passes when nothing is known about its start", () => {
    expect(keyProblem("not-a-key", infoOf("api-key").key!)).toBe("This isn't an Anthropic API key. It starts with sk-ant-.");
    expect(keyProblem("  sk-ant-api03-x ", infoOf("api-key").key!)).toBeUndefined();
    expect(keyProblem("anything", infoOf("codex").key!)).toBeUndefined();
  });
});

describe("the model of a run", () => {
  const offered = [{ id: "gpt-6.2-sol", name: "GPT-6.2 Sol", about: "", efforts: [] }];

  it("is the one you picked for this AI", () => {
    expect(modelFor("gpt-6.1-terra", offered, "codex")).toBe("gpt-6.1-terra");
  });

  it("is Kinemate's usual one on Claude, and the first the AI offers elsewhere", () => {
    expect(modelFor(undefined, KNOWN_MODELS, "claude-code")).toBe("claude-opus-5-5");
    expect(modelFor(undefined, offered, "codex")).toBe("gpt-6.2-sol");
  });

  it("is never Claude's on another AI that can't list its models: none, so it uses its own default", () => {
    expect(modelFor(undefined, [], "codex")).toBeUndefined();
    expect(modelFor(undefined, [], "gemini-cli")).toBeUndefined();
    expect(modelFor(undefined, [], "claude-code")).toBe("claude-opus-5-5");
    expect(modelFor(undefined, [], "api-key")).toBe("claude-opus-5-5");
  });
});
