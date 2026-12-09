import { revisionCacheRoute } from "@/server/module-ref";

/** What the 3D files of one revision hold, or null until processing has made them. Anyone can look. */
export const GET = revisionCacheRoute("model");
