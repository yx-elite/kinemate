import { t } from "@kinemate/words";
import { z } from "zod";
import { defineRoute, fail } from "@/server/define-route";
import { pictureOf } from "@/server/samples";

/** The picture of a sample. Its address names which picture it is (`of`), so the browser keeps it. A page from before a new list names another one: it gets the new picture, and keeps nothing. */
export const GET = defineRoute({
  input: z.object({ theme: z.enum(["light", "dark"]), of: z.string().max(64) }),
  handler: async ({ theme, of }, { id }: { id: string }) => {
    const found = await pictureOf(id, theme, of);
    if (!found) return fail(404, "NOT_FOUND", t("errors.download.failed"));
    return new Response(found.picture, { headers: { "Content-Type": "image/webp", "Cache-Control": found.same ? "private, max-age=31536000, immutable" : "no-store", "X-Content-Type-Options": "nosniff" } });
  },
});
