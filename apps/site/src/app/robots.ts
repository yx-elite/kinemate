import type { MetadataRoute } from "next";
import { ADDRESS } from "../site.ts";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/" }, sitemap: `${ADDRESS}/sitemap.xml` };
}
