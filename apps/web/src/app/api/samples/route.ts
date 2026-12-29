import { defineRoute } from "@/server/define-route";
import { sampleStates } from "@/server/samples";

/** The sample machines you can download, and how far each download is. */
export const GET = defineRoute({ handler: sampleStates });
