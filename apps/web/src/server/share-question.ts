import { ShareRequest } from "@kinemate/schema";
import { z } from "zod";

/** A question about a file to share: its choices, as JSON in the address. */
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
