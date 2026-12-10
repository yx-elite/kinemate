import { z } from "zod";

/** Which axis of a module's own drawing points up. Every workspace has Z up, so a "y" module is turned once, at its root. */
export const Up = z.enum(["y", "z"]);
export type Up = z.infer<typeof Up>;

/**
 * <workspace>/modules/<module>/look.json: how the module is shown. Written only by its builder.
 * Everything in it is a choice someone made; what is absent is worked out, so a module without
 * the file shows fine.
 */
export const LookFile = z.object({
  format: z.literal(1),
  /** The up axis the builder chose. Absent until then: `guessUp` decides. */
  up: Up.optional(),
});
export type LookFile = z.infer<typeof LookFile>;

/** Design programs that draw with Y up unless told otherwise. The others draw with Z up. */
const Y_UP_PROGRAMS = /inventor|solidworks|creo|pro\/?engineer/i;

/**
 * The up axis a STEP file most likely has. The file itself never says, so this goes by the design
 * program named in its header, and by Z, the workspace's own up, when it names none.
 */
export function guessUp(program: string | undefined): Up {
  return program && Y_UP_PROGRAMS.test(program) ? "y" : "z";
}

/** The up axis a revision is shown with: the builder's choice, or else the guess from its design program. */
export const upOf = (look: Pick<LookFile, "up">, revision: { program?: string }): Up => look.up ?? guessUp(revision.program);
