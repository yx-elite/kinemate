import { describe, expect, it } from "vitest";
import { cleanEnvironment } from "./environment.ts";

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
    expect(cleanEnvironment("claude-code", undefined, { claudecode: "1" }, "darwin")).toEqual({ claudecode: "1" });
  });

  it("refuses API key mode without a key", () => {
    expect(() => cleanEnvironment("api-key", undefined, yours, "darwin")).toThrow();
  });
});
