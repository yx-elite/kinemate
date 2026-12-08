import { signOut } from "@kinemate/ai";
import { defineRoute } from "@/server/define-route";

/** Signs Claude Code out on this whole computer, and gives the fresh "You are signed in" tick. */
export const POST = defineRoute({ handler: () => signOut() });
