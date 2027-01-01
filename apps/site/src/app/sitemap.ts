import type { MetadataRoute } from "next";
import { inEachLanguage } from "../page/metadata.ts";
import { LANGUAGES, pathIn } from "../shared/language/language.ts";
import { ADDRESS } from "../site.ts";

export const dynamic = "force-static";

/** The pages that have something to read. Those that only say what will come are left out. */
export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/library/"].flatMap((path) => LANGUAGES.map((language) => ({ url: ADDRESS + pathIn(language, path), alternates: { languages: inEachLanguage(path) } })));
}
