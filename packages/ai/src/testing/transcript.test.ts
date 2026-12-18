import { describe, expect, it } from "vitest";
import { matchFrame, readTranscript, Replayer, TranscriptMismatch } from "./transcript.ts";

const HEADER = { type: "transcript", provider: "example", protocol: "json-rpc", version: "1.0.0", scenario: "one turn", note: "Written by hand." };
const lines = (...entries: object[]) => [HEADER, ...entries].map((entry) => JSON.stringify(entry)).join("\n");

describe("a frame fits a transcript's frame", () => {
  it("when every key and value is the same", () => {
    expect(matchFrame({ id: 1, method: "start", params: { a: [1, 2] } }, { id: 1, method: "start", params: { a: [1, 2] } })).toBe(true);
    expect(matchFrame({ id: 1 }, { id: 1, extra: true })).toBe(false);
    expect(matchFrame({ id: 1, gone: 2 }, { id: 1 })).toBe(false);
    expect(matchFrame([1, 2], [1, 2, 3])).toBe(false);
  });

  it('with "<any>" as a whole value, or as a gap inside a string', () => {
    expect(matchFrame({ id: "<any>" }, { id: 42 })).toBe(true);
    expect(matchFrame({ id: "<any>" }, {})).toBe(false);
    expect(matchFrame("Bearer <any>", "Bearer abc")).toBe(true);
    expect(matchFrame("Bearer <any>", "Basic abc")).toBe(false);
  });

  it('with "<workspace>" as the folder the test works in', () => {
    expect(matchFrame({ cwd: "<workspace>" }, { cwd: "/tmp/x" }, "/tmp/x")).toBe(true);
    expect(matchFrame("<workspace>/run (1)/a.json", "/tmp/x/run (1)/a.json", "/tmp/x")).toBe(true);
    expect(matchFrame("<workspace>/a.json", "/tmp/y/a.json", "/tmp/x")).toBe(false);
  });
});

describe("a transcript", () => {
  it("needs its header, and a known type on every line", () => {
    expect(() => readTranscript(JSON.stringify({ type: "send", label: "x", frame: {} }))).toThrow(/header/);
    expect(() => readTranscript(lines({ type: "shout" }))).toThrow(/Line 2/);
    expect(readTranscript(`${lines({ type: "exit", status: 0 })}\n\n`).entries).toEqual([{ type: "exit", status: 0 }]);
  });

  it("plays the program's side, fills in the folder, and says when it was used to the end", () => {
    const transcript = readTranscript(
      lines(
        { type: "receive", label: "ready", frame: { ready: true } },
        { type: "send", label: "start", frame: { method: "start", cwd: "<workspace>" } },
        { type: "receive", label: "started", frame: { cwd: "<workspace>" }, afterMs: 5 },
        { type: "exit", status: 0 },
      ),
    );
    const replayer = new Replayer(transcript, "/tmp/x");
    expect(replayer.next()).toEqual({ receive: [{ frame: { ready: true }, afterMs: 0 }], then: "send" });
    expect(() => replayer.finish()).toThrow(/line 3 \("start"\)/);
    replayer.send({ method: "start", cwd: "/tmp/x" });
    expect(replayer.next()).toEqual({ receive: [{ frame: { cwd: "/tmp/x" }, afterMs: 5 }], then: "exit", status: 0 });
    expect(replayer.used()).toEqual({ used: 4, total: 4 });
    expect(() => replayer.finish()).not.toThrow();
  });

  it("fails with where it was, its label, and the frame it expected and got", () => {
    const replayer = new Replayer(readTranscript(lines({ type: "send", label: "start", frame: { method: "start" } })));
    let thrown: unknown;
    try {
      replayer.send({ method: "stop" });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(TranscriptMismatch);
    expect(thrown).toMatchObject({ cursor: 0, label: "start", expected: { method: "start" }, actual: { method: "stop" } });
    expect((thrown as Error).message).toContain('line 2 ("start")');
    // Nothing more is expected once the transcript is done.
    replayer.send({ method: "start" });
    expect(() => replayer.send({ method: "again" })).toThrow(TranscriptMismatch);
  });
});
