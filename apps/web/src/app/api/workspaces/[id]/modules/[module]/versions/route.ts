import { VersionNote } from "@kinemate/schema";
import { listVersions } from "@kinemate/workspace";
import { helperBuilders } from "@/server/builders";
import { builderChangeRoute, moduleListRoute } from "@/server/module-ref";

/** The module's saved versions, newest first, each with its note. */
export const GET = moduleListRoute(listVersions);

/** Saves the module as its next version, with an optional note, for the window that builds. */
export const POST = builderChangeRoute({ note: VersionNote.optional() }, (module, window, { note }) => helperBuilders().saveVersion(module, window, note));
