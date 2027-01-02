import { say } from "@kinemate/words";
import { KinemateError } from "@kinemate/workspace";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";
import { changeOf } from "@/server/make";
import { type ModuleParams, moduleOf } from "@/server/module-ref";
import { fileAnswer } from "@/server/talk-route";

const Kind = z.enum(["step", "zip", "pdf", "dxf", "dwg", "svg"]);

/** A file of the finished change: the machine as STEP, the changed parts in one package, or one part's drawing by its number in the list. */
export const GET = defineRoute({
  input: z.object({ kind: Kind, part: z.coerce.number().int().min(0).optional() }),
  handler: async ({ kind, part }, params: ModuleParams) => {
    const session = await changeOf(await moduleOf(params, { cached: true }));
    const { change, fates } = session.state;
    const fate = part === undefined ? undefined : fates[part];
    const bytes = kind === "step" ? await session.read("machine.step") : kind === "zip" ? await session.read("changes.zip") : fate?.drawing ? await session.read({ part: fate.drawing, kind }) : null;
    if (!bytes || !change) throw new KinemateError("NOT_FOUND", say("errors.noPage"));
    return fileAnswer(bytes, kind, `${fate?.name ?? change.name}.${kind}`);
  },
});
