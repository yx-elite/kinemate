import type { CheckProblem, CheckResult, CheckStep, Fix } from "@kinemate/schema";
import { findCommand, programVersion } from "../acp/find-program.ts";
import { errorText, passed, problem } from "../problems.ts";
import { type Computer, commonFolders, thisComputer } from "../search.ts";
import { runsOnWords, yourCodexHome } from "./home.ts";
import { planName } from "./plan-usage.ts";
import { readAccount, withCodex } from "./probe.ts";

/** The variable that points Kinemate at a Codex by hand. Tests use it. */
export const CODEX_PATH_VARIABLE = "KINEMATE_CODEX_PATH";

/** Finds your Codex as every program is found (`findCommand`), or null when it isn't installed. */
export function findCodex(computer: Computer = thisComputer()): Promise<string | null> {
  return findCommand("codex", CODEX_PATH_VARIABLE, commonFolders, computer);
}

/** Your Codex and its version, or null. */
export async function codexVersion(computer?: Computer): Promise<{ program: string; version: string } | null> {
  const program = await findCodex(computer);
  return program ? programVersion(program, ["--version"], process.env) : null;
}

export const CODEX_FIXES: { install: Fix; signIn: Fix } = {
  install: { label: "Install Codex", href: "https://developers.openai.com/codex/cli" },
  signIn: { label: "Open a terminal and run", command: "codex login" },
};

const SIGNED_IN_MS = 30_000;
const TEST_QUESTION_MS = 90_000;

/** What signs a run in, in words, such as "Signed in with ChatGPT Plus". */
async function signedInWords(program: string): Promise<{ words: string; email?: string; runsOn?: string } | null> {
  return withCodex(program, yourCodexHome(), SIGNED_IN_MS, async ({ peer, prepared }) => {
    const { account, email, planType } = await readAccount(peer);
    if (account === "signed-out") return null;
    if (prepared.provider) return { words: runsOnWords(prepared.provider), runsOn: runsOnWords(prepared.provider) };
    if (account === "api-key") return { words: "Signed in with an OpenAI API key" };
    if (account === "provider") return { words: "Signed in" };
    return { words: `Signed in with ${planName(planType) ?? "ChatGPT"}`, ...(email && { email }) };
  });
}

/** Codex and how it is signed in, or the first problem. Asks the AI nothing. */
export async function codexReady(step: CheckStep): Promise<{ program: string; version: string; words: string; email?: string; runsOn?: string } | CheckProblem> {
  const found = await codexVersion();
  if (!found) return problem(step, "missing", "Kinemate can't find Codex on this computer.", CODEX_FIXES.install);
  if (step === "installed") return { ...found, words: "" };
  const signed = await signedInWords(found.program).catch((error: unknown) => problem(step, "failed", errorText(error), null));
  if (signed === null) return problem(step, "signed-out", "Codex is installed, but you are not signed in.", CODEX_FIXES.signIn);
  return "ok" in signed ? signed : { ...found, ...signed };
}

/**
 * The ticks of Codex. "Installed" runs `codex --version`. "Signed in" reads the account from a
 * short-lived app server, which asks the AI nothing. "Test question" asks one short question there,
 * with low effort, in a thread Codex doesn't keep.
 */
export async function codexCheck(step: CheckStep): Promise<CheckResult> {
  const ready = await codexReady(step);
  if ("ok" in ready) return ready;
  switch (step) {
    case "installed":
      return passed(step, `Codex ${ready.version}`);
    case "signed-in":
      return passed(step, ready.words);
    case "test-question": {
      const started = performance.now();
      try {
        const { said, failed } = await withCodex(ready.program, yourCodexHome(), TEST_QUESTION_MS, ({ ask }) => ask("Reply with the single word: ready."));
        if (failed?.end === "plan-limit") return problem(step, "usage-limit", `You reached your Codex usage limit. ${failed.message ?? ""}`.trim(), null);
        if (failed) return problem(step, "failed", failed.message ?? "Codex couldn't answer.", null);
        if (!/ready/i.test(said)) return problem(step, "failed", `Codex answered, but not as asked: ${said.trim().slice(0, 200)}`, null);
        return passed(step, `Answered in ${((performance.now() - started) / 1000).toFixed(1)} s`);
      } catch (error) {
        return problem(step, "failed", errorText(error), null);
      }
    }
    default:
      return problem(step, "failed", `Codex has no "${step}" tick.`, null);
  }
}
