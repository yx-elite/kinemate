// What search engines and shared links say about a page.
import icon from "@kinemate/design/assets/icon.svg";
import type { Metadata } from "next";
import { ABOUT, inLanguage, LANGUAGES, pathIn, type Place } from "../shared/language/language.ts";
import { ADDRESS } from "../site.ts";
import picture from "./share.jpg";
import { WORDS } from "./words.ts";

const NAME = "Kinemate";
/** The same page in each language. A system with any other one gets the first. */
export const inEachLanguage = (path: string) => ({
  ...Object.fromEntries(LANGUAGES.map((one) => [ABOUT[one].tag, ADDRESS + pathIn(one, path)])),
  "x-default": ADDRESS + pathIn(LANGUAGES[0], path),
});
type Page = Partial<Place> & { title: string; about: string; lists?: boolean };
/** `lists` is false for a page that only says what will come, or that nothing is there: search engines leave it out. */
export const describe = ({ title, about, path, language = "en", lists = true }: Page): Metadata => ({
  metadataBase: new URL(ADDRESS),
  title,
  description: about,
  icons: icon.src,
  alternates: path ? { canonical: pathIn(language, path), languages: inEachLanguage(path) } : undefined,
  robots: lists ? undefined : { index: false, follow: true },
  openGraph: {
    siteName: NAME,
    type: "website",
    title,
    description: about,
    locale: ABOUT[language].share,
    url: path && pathIn(language, path),
    images: { url: picture.src, width: picture.width, height: picture.height, alt: inLanguage(language, WORDS.picture) },
  },
  twitter: { card: "summary_large_image", site: "@kinemate3d" },
});
