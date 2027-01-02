import { makeOf } from "@/server/make";
import { sayRoute } from "@/server/talk-route";

/** Tells Kinora what to make, or what to change in its plan. */
export const POST = sayRoute(makeOf);
