import { ShareRequest } from "@kinemate/schema";
import { z } from "zod";

/** What the page of a preview opens with, as JSON in its address: a frame can ask in no other way. */
export const ShareQuestion = z.object({
  ask: z
    .string()
    .transform((text, context): unknown => {
      try {
        return JSON.parse(text);
      } catch {
        context.addIssue({ code: "custom", message: "This is not JSON." });
        return z.NEVER;
      }
    })
    .pipe(ShareRequest),
});
