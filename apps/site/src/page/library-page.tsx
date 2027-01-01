import { Library } from "../sections/library/library.tsx";
import { inLanguage, type Language } from "../shared/language/language.ts";
import { describe } from "./metadata.ts";
import { SidePage } from "./side-page.tsx";
import { LIBRARY } from "./words.ts";

const PATH = "/library/";
export const describeLibrary = (language: Language) => describe({ ...inLanguage(language, LIBRARY), language, path: PATH });
export const LibraryPage = ({ language }: { language: Language }) => (
  <SidePage language={language} path={PATH}>
    <Library language={language} />
  </SidePage>
);
