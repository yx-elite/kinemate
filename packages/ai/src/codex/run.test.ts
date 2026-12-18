import { describe, expect, it, vi } from "vitest";
import { TOOLBOX, TOOLBOX_TOOLS } from "../tools.ts";
import { CodexError } from "./connection.ts";
import { type Approver, answerCodex } from "./run.ts";

const approver = (allow: boolean, aborted = false) => ({ aborted: () => aborted, permit: vi.fn<Approver["permit"]>(async () => allow) });
/** An MCP tool approval, as Codex asks it. */
const toolApproval = (serverName: string, tool: string) => ({
  serverName,
  mode: "form",
  message: `Allow the ${serverName} MCP server to run tool "${tool}"?`,
  _meta: { codex_approval_kind: "mcp_tool_call", tool_name: tool, tool_params: { part: "p1" } },
});

describe("Codex's requests", () => {
  it("refuses the shell, file changes and wider rights without asking", async () => {
    const asked = approver(true);
    expect(await answerCodex("item/commandExecution/requestApproval", { command: "ls" }, asked)).toEqual({ decision: "decline" });
    expect(await answerCodex("item/fileChange/requestApproval", {}, asked)).toEqual({ decision: "decline" });
    expect(await answerCodex("execCommandApproval", {}, asked)).toMatchObject({ decision: { denied: {} } });
    expect(await answerCodex("item/permissions/requestApproval", {}, asked)).toEqual({ permissions: {}, scope: "turn" });
    expect(asked.permit).not.toHaveBeenCalled();
  });

  it("asks the engineer about a tool box tool, only for this once", async () => {
    const tool = TOOLBOX_TOOLS[0];
    const yes = approver(true);
    expect(await answerCodex("mcpServer/elicitation/request", toolApproval(TOOLBOX, tool), yes)).toEqual({ action: "accept", content: null, _meta: null });
    expect(yes.permit).toHaveBeenCalledWith({ name: tool, kind: "toolbox" }, { part: "p1" });
    expect(await answerCodex("mcpServer/elicitation/request", toolApproval(TOOLBOX, tool), approver(false))).toMatchObject({ action: "decline" });
  });

  it("refuses another server's tool and any other question, and cancels once stopped", async () => {
    const asked = approver(true);
    expect(await answerCodex("mcpServer/elicitation/request", toolApproval("files", "write"), asked)).toMatchObject({ action: "decline" });
    expect(await answerCodex("mcpServer/elicitation/request", { serverName: TOOLBOX, mode: "form", _meta: null }, asked)).toMatchObject({ action: "decline" });
    expect(asked.permit).not.toHaveBeenCalled();
    expect(await answerCodex("mcpServer/elicitation/request", toolApproval(TOOLBOX, TOOLBOX_TOOLS[0]), approver(true, true))).toMatchObject({ action: "cancel" });
  });

  it("answers Codex's own question with nothing, as Kinora asks through the tool box", async () => {
    expect(await answerCodex("item/tool/requestUserInput", { questions: [{ id: "q" }] }, approver(true))).toEqual({ answers: {} });
  });

  it("says it doesn't know a request it has never seen", async () => {
    await expect(answerCodex("item/new/request", {}, approver(true))).rejects.toBeInstanceOf(CodexError);
  });
});
