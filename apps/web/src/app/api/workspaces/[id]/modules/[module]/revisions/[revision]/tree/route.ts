import { revisionCacheRoute } from "@/server/module-ref";

/** The parts tree of one revision, or null until its scan has made it. Anyone can look. */
export const GET = revisionCacheRoute("tree");
