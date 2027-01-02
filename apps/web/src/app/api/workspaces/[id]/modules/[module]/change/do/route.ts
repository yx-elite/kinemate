import { z } from "zod";
import { changeOf } from "@/server/make";
import { builderChangeRoute } from "@/server/module-ref";
import { doInTalk, TALK_WORK } from "@/server/talk-route";

/** One thing the engineer does on the Change page. The answer comes at once, and the work goes on. */
export const POST = builderChangeRoute({ work: z.discriminatedUnion("do", TALK_WORK) }, async (module, window, { work }) => {
  doInTalk(await changeOf(module, window), work);
  return null;
});
