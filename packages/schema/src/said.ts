import { asIs, inEnglish, type Said } from "@kinemate/words";
import type { z } from "zod";

/** Adds a problem to a check of a shape: in English, for Kinora and the logs, with what `problemsOf` needs to tell a person. */
export const addProblem = (context: z.RefinementCtx, said: Said) => context.addIssue({ code: "custom", message: inEnglish(said), params: { said } });

/** A check for `superRefine`, from a function that says what is wrong with a value, or null. */
export const refusing =
  <T>(problemOf: (value: T) => Said | null) =>
  (value: T, context: z.RefinementCtx) => {
    const said = problemOf(value);
    if (said) addProblem(context, said);
  };

/** What is wrong with data that isn't the shape it must be, for `told`. The shape checker's own words stay as they are. */
export const problemsOf = (error: z.ZodError): Said[] => error.issues.map((issue) => (issue.code === "custom" && (issue.params?.said as Said | undefined)) || asIs(issue.message));
