import type { ModuleSummary, OpenedWorkspace } from "@kinemate/schema";
import { catchKinemateError, KinemateError, ModuleNotFoundError, openWorkspaceById } from "@kinemate/workspace";

/** The workspace and the module a module page shows, or the error that explains why it can't. */
export async function loadModule(params: Promise<{ id: string; module: string }>): Promise<{ workspace: OpenedWorkspace; module: ModuleSummary } | KinemateError> {
  const { id, module } = await params;
  // Module ids never hold "%", so decoding twice does no harm.
  const moduleId = decodeURIComponent(module);
  const workspace = await catchKinemateError(openWorkspaceById(id));
  if (workspace instanceof KinemateError) return workspace;
  const found = workspace.modules.find((candidate) => candidate.id === moduleId);
  return found ? { workspace, module: found } : new ModuleNotFoundError();
}
