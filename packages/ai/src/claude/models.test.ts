import { describe, expect, it } from "vitest";
import { listModels } from "./models.ts";
import { FAKE_CLAUDE, useFakeClaude } from "./test-helpers.ts";

describe("the model list", () => {
  const fake = useFakeClaude();

  it("is your Claude Code's own menu, by the model each name stands for, with the efforts each takes", async () => {
    const models = await listModels(FAKE_CLAUDE, "claude-code");
    expect(models.map((model) => model.id)).toEqual(["claude-opus-5-5", "claude-fable-5-2", "claude-sonnet-5-5", "claude-haiku-5-5"]);
    expect(models[1]).toEqual({ id: "claude-fable-5-2", name: "Fable 5.2", about: "For your toughest challenges", efforts: ["low", "medium", "high", "xhigh", "max"] });
    expect(models[3].efforts).toEqual(["low", "medium", "high"]);
  });

  it("asks Claude Code nothing, sealed, and leaves no Claude Code running", async () => {
    await listModels(FAKE_CLAUDE, "api-key", "sk-ant-the-saved-key");
    const [start] = await fake.starts();
    expect(start.args).toEqual(expect.arrayContaining(["--tools=", "--setting-sources=", "--strict-mcp-config", "--no-session-persistence"]));
    expect(start.env.ANTHROPIC_API_KEY).toBe("sk-ant-the-saved-key");
    expect(() => process.kill(start.pid, 0)).toThrow();
  });
});
