import { say } from "@kinemate/words";
import { KinemateError } from "@kinemate/workspace";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";
import { makeOf } from "@/server/make";
import { type ModuleParams, moduleOf } from "@/server/module-ref";
import { fileAnswer } from "@/server/talk-route";

/** A file of the machine: its STEP file, every drawing in one package, or one part's drawing. The SVG is for the page, the others are to save. */
export const GET = defineRoute({
  input: z.object({ kind: z.enum(["step", "zip", "pdf", "dxf", "dwg", "svg"]), part: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/).optional()}),
  handler: async ({ kind, part }, params: ModuleParams) => {
    const session = await makeOf(await moduleOf(params, { cached: true }));
    const { plan } = session.state;
    const bytes = await session.read(kind, part);
    if (!bytes || !plan) throw new KinemateError("NOT_FOUND", say("errors.noPage"));
    const name = `${part ? (plan.parts.find(({ id }) => id === part)?.name ?? part) : plan.name}${kind === "zip" ? " drawings" : ""}.${kind}`;
    return fileAnswer(bytes, kind, name);
  },
});
