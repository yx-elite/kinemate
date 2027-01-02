import { changeOf } from "@/server/make";
import { sayRoute } from "@/server/talk-route";

/** Tells Kinora what is different now about the machine. */
export const POST = sayRoute(changeOf);
