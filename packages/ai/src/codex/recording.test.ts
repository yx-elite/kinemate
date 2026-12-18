import { describe, expect, it } from "vitest";
import { codexTranscriptOf } from "./recording.ts";

describe("a Codex transcript", () => {
  it("leaves out the git folder, the email and the plan", () => {
    const frames = [
      { direction: "receive" as const, at: 0, frame: { id: 1, result: { thread: { gitInfo: { branch: "main", originUrl: "git@example.com:someone/repo.git" } } } } },
      { direction: "receive" as const, at: 1, frame: { id: 2, result: { account: { type: "chatgpt", email: "someone@example.com", planType: "pro" } } } },
    ];
    const text = codexTranscriptOf(frames, "/nowhere", { provider: "codex", version: "0.0.0", scenario: "test", note: "" }, "/nowhere/run");
    expect(text).not.toMatch(/example\.com|"pro"|main/);
    expect(text).toContain('"gitInfo":null');
    expect(text).toContain('"email":"<email>"');
  });
});
