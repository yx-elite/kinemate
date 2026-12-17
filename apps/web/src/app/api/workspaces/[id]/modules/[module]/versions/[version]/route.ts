import { VersionNote } from "@kinemate/schema";
import { helperBuilders } from "@/server/builders";
import { builderChangeRoute, builderDeleteRoute, type ModuleParams } from "@/server/module-ref";

type Params = ModuleParams & { version: string };

/** Deletes one version, for the window that builds. Its number is never used again. */
export const DELETE = builderDeleteRoute<Params>((module, window, { version }) => helperBuilders().deleteVersion(module, window, version));

/** Gives one version a note, or takes it away with null, for the window that builds. Answers with the version. */
export const PATCH = builderChangeRoute({ note: VersionNote.nullable() }, (module, window, { note }, { version }: Params) => helperBuilders().setVersionNote(module, window, version, note));
