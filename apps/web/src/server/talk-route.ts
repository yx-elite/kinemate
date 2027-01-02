import { MakeOptions, type MakeTalk } from "@kinemate/schema";
import type { Conversation } from "@kinemate/make/conversation";
import { z } from "zod";
import { type ModuleParams, type ModuleRef, moduleOf, builderChangeRoute } from "./module-ref";
import { defineRoute } from "./define-route";

const Picture = z.object({ type: z.enum(["image/png", "image/jpeg", "image/webp"]), data: z.string().max(8_000_000) });
/** What the engineer sends to Kinora. */
export const Said = { message: z.string().trim().min(1).max(8000), pictures: z.array(Picture).max(4), options: MakeOptions };
export type Said = z.infer<z.ZodObject<typeof Said>>;
type Talk = Conversation<MakeTalk> & { say: (message: string, pictures: z.infer<typeof Picture>[], options: MakeOptions) => Promise<void>; approve: () => Promise<void> };

/** How long one question waits for news, in ms: under the time a proxy or a browser would give up. */
const WAITS_MS = 20_000;

/** What a page of Kinora's shows, as soon as it is newer than `seen`. */
export const newsRoute = (news: (module: ModuleRef, seen: number, ms: number) => Promise<unknown>) =>
  defineRoute({
    input: z.object({ seen: z.coerce.number().default(0) }),
    handler: async ({ seen }, params: ModuleParams) => news(await moduleOf(params, { cached: true }), seen, WAITS_MS),
  });

/** Tells Kinora what to do, or what to change. The answer comes at once, and her work goes on. */
export const sayRoute = (talkOf: (module: ModuleRef, window: string) => Promise<Talk>) =>
  builderChangeRoute(Said, async (module, window, { message, pictures, options }) => {
    const talk = await talkOf(module, window);
    // Refused out loud: the page keeps the words.
    talk.assertFree();
    void talk.say(message, pictures, options);
    return null;
  });

/** What the engineer can do on every page where Kinora works. */
export const TALK_WORK = [
  z.object({ do: z.literal("approve") }),
  z.object({ do: z.literal("stop") }),
  z.object({ do: z.literal("options"), options: MakeOptions }),
  z.object({ do: z.literal("answer"), id: z.string(), answer: z.string().max(2000).nullable() }),
] as const;
export type TalkWork = z.infer<(typeof TALK_WORK)[number]>;
export function doInTalk(talk: Talk, work: TalkWork): void {
  if (work.do === "approve") void talk.approve();
  else if (work.do === "stop") talk.stop();
  else if (work.do === "options") talk.setOptions(work.options);
  else talk.answer(work.id, work.answer);
}

const TYPES = { step: "model/step", pdf: "application/pdf", dxf: "image/vnd.dxf", dwg: "image/vnd.dwg", svg: "image/svg+xml", zip: "application/zip" };
/** The answer with a file Kinora made. The SVG is for the page, the others are to save. */
export const fileAnswer = (bytes: Uint8Array<ArrayBuffer>, kind: keyof typeof TYPES, name: string) =>
  new Response(bytes, { headers: { "Content-Type": TYPES[kind], "Cache-Control": "no-store", "Content-Disposition": `${kind === "svg" ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name)}`, ...(kind === "svg" && { "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" }) } });
