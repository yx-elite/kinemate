import { z } from "zod";
import { makeOf } from "@/server/make";
import { builderChangeRoute } from "@/server/module-ref";
import { doInTalk, TALK_WORK } from "@/server/talk-route";

const Work = z.discriminatedUnion("do", [
  ...TALK_WORK,
  z.object({ do: z.literal("sizes"), sizes: z.record(z.string(), z.number()) }),
  z.object({ do: z.literal("files") }),
  z.object({ do: z.literal("ready") }),
  z.object({ do: z.literal("stock"), part: z.string(), with: z.record(z.string(), z.union([z.string(), z.number()])) }),
  z.object({ do: z.literal("head"), screws: z.string(), head: z.enum(["socket", "button", "countersunk", "hexagon"]) }),
  z.object({ do: z.literal("choose"), idea: z.string(), sizes: z.record(z.string(), z.number()) }),
  z.object({ do: z.literal("back"), to: z.enum(["concept", "layout"]) }),
  z.object({ do: z.literal("idea"), idea: z.string(), sizes: z.record(z.string(), z.number()) }),
  z.object({ do: z.literal("need"), need: z.string(), value: z.union([z.number(), z.string().trim().min(1).max(80)]) }),
]);

/** One thing the engineer does on the Design page. The answer comes at once, and the work goes on. */
export const POST = builderChangeRoute({ work: Work }, async (module, window, { work }) => {
  const session = await makeOf(module, window);
  if (work.do === "sizes") void session.setSizes(work.sizes);
  else if (work.do === "files") session.catchUp();
  else if (work.do === "ready") session.getReady();
  else if (work.do === "stock") void session.setStock(work.part, work.with);
  else if (work.do === "head") void session.setHead(work.screws, work.head);
  else if (work.do === "choose") void session.choose(work.idea, work.sizes);
  else if (work.do === "back") session.back(work.to);
  else if (work.do === "idea") session.setIdea(work.idea, work.sizes);
  else if (work.do === "need") session.setNeed(work.need, work.value);
  else doInTalk(session, work);
  return null;
});
