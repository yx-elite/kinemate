import { CHECK_STEPS } from "@kinemate/schema";
import type { Adapter } from "../adapter.ts";
import { acpCheck, acpModels } from "./checks.ts";
import { acpProgramVersion, findAcpProgram } from "./find-program.ts";
import { forgetAcpSession } from "./probe.ts";
import { type AcpKind, ACP_PROGRAMS } from "./programs.ts";
import { type AcpConnection, acpEnvironment, savedKey, startAcpRun } from "./run.ts";

/**
 * One program that speaks the Agent Client Protocol (ACP), such as Antigravity, Gemini CLI or
 * OpenCode. The adapter is the same for all of them; what differs is the program's launch spec
 * (`programs.ts`).
 */
export function acpAdapter(kind: AcpKind): Adapter<AcpConnection> {
  const spec = ACP_PROGRAMS[kind];
  return {
    kind,
    capabilities: spec.capabilities,
    checks: CHECK_STEPS[kind],
    check: (step) => acpCheck(spec, step),
    async status() {
      // Installed, the right version, and signed in: opening a session asks the AI nothing.
      const result = await acpCheck(spec, "signed-in");
      if (!result.ok) return { state: "problem", kind, check: result };
      const found = await acpProgramVersion(spec);
      return { state: "ready", kind, version: found?.version ?? "" };
    },
    async connect() {
      const program = await findAcpProgram(spec);
      if (!program) return { missing: `Kinemate can't find ${spec.name} on this computer. Install it, then try again.` };
      const apiKey = await savedKey(spec);
      return { kind, program, ...(apiKey && { apiKey }) };
    },
    listModels: ({ program, apiKey }) => acpModels(spec, program, apiKey),
    startRun: startAcpRun,
    async forgetSession(id) {
      if (!spec.forgetArgs) return;
      const program = await findAcpProgram(spec);
      if (program) await forgetAcpSession(spec, program, id);
    },
    ...(spec.capabilities.planLimit && spec.readPlan && { readPlan: ({ program, apiKey }: AcpConnection) => spec.readPlan!(program, acpEnvironment(spec, apiKey)) }),
  };
}
