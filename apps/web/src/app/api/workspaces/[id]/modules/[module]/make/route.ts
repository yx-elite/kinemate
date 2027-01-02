import { makeNews } from "@/server/make";
import { newsRoute } from "@/server/talk-route";

/** The machine Kinora makes. */
export const GET = newsRoute(makeNews);
