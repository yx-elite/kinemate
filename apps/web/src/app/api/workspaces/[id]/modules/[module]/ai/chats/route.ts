import { listChats } from "@kinemate/workspace";
import { defineRoute } from "@/server/define-route";
import type { ModuleParams } from "@/server/module-ref";

/** The module's past chats on this computer, newest first. Chats stay on the computer that ran them. */
export const GET = defineRoute({ handler: (_, { id, module }: ModuleParams) => listChats(id, module) });
