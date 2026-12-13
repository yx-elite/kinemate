import { z } from "zod";
import { defineRoute } from "@/server/define-route";
import { removeCloud, setUpCloud, speechState } from "@/server/speech";

/** Saves your OpenAI API key in the keychain. */
export const PUT = defineRoute({
  input: z.object({ key: z.string().trim().min(1).max(500) }),
  handler: async ({ key }) => {
    await setUpCloud("openai", key);
    return speechState();
  },
});

/** Removes your OpenAI API key. */
export const DELETE = defineRoute({ handler: () => removeCloud("openai") });
