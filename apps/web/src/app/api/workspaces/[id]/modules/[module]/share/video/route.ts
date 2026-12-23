import { ShareName } from "@kinemate/schema";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";
import { fileIn } from "@/server/file-in";
import { type ModuleParams, moduleOf } from "@/server/module-ref";
import { saveVideo } from "@/server/share";

/** Saves the video in the body in the workspace's exports folder. Also for someone who only views: it changes nothing in the module. */
export const POST = defineRoute({ input: z.object({ name: ShareName }), fileBody: true, handler: async ({ name }, params: ModuleParams, request) => saveVideo(await moduleOf(params), name, fileIn(request), request.signal) });
