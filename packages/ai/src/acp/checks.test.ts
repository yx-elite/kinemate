import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { writeFakeProgram } from "../testing/index.ts";
import { acpModels } from "./checks.ts";
import { OPENCODE } from "./programs.ts";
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
});
