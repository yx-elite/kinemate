import { GitHubIcon, LookIcon } from "../../shared/icons.tsx";
import { inLanguage, pathIn, type Place } from "../../shared/language/language.ts";
import { REPO } from "../../site.ts";
import { LanguageTap } from "../menu/languages.tsx";
import { MenuTap, MenuWords } from "../menu/menu.tsx";
import { WORDS } from "./words.ts";
import "./top-bar.css";

/** The bar over every page. `children` is the logo with the name: the home page's builds itself once (sections/opening). */
export function TopBar({ language, children }: Pick<Place, "language"> & { children: React.ReactNode }) {
  const words = inLanguage(language, WORDS);
  return (
    <header className="top">
      <a className="brand" href={pathIn(language, "/")} aria-label="Kinemate">
        {children}
      </a>
      <MenuWords language={language} />
      <LanguageTap language={language} />
      <button className="top-button" type="button" data-theme-switch aria-label={words.look}>
        <LookIcon />
      </button>
      <a className="top-button top-github" href={REPO} aria-label={words.github}>
        <GitHubIcon />
      </a>
      <a className="tap" href={pathIn(language, "/#download")}>
        <span className="btn btn-secondary btn-slim">{words.download}</span>
      </a>
      <MenuTap language={language} />
    </header>
  );
}
