import { z } from "zod";

/** Who did something: the user name and the computer name. */
export const Person = z.object({ user: z.string().min(1), computer: z.string().min(1) });
export type Person = z.infer<typeof Person>;
