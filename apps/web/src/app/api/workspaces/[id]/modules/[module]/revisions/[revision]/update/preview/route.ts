import { previewUpdate } from "@kinemate/geometry";
import { UpdateAnswers, type UpdatePreview } from "@kinemate/schema";
import { currentRevision, ModelNotReadyError } from "@kinemate/workspace";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";
import { type ModuleParams, moduleOf, revisionOf } from "@/server/module-ref";

/** What the module becomes on this revision with these answers: the questions, and every change. It saves nothing, so anyone can look. */
export const POST = defineRoute({
  input: z.object({ answers: UpdateAnswers }),
  handler: async ({ answers }, params: ModuleParams & { revision: string }): Promise<UpdatePreview> => {
    const { root, moduleId } = await moduleOf(params);
    const to = revisionOf(params);
    const [from, kept] = await Promise.all([currentRevision(root, moduleId), previewUpdate(root, moduleId, to, answers)]);
    if (!from) throw new ModelNotReadyError();
    const { questions, changes, counts, parts, went, materials, machine, draft } = kept;
    const things = [...(machine.motion?.belts ?? []), ...(machine.motion?.groups ?? [])].length;
    const asked = new Set(questions.flatMap((question) => question.things));
    return { from, to, questions, changes, counts, parts, went: [...went], materials, things, carried: things - asked.size, draft };
  },
});
