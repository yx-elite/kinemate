import { z } from "zod";
import { defineRoute } from "@/server/define-route";
import { openSampleIn } from "@/server/samples";

/** Makes a workspace from a downloaded sample and starts the guide on the one it is written for. */
export const POST = defineRoute({
  input: z.object({ parent: z.string().min(1).optional() }),
  handler: ({ parent }, { id }: { id: string }) => openSampleIn(id, parent),
});
