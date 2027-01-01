import type { ReactNode } from "react";
import { ABOUT, inLanguage, LANGUAGES, pathIn, type Place } from "./language.ts";
import { WORDS } from "./words.ts";
import "./language-list.css";

/** The page in each language, as plain links. The page's own stands out, and may have a mark. What a click does beside that is in remember.ts. */
export const LanguageList = ({ language, path, mark }: Place & { mark?: ReactNode }) => (
  <ul className="languages" aria-label={inLanguage(language, WORDS.name)}>
    {LANGUAGES.map((one) => {
      const { name, tag } = ABOUT[one],
        own = one === language;
      return (
        <li key={one}>
          <a href={pathIn(one, path)} lang={tag} hrefLang={tag} aria-current={own || undefined} data-language={one}>
            {name}
            {own && mark}
          </a>
        </li>
      );
    })}
  </ul>
);
