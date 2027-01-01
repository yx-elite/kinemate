import { z } from "zod";

/** The id of the cycle a module starts with, and of the one cycle of a file of format 1. */
export const FIRST_CYCLE = "c1";

/** The most cycles a module keeps. */
export const CYCLES_MAX = 20;

/** What names a cycle as long as it is there, also when it gets another name or place. An id is never used again. */
export const CycleId = z.string().regex(/^[a-z0-9][a-z0-9-]*$/).max(40);
