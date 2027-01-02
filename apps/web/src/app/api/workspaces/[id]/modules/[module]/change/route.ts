import { changeNews } from "@/server/make";
import { newsRoute } from "@/server/talk-route";

/** The change Kinora plans to the machine. */
export const GET = newsRoute(changeNews);
