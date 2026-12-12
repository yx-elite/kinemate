import { Skill } from "@kinemate/schema";
import { deleteSkill, loadSettings, saveSkill } from "@kinemate/workspace";
import { defineRoute } from "@/server/define-route";

/** The hints saved on this computer to ask Kinora again. */
export const GET = defineRoute({ handler: async () => (await loadSettings()).skills });

/** Saves a skill, in place of one with the same name, and answers with every skill. */
export const POST = defineRoute({ input: Skill.omit({ savedAt: true }), handler: async (skill) => (await saveSkill({ ...skill, savedAt: new Date().toISOString() })).skills });

/** Deletes a skill by its name. */
export const DELETE = defineRoute({
  input: Skill.pick({ name: true }),
  handler: async ({ name }) => {
    await deleteSkill(name);
  },
});
