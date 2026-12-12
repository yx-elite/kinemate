import { readChat } from "@kinemate/workspace";
import { defineRoute } from "@/server/define-route";
import type { ModuleParams } from "@/server/module-ref";

/** One past chat on this computer, with every event its run had. */
export const GET = defineRoute({ handler: (_, { id, module, run }: ModuleParams & { run: string }) => readChat(id, module, run) });
