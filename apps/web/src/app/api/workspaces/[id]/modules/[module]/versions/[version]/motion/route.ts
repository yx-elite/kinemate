import { cycleIn, readVersion } from "@kinemate/workspace";
import { cycleRoute, type ModuleParams } from "@/server/module-ref";

/** The motion of one cycle a version kept (`cycle`), or of its main one, or null when it had none. Anyone can look. */
export const GET = cycleRoute<ModuleParams & { version: string }>(async (root, moduleId, cycle, { version }) => cycleIn((await readVersion(root, moduleId, version)).machine.motion, cycle));
