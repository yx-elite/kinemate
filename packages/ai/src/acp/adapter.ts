import { CHECK_STEPS } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { type Adapter, withKey } from "../adapter.ts";
import { typedOrSaved } from "../key-check.ts";
import { acpCheck, acpModels, tooOld } from "./checks.ts";
import { acpProgramVersion, findAcpProgram } from "./find-program.ts";
import { forgetAcpSession } from "./probe.ts";
import { type AcpKind, type AcpProgram, ACP_PROGRAMS } from "./programs.ts";
import { type AcpConnection, acpEnvironment, startAcpRun } from "./run.ts";

/** The saved API key the program takes, or undefined. */
const savedKey = (spec: AcpProgram) => typedOrSaved(spec.apiKey?.secret, undefined);

/**
 * One program that speaks the Agent Client Protocol (ACP), such as Antigravity, Gemini CLI or
 * OpenCode. The adapter is the same for all of them; what differs is the program's launch spec
 * (`programs.ts`). A program that takes an API key runs with it once one is saved, else with your
 * sign-in; the connection says which (`via`).
 */
export function acpAdapter(kind: AcpKind): Adapter<AcpConnection> {
  const spec = ACP_PROGRAMS[kind];
  return {
    kind,
    capabilities: spec.capabilities,
    capabilitiesFor: ({ apiKey }) => (apiKey ? withKey(spec.capabilities) : spec.capabilities),
    keySecret: spec.apiKey?.secret,
    checks: CHECK_STEPS[kind],
    check: (step, { apiKey }) => acpCheck(spec, step, apiKey),
    async status() {
      // Installed, the right version, and signed in: opening a session asks the AI nothing.
      const result = await acpCheck(spec, "signed-in");
      if (!result.ok) return { state: "problem", kind, check: result };
      const found = await acpProgramVersion(spec);
      return { state: "ready", kind, version: found?.version ?? "", via: (await savedKey(spec)) ? "key" : "sign-in" };
    },
    async connect() {
      // An older version may offer its own tools that the lockdown of this one takes away.
      const found = await acpProgramVersion(spec);
      if (!found) return { missing: t("ai.run.installFirst", { program: spec.name }) };
      const old = tooOld(spec, found.version);
      if (old) return { missing: old };
      const { program } = found;
      const apiKey = await savedKey(spec);
      return { kind, program, via: apiKey ? "key" : "sign-in", ...(apiKey && { apiKey }) };
    },
    listModels: ({ program, apiKey }) => acpModels(spec, program, apiKey),
    startRun: startAcpRun,
    async forgetSession(id) {
      if (!spec.forgetArgs) return;
      const program = await findAcpProgram(spec);
      if (program) await forgetAcpSession(spec, program, id);
    },
    ...(spec.capabilities.planLimit && spec.readPlan && { readPlan: ({ program, apiKey }: AcpConnection) => (apiKey ? Promise.resolve(null) : spec.readPlan!(program, acpEnvironment(spec, apiKey))) }),
  };
}
