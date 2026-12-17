import { readVersion } from "@kinemate/workspace";
import { moduleListRoute, type ModuleParams } from "@/server/module-ref";

/** The motion a version kept, or null when it had none. Anyone can look. */
export const GET = moduleListRoute<ModuleParams & { version: string }>(async (root, moduleId, { version }) => (await readVersion(root, moduleId, version)).machine.motion);
