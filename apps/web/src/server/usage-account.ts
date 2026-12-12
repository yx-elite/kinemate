import { readPlan } from "@kinemate/ai";
import type { PlanUsage, UsageAccount } from "@kinemate/schema";
import { loadSettings } from "@kinemate/workspace";
import { yourClaudeCode } from "./ai-runs";

/** How long a read of the plan is kept. The side panel asks once a minute, and when the window comes back. */
const KEEP_MS = 60_000;

const kept: { program?: string; at: number; plan?: Promise<PlanUsage | null> } = { at: 0 };

/**
 * Your Claude plan, its limits and the account it belongs to, read from your Claude Code at most
 * once a minute. Null with an API key, before the AI is set up, or when Claude Code can't answer:
 * the screens then show the limits the newest run saw.
 */
export async function usageAccount(): Promise<UsageAccount> {
  const { provider } = await loadSettings();
  return { provider: provider?.kind ?? null, plan: provider?.kind === "claude-code" ? await planUsage() : null };
}

async function planUsage(): Promise<PlanUsage | null> {
  const setup = await yourClaudeCode().catch(() => undefined);
  if (setup?.mode !== "claude-code") return null;
  let plan = kept.plan;
  if (!plan || kept.program !== setup.program || Date.now() - kept.at > KEEP_MS) {
    plan = readPlan(setup.program).catch((error: unknown) => {
      console.error("Kinemate couldn't read your Claude plan:", error);
      // Asked again next time: Claude Code may only have been busy updating.
      kept.at = 0;
      return null;
    });
    Object.assign(kept, { program: setup.program, at: Date.now(), plan });
  }
  return plan;
}
