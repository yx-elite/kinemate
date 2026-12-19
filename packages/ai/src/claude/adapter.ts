import { CHECK_STEPS } from "@kinemate/schema";
import type { ClaudeKind } from "./kind.ts";
import type { Adapter } from "../adapter.ts";
import { readApiKey } from "../keychain.ts";
import { CLAUDE_CHECKS } from "./checks.ts";
import { cleanEnvironment, gatewayHost, yourClaudeProvider } from "./environment.ts";
import { findClaudeCode } from "./find-claude-code.ts";
import { listModels } from "./models.ts";
import { readPlan } from "./plan-usage.ts";
import { type ClaudeConnection, claudeCapabilities, forgetClaudeSession, startClaudeRun } from "./run.ts";
import { claudeStatus } from "./status.ts";

/**
 * Your own Claude Code, for one way of running it: with your own sign-in and plan ("claude-code"),
 * or with your Anthropic API key from the keychain ("api-key"). With your sign-in it follows the
 * model service your Claude Code settings choose, such as a gateway (`runsOn`).
 */
export function claudeAdapter(kind: ClaudeKind): Adapter<ClaudeConnection> {
  const capabilities = claudeCapabilities(kind);
  return {
    kind,
    capabilities,
    capabilitiesFor: ({ runsOn }) => claudeCapabilities(kind, runsOn),
    // Both ways keep the same key: with your sign-in, Settings still shows it and can remove it.
    keySecret: "anthropic-api-key",
    checks: CHECK_STEPS[kind],
    check: (step, { apiKey }) => CLAUDE_CHECKS[step]({ mode: kind, apiKey }),
    status: () => claudeStatus(kind),
    async connect() {
      const program = await findClaudeCode();
      if (!program) return { missing: "Kinemate can't find Claude Code on this computer. Install it, then try again." };
      const apiKey = kind === "api-key" ? await readApiKey() : undefined;
      if (kind === "api-key" && !apiKey) return { missing: "No API key is saved. Add yours in Settings." };
      // One reading of your Claude Code settings, for where the run goes and for what the connection says of it.
      const provider = kind === "claude-code" ? yourClaudeProvider() : undefined;
      const runsOn = provider && gatewayHost(cleanEnvironment(kind, undefined, process.env, process.platform, provider));
      return { kind, program, ...(apiKey && { apiKey }), ...(provider && { provider }), ...(runsOn && { runsOn }) };
    },
    listModels: ({ program, apiKey }) => listModels(program, kind, apiKey),
    startRun: startClaudeRun,
    forgetSession: forgetClaudeSession,
    // Only a plan login has a plan: an API key pays as it goes.
    ...(capabilities.planLimit && { readPlan: ({ program }: ClaudeConnection) => readPlan(program) }),
  };
}
