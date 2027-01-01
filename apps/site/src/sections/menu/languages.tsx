// The languages of the page: an icon in the top bar, and the small menu it opens (menu.ts). A narrow window has them in its list instead.
import { CheckIcon, LanguagesIcon } from "../../shared/icons.tsx";
import { inLanguage, type Language, type Place } from "../../shared/language/language.ts";
import { LanguageList } from "../../shared/language/language-list.tsx";
import { WORDS } from "../../shared/language/words.ts";
import "./languages.css";

export const LanguageTap = ({ language }: { language: Language }) => (
  <button className="top-button language-tap" type="button" aria-expanded="false" aria-controls="menu-languages" aria-label={inLanguage(language, WORDS.name)}>
    <LanguagesIcon />
  </button>
);
export const LanguageMenu = (place: Place) => (
  <div className="menu-drop language-menu glass" id="menu-languages" hidden>
    <LanguageList {...place} mark={<CheckIcon />} />
  </div>
);
