import { type AiModel, AiModels, type CheckProblem, type CheckResult, type CheckStep, RunEffort, RunModel } from "@kinemate/schema";
import { errorText, passed, problem } from "../problems.ts";
import { acpProgramVersion, olderThan } from "./find-program.ts";
import { ProbeSignedOut, ProbeTimeout, withProbe } from "./probe.ts";
import type { AcpProgram } from "./programs.ts";
import { errorWords, quotaError, savedKey, signedOutError } from "./run.ts";
import { choices, configOption } from "./session.ts";

const SIGNED_IN_MS = 30_000;
const TEST_QUESTION_MS = 60_000;

/** The program, or the problem that stops every tick after "installed". */
async function installed(spec: AcpProgram, step: CheckStep): Promise<{ program: string; version: string } | CheckProblem> {
  const found = await acpProgramVersion(spec);
  if (!found) return problem(step, "missing", `Kinemate can't find ${spec.name} on this computer.`, spec.fixes.install);
  if (spec.minimumVersion && olderThan(found.version, spec.minimumVersion)) {
    return problem(step, "too-old", `Update ${spec.name} to version ${spec.minimumVersion} or newer. This one is ${found.version}.`, spec.fixes.update);
  }
  return found;
}

/** A failed probe as a tick: signed out, out of quota, or the program's own words. */
function probeProblem(spec: AcpProgram, step: CheckStep, error: unknown): CheckProblem {
  if (error instanceof ProbeSignedOut || signedOutError(error)) return problem(step, "signed-out", `${spec.name} is installed, but you are not signed in.`, spec.fixes.signIn);
  if (quotaError(spec, error)) return problem(step, "usage-limit", `You reached your ${spec.name} usage limit. ${errorWords(error)}`, null);
  if (error instanceof ProbeTimeout) return problem(step, "failed", error.message, null);
  return problem(step, "failed", errorWords(error) || errorText(error), null);
}

/**
 * The ticks of an ACP program. "Installed" runs its version command. "Signed in" opens a session
 * with no tools in an empty folder, which asks the AI nothing: a program that needs a sign-in
 * refuses it. "Test question" asks one short question there, with the least effort it offers.
 */
export function acpCheck(spec: AcpProgram, step: CheckStep): Promise<CheckResult> {
  switch (step) {
    case "installed":
      return (async () => {
        const found = await installed(spec, step);
        return "program" in found ? passed(step, `${spec.name} ${found.version}`) : found;
      })();
    case "signed-in":
      return signedIn(spec, step);
    case "test-question":
      return testQuestion(spec, step);
    default:
      return Promise.resolve(problem(step, "failed", `${spec.name} has no "${step}" tick.`, null));
  }
}

async function signedIn(spec: AcpProgram, step: CheckStep): Promise<CheckResult> {
  const found = await installed(spec, step);
  if (!("program" in found)) return found;
  try {
    return await withProbe(spec, found.program, await savedKey(spec), SIGNED_IN_MS, async () => passed(step, "Signed in"));
  } catch (error) {
    return probeProblem(spec, step, error);
  }
}

async function testQuestion(spec: AcpProgram, step: CheckStep): Promise<CheckResult> {
  const found = await installed(spec, step);
  if (!("program" in found)) return found;
  const started = performance.now();
  try {
    return await withProbe(spec, found.program, await savedKey(spec), TEST_QUESTION_MS, async ({ peer, session, ask }) => {
      const effort = configOption(session.configOptions, "thought_level");
      const least = choices(effort)[0]?.value;
      if (effort && least && least !== effort.currentValue) await peer.agent.request<unknown>("session/set_config_option", { sessionId: session.sessionId, configId: effort.id, value: least }).catch(() => {});
      const { stopReason, said } = await ask("Reply with the single word: ready.");
      const notice = spec.notice?.test(said) ? said.replace(spec.notice, "").trim() : undefined;
      if (notice) return probeProblem(spec, step, new Error(notice));
      if (stopReason !== "end_turn" || !/ready/i.test(said)) return problem(step, "failed", `${spec.name} answered, but not as asked: ${said.trim().slice(0, 200) || stopReason}`, null);
      return passed(step, `Answered in ${((performance.now() - started) / 1000).toFixed(1)} s`);
    });
  } catch (error) {
    return probeProblem(spec, step, error);
  }
}

/**
 * The models the program offers, each with the efforts it takes, as its own model choice lists
 * them in a new session. Costs nothing. A program that offers no choice gives an empty list.
 */
export async function acpModels(spec: AcpProgram, program: string, apiKey?: string): Promise<AiModel[]> {
  return withProbe(spec, program, apiKey, SIGNED_IN_MS, async ({ session }) => {
    const efforts = choices(configOption(session.configOptions, "thought_level")).flatMap(({ value }) => RunEffort.safeParse(value).data ?? []);
    const listed = choices(configOption(session.configOptions, "model"))
      .filter(({ value }) => RunModel.safeParse(value).success)
      .map(({ value, name, description }) => ({ id: value, name, about: description ?? "", efforts }));
    return AiModels.parse(listed);
  });
}
