import type { NewSessionResponse } from "@agentclientprotocol/sdk/unstable";
import { type AiModel, AiModels, type CheckProblem, type CheckResult, type CheckStep, RunEffort, RunModel } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { noteKeyThatWorked, typedOrSaved } from "../key-check.ts";
import { answeredWords } from "../prices.ts";
import { errorText, installFix, passed, problem, runFix } from "../problems.ts";
import { acpProgramVersion, olderThan } from "./find-program.ts";
import { ProbeSignedOut, ProbeTimeout, withProbe } from "./probe.ts";
import { answeredBy, tokensOf } from "./reader.ts";
import type { AcpProgram } from "./programs.ts";
import { errorWords, quotaError, signedOutError } from "./run.ts";
import { choices, configOption } from "./session.ts";

const SIGNED_IN_MS = 30_000;
const TEST_QUESTION_MS = 60_000;

/** Words of Google's and OpenAI's services that say an API key was refused. */
const KEY_REFUSED = /api key not valid|invalid api key|incorrect api key|api_key_invalid/i;

/** Words that say the program is older than Kinemate works with, or undefined. A run doesn't start on it either. */
export function tooOld(spec: AcpProgram, version: string): string | undefined {
  if (spec.minimumVersion && olderThan(version, spec.minimumVersion)) return t("ai.problems.updateFrom", { program: spec.name, version: spec.minimumVersion, found: version });
}

/** The program, or the problem that stops every tick after "installed". */
async function installed(spec: AcpProgram, step: CheckStep): Promise<{ program: string; version: string } | CheckProblem> {
  const found = await acpProgramVersion(spec);
  if (!found) return problem(step, "missing", t("ai.problems.missing", { program: spec.name }), installFix(spec.name, spec.fixes.install));
  const old = tooOld(spec, found.version);
  return old ? problem(step, "too-old", old, runFix(spec.fixes.update)) : found;
}

/** A failed probe as a tick: signed out, a key refused, out of quota, or the program's own words. */
function probeProblem(spec: AcpProgram, step: CheckStep, error: unknown): CheckProblem {
  if (error instanceof ProbeSignedOut || signedOutError(error)) return problem(step, "signed-out", t("ai.problems.signedOut", { program: spec.name }), runFix(spec.fixes.signIn.command, spec.fixes.signIn.inside));
  if (quotaError(spec, error)) return problem(step, "usage-limit", `${t("ai.problems.usageLimit", { program: spec.name })} ${errorWords(error)}`, null);
  if (error instanceof ProbeTimeout) return problem(step, "failed", error.message, null);
  const words = errorWords(error) || errorText(error);
  if (KEY_REFUSED.test(words)) return problem(step, "key-rejected", t("ai.problems.keyNotValid", { service: spec.name }), null);
  return problem(step, "failed", words, null);
}

/**
 * The ticks of an ACP program. "Installed" runs its version command. "Signed in" opens a session
 * with no tools in an empty folder, which asks the AI nothing: a program that needs a sign-in
 * refuses it. "Test question" asks one short question there, with the least effort it offers.
 * `typed` is an API key typed on the screen, for a program that takes one: both ticks then use it
 * instead of the saved one. The tick never saves it: the screen does, once it answered
 * (`saveKeyThatWorked`).
 */
export async function acpCheck(spec: AcpProgram, step: CheckStep, typed?: string): Promise<CheckResult> {
  if (step === "installed") {
    const found = await installed(spec, step);
    return "program" in found ? passed(step, `${spec.name} ${found.version}`) : found;
  }
  if (step !== "signed-in" && step !== "test-question") return problem(step, "failed", t("ai.problems.noCheck", { program: spec.name, check: step }), null);
  const found = await installed(spec, step);
  if (!("program" in found)) return found;
  const own = spec.apiKey && typed;
  const apiKey = await typedOrSaved(spec.apiKey?.secret, own || undefined);
  try {
    if (step === "signed-in") return await withProbe(spec, found.program, apiKey, SIGNED_IN_MS, async () => passed(step, apiKey ? t("ai.passed.withYourKey") : t("ai.passed.signedIn")));
    return noteKeyThatWorked(spec.apiKey?.secret, own || undefined, await testQuestion(spec, found.program, apiKey));
  } catch (error) {
    return probeProblem(spec, step, error);
  }
}

async function testQuestion(spec: AcpProgram, program: string, apiKey: string | undefined): Promise<CheckResult> {
  const step = "test-question";
  const started = performance.now();
  return withProbe(spec, program, apiKey, TEST_QUESTION_MS, async ({ peer, session, ask }) => {
    const effort = configOption(session.configOptions, "thought_level");
    const least = choices(effort)[0]?.value;
    if (effort && least && least !== effort.currentValue) await peer.agent.request<unknown>("session/set_config_option", { sessionId: session.sessionId, configId: effort.id, value: least }).catch(() => {});
    const { stopReason, said, usage, usd, meta } = await ask("Reply with the single word: ready.");
    const notice = spec.notice?.test(said) ? said.replace(spec.notice, "").trim() : undefined;
    if (notice) return probeProblem(spec, step, new Error(notice));
    if (stopReason !== "end_turn" || !/ready/i.test(said)) return problem(step, "failed", t("ai.problems.notAsAsked", { program: spec.name, words: said.trim().slice(0, 200) || stopReason }), null);
    // The program's own cost when it says one, else Kinemate's estimate from the tokens, as in a run.
    const model = answeredBy(meta) ?? configOption(session.configOptions, "model")?.currentValue;
    return passed(step, answeredWords((performance.now() - started) / 1000, usd !== undefined ? { usd } : usage && { model, tokens: tokensOf(usage, spec.geminiCounts) }));
  });
}

/**
 * The models the program offers, each with the efforts it takes, as its own model choice lists
 * them in a new session. Costs nothing. A program that offers no choice gives an empty list.
 */
export async function acpModels(spec: AcpProgram, program: string, apiKey?: string): Promise<AiModel[]> {
  return withProbe(spec, program, apiKey, SIGNED_IN_MS, async ({ session }) => modelsOf(session.configOptions));
}

/**
 * The models in a session's choices, each with the efforts it takes. OpenCode lists the models of
 * every provider you set up in it, your own too, by `provider/model`.
 */
export function modelsOf(options: NewSessionResponse["configOptions"]): AiModel[] {
  const efforts = choices(configOption(options, "thought_level")).flatMap(({ value }) => RunEffort.safeParse(value).data ?? []);
  const listed = choices(configOption(options, "model"))
    .filter(({ value }) => RunModel.safeParse(value).success)
    .map(({ value, name, description }) => ({ id: value, name, about: description ?? "", efforts }));
  return AiModels.parse(listed);
}
