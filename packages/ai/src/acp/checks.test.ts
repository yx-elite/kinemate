import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NewSessionResponse } from "@agentclientprotocol/sdk/unstable";
import { afterAll, describe, expect, it } from "vitest";
import { writeFakeProgram } from "../testing/index.ts";
import { acpModels, modelsOf, tooOld } from "./checks.ts";
import { GEMINI_CLI, OPENCODE } from "./programs.ts";
import { configOption } from "./session.ts";
import { programOf } from "./test-helpers.ts";

const folders: string[] = [];
afterAll(() => Promise.all(folders.map((folder) => rm(folder, { recursive: true, force: true }))));

describe("the models an ACP program offers", () => {
  it("keeps OpenCode's, whose ids name the service first", async () => {
    const folder = await mkdtemp(path.join(os.tmpdir(), "km-acp-models-"));
    folders.push(folder);
    const model = { id: "model", name: "Model", category: "model", type: "select", currentValue: "opencode/big-pickle", options: [{ value: "opencode/beam-free", name: "Beam Free" }, { value: "opencode/big-pickle", name: "Big Pickle" }] };
    const effort = { id: "effort", name: "Effort", category: "thought_level", type: "select", currentValue: "default", options: [{ value: "default", name: "Default" }, { value: "low", name: "Low" }, { value: "high", name: "High" }] };
    const lines = [
      { type: "transcript", provider: "opencode", protocol: "acp", version: "0.0.0", scenario: "models", note: "Made by hand for a test." },
      { type: "send", label: "initialize", frame: { jsonrpc: "2.0", id: 0, method: "initialize", params: "<any>" } },
      { type: "receive", label: "initialize result", frame: { jsonrpc: "2.0", id: 0, result: { protocolVersion: 1, agentCapabilities: { loadSession: true } } } },
      { type: "send", label: "session/new", frame: { jsonrpc: "2.0", id: 1, method: "session/new", params: "<any>" } },
      { type: "receive", label: "session/new result", frame: { jsonrpc: "2.0", id: 1, result: { sessionId: "ses_1", configOptions: [model, effort] } } },
    ];
    const transcript = path.join(folder, "models.ndjson");
    await writeFile(transcript, lines.map((line) => JSON.stringify(line)).join("\n"));
    const fake = await writeFakeProgram(folder, "opencode", [{ transcript }]);
    const models = await acpModels(OPENCODE, programOf(fake));
    expect(models).toEqual([
      { id: "opencode/beam-free", name: "Beam Free", about: "", efforts: ["low", "high"] },
      { id: "opencode/big-pickle", name: "Big Pickle", about: "", efforts: ["low", "high"] },
    ]);
    expect(await fake.mismatch()).toBeNull();
  });

  it("holds the model of a provider of your own in OpenCode, as a real OpenCode offered it under Kinemate's settings", async () => {
    const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "test", "acp", "contract", "opencode-1.19.6-one-turn.ndjson");
    const made = (await readFile(file, "utf8"))
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { label?: string; frame?: { result?: NewSessionResponse } })
      .find((entry) => entry.label === "session/new result");
    const session = made?.frame?.result;
    expect(configOption(session?.configOptions, "model")?.currentValue).toBe("stand-in/model");
    expect(modelsOf(session?.configOptions)).toContainEqual(expect.objectContaining({ id: "stand-in/model" }));
  });
});

describe("an old version", () => {
  it("is refused below the version its lockdown was proven on", () => {
    expect(tooOld(OPENCODE, "1.0.0")).toBe("Update OpenCode to version 1.19.6 or newer. This one is 1.0.0.");
    expect(tooOld(GEMINI_CLI, "0.68.0")).toContain("0.74.1");
    expect(tooOld(OPENCODE, "1.19.6")).toBeUndefined();
    expect(tooOld(OPENCODE, "2.0.0")).toBeUndefined();
  });
});
