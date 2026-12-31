import { z } from "zod";

/** What of a module an older Kinemate can't show, because a newer one saved it in a way only a newer one understands. */
export const NewerPart = z.enum(["motion", "look", "placement", "draft", "versions"]);
export type NewerPart = z.infer<typeof NewerPart>;

/**
 * A module with a file a newer Kinemate saved: this one only looks at it, and writes nothing in it. `hidden` is what it
 * can't show. What it can show may still lack something new.
 */
export const NewerModule = z.object({ hidden: z.array(NewerPart) });
export type NewerModule = z.infer<typeof NewerModule>;
