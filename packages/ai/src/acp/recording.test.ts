import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { readTranscript } from "../testing/transcript.ts";
import { type RecordedFrame, transcriptOf } from "./recording.ts";

describe("a recording, as a transcript", () => {
  const root = path.join(os.tmpdir(), "rec-root");
  const session = "74426535-e1bb-4003-a1ab-ab66ad152cfd";
  const frames: RecordedFrame[] = [
    { direction: "send", at: 0, frame: { jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: 1, clientInfo: { name: "kinemate", title: "Kinemate", version: "0.1.0" } } } },
    {
      direction: "send",
      at: 1,
      frame: {
        jsonrpc: "2.0",
        id: 1,
        method: "session/new",
        params: { cwd: path.join(root, "chat"), mcpServers: [{ name: "kinemate", command: "/Users/me/.venv/bin/python", args: ["-m", "kinemate_toolbox", path.join(root, "run")], env: [] }], _meta: { antigravity: { systemPrompt: { append: "Kinora's instructions" } } } },
      },
    },
    { direction: "receive", at: 5000, frame: { jsonrpc: "2.0", id: 1, result: { sessionId: session } } },
    { direction: "receive", at: 5001, frame: { jsonrpc: "2.0", method: "session/update", params: { sessionId: session, update: { sessionUpdate: "available_commands_update", availableCommands: [{ name: "my-own-skill" }] } } } },
    {
      direction: "receive",
      at: 5002,
      frame: { jsonrpc: "2.0", method: "session/update", params: { sessionId: session, update: { sessionUpdate: "tool_call", toolCallId: "call_99", rawInput: { parts: ["a", "b", "c", "d", "e"], file: path.join(os.homedir(), "notes.txt") }, rawOutput: "x".repeat(1000) } } },
    },
  ];
  const { header, entries } = readTranscript(transcriptOf(frames, root, { provider: "antigravity", version: "1.5.25", scenario: "find", note: "Test." }));
  const text = JSON.stringify(entries);

  it("labels each frame, and leaves out the program's list of commands and skills", () => {
    expect(header).toMatchObject({ protocol: "acp", provider: "antigravity" });
    expect(entries.map((entry) => ("label" in entry ? entry.label : entry.type))).toEqual(["initialize", "session/new", "session/new result", "session/update tool_call"]);
    expect(text).not.toContain("my-own-skill");
  });

  it("hides this computer: its folders, ids, Python and Kinora's words", () => {
    expect(text).not.toContain(root);
    expect(text).not.toContain(os.homedir());
    expect(text).not.toContain(session);
    expect(text).not.toContain("call_99");
    expect(text).not.toContain("/Users/me");
    expect(text).not.toContain("Kinora's instructions");
    expect(text).toContain("<workspace><any>chat");
    expect(text).toContain('"sessionId":"session-1"');
  });

  it("cuts long texts and lists inside a tool's input, and long waits", () => {
    // The wait counts from the last frame kept.
    expect(entries[3]).toMatchObject({ type: "receive", afterMs: 2 });
    expect(text).toContain('"parts":["a","b","c"]');
    expect(text).toContain(`${"x".repeat(400)}…`);
    expect(entries[2]).toMatchObject({ afterMs: 20 });
  });
});

describe("a resumed turn's recording", () => {
  it("hides its run folder, which the tests name their own way", () => {
    const root = path.join(os.tmpdir(), "rec-root");
    const frames: RecordedFrame[] = [
      { direction: "send", at: 0, frame: { jsonrpc: "2.0", id: 1, method: "session/resume", params: { sessionId: "s", cwd: path.join(root, "chat"), mcpServers: [{ name: "kinemate", command: "python", args: ["-m", "kinemate_toolbox", path.join(root, "resume")], env: [] }] } } },
    ];
    const text = transcriptOf(frames, root, { provider: "antigravity", version: "1.5.25", scenario: "resume", note: "Test." }, path.join(root, "resume"));
    expect(text).toContain('"<workspace><any>"]');
    expect(text).not.toContain("resume\"]");
  });
});

describe("a recording on a computer named like Kinemate", () => {
  it("hides the name in what the program says, and keeps Kinemate's own name in what it sends", () => {
    const spy = vi.spyOn(os, "hostname").mockReturnValue("kinemate");
    try {
      const frames: RecordedFrame[] = [
        { direction: "send", at: 0, frame: { jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: 1, clientInfo: { name: "kinemate", title: "Kinemate", version: "0.1.0" } } } },
        { direction: "receive", at: 1, frame: { jsonrpc: "2.0", id: 0, result: { machine: "kinemate.local" } } },
      ];
      const { entries } = readTranscript(transcriptOf(frames, path.join(os.tmpdir(), "rec-root"), { provider: "antigravity", version: "1.5.25", scenario: "host", note: "Test." }));
      expect(entries[0]).toMatchObject({ frame: { params: { clientInfo: { name: "kinemate" } } } });
      expect(entries[1]).toMatchObject({ frame: { result: { machine: "<host>.local" } } });
    } finally {
      spy.mockRestore();
    }
  });
});
