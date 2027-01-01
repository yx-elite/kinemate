import { CloseIcon } from "../icons.tsx";
import { ABOUT, inLanguage, LANGUAGES, pathIn, type Place } from "./language.ts";
import { WORDS } from "./words.ts";
import "./language-line.css";

/** One quiet line under the top bar, for somebody whose system speaks another language. It has a link for each, and the first script says which one shows,
    if any (choice.ts). */
export function LanguageLine({ language, path }: Place) {
  const others = LANGUAGES.filter((one) => one !== language);
  return (
    <div className="language-line">
      <style>{others.map((one) => `[data-offers=${one}] .language-line [data-language=${one}]{display:block}`).join("")}</style>
      {others.map((one) => (
        <a key={one} href={pathIn(one, path)} lang={ABOUT[one].tag} hrefLang={ABOUT[one].tag} data-language={one}>
          {inLanguage(one, WORDS.offer)}
        </a>
      ))}
      <button type="button" aria-label={inLanguage(language, WORDS.close)}>
        <CloseIcon />
      </button>
    </div>
  );
}
