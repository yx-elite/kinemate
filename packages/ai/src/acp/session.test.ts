import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { InitializeResponse } from "@agentclientprotocol/sdk/unstable";
import { afterAll, describe, expect, it } from "vitest";
import { RUN_INSTRUCTIONS } from "../run-prompt.ts";
import { ANTIGRAVITY, GEMINI_CLI, OPENCODE } from "./programs.ts";
import { goOnWith, NoInstructions, placeInstructions, sessionMeta } from "./session.ts";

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
