import type { CheckProblem, CheckResult, CheckStep } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { findCommand, programVersion } from "../acp/find-program.ts";
import { noteKeyThatWorked, typedOrSaved } from "../key-check.ts";
import { answeredWords } from "../prices.ts";
import { errorText, installFix, passed, problem, runFix } from "../problems.ts";
import { type Computer, commonFolders, thisComputer } from "../search.ts";
import { CODEX, runsOnWords, yourCodexHome } from "./home.ts";
import { planName } from "./plan-usage.ts";
import { type CodexWay, readAccount, withCodex } from "./probe.ts";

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

/** Not there, and signed out: what is wrong, and the one thing to do. */
const missing = (step: CheckStep) => problem(step, "missing", t("ai.problems.missing", { program: CODEX }), installFix(CODEX, "https://developers.openai.com/codex/cli"));
const signedOut = (step: CheckStep) => problem(step, "signed-out", t("ai.problems.signedOut", { program: CODEX }), runFix(CODEX_LOGIN));

/** What signs you in to Codex, in a terminal. */
export const CODEX_LOGIN = "codex login";

const SIGNED_IN_MS = 30_000;
const TEST_QUESTION_MS = 90_000;

/** The keychain entry of your OpenAI API key for Codex. */
export const CODEX_KEY = "codex-api-key";

/** Where a check's Codex gets its sign-in: your Codex folder, and the key typed on the screen or saved, when there is one. */
export async function codexWay(typed?: string): Promise<CodexWay> {
  const apiKey = await typedOrSaved(CODEX_KEY, typed);
  return { yourHome: yourCodexHome(), ...(apiKey && { apiKey }) };
}

/** What signs a run in, in words, such as "Signed in with ChatGPT Plus". */
async function signedInWords(program: string, way: CodexWay): Promise<{ words: string; email?: string; runsOn?: string } | null> {
  // With your key Codex runs on OpenAI through a provider of Kinemate's own, which needs no sign-in.
  if (way.apiKey) return { words: t("ai.passed.withYourServiceKey", { service: "OpenAI" }) };
  return withCodex(program, way, SIGNED_IN_MS, async ({ peer, prepared }) => {
    const { account, email, planType } = await readAccount(peer);
    if (account === "signed-out") return null;
    if (prepared.provider) return { words: runsOnWords(prepared.provider), runsOn: runsOnWords(prepared.provider) };
    if (account === "api-key") return { words: t("ai.passed.signedInWithKey", { service: "OpenAI" }) };
    if (account === "provider") return { words: t("ai.passed.signedIn") };
    return { words: t("ai.passed.signedInWith", { plan: planName(planType) ?? "ChatGPT" }), ...(email && { email }) };
  });
}

/** Codex and how it is signed in, or the first problem. Asks the AI nothing. */
export async function codexReady(step: CheckStep, way?: CodexWay): Promise<{ program: string; version: string; words: string; email?: string; runsOn?: string } | CheckProblem> {
  const found = await codexVersion();
  if (!found) return missing(step);
  if (step === "installed") return { ...found, words: "" };
  const signed = await signedInWords(found.program, way ?? (await codexWay())).catch((error: unknown) => problem(step, "failed", errorText(error), null));
  if (signed === null) return signedOut(step);
  return "ok" in signed ? signed : { ...found, ...signed };
}

/**
 * The ticks of Codex. "Installed" runs `codex --version`. "Signed in" reads the account from a
 * short-lived app server, which asks the AI nothing. "Test question" asks one short question there,
 * with low effort, in a thread Codex doesn't keep. `typed` is an OpenAI API key typed on the screen:
 * both ticks then use it instead of the saved one. The tick never saves it: the screen does, once it
 * answered (`saveKeyThatWorked`).
 */
export async function codexCheck(step: CheckStep, typed?: string): Promise<CheckResult> {
  const way = await codexWay(typed);
  const ready = await codexReady(step, way);
  if ("ok" in ready) return ready;
  switch (step) {
    case "installed":
      return passed(step, `${CODEX} ${ready.version}`);
    case "signed-in":
      return passed(step, ready.words);
    case "test-question":
      return noteKeyThatWorked(CODEX_KEY, typed, await testQuestion(ready.program, way));
    default:
      return problem(step, "failed", t("ai.problems.noCheck", { program: CODEX, check: step }), null);
  }
}

async function testQuestion(program: string, way: CodexWay): Promise<CheckResult> {
  const step = "test-question";
  const started = performance.now();
  try {
    const { said, failed, model, tokens } = await withCodex(program, way, TEST_QUESTION_MS, ({ ask }) => ask("Reply with the single word: ready."));
    if (failed?.end === "plan-limit") return problem(step, "usage-limit", `${t("ai.problems.usageLimit", { program: CODEX })} ${failed.message ?? ""}`.trim(), null);
    if (failed && way.apiKey && /\b401\b|incorrect api key|invalid api key/i.test(failed.message ?? "")) return problem(step, "key-rejected", t("ai.problems.keyNotValid", { service: "OpenAI" }), null);
    if (failed) return problem(step, "failed", failed.message ?? t("ai.problems.noAnswer", { program: CODEX }), null);
    if (!/ready/i.test(said)) return problem(step, "failed", t("ai.problems.notAsAsked", { program: CODEX, words: said.trim().slice(0, 200) }), null);
    // Codex says no price: the cost is Kinemate's estimate from the tokens, as in a run.
    return passed(step, answeredWords((performance.now() - started) / 1000, tokens && { model, tokens }));
  } catch (error) {
    return problem(step, "failed", errorText(error), null);
  }
}
