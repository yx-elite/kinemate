import { Fragment } from "react";
import { inLanguage, type Language } from "../../shared/language/language.ts";
import { WORDS } from "./words.ts";
import "./scale-band.css";

/** How many lines there are from one section to the next. */
export const EACH = 5;

/** A scale at the left of a wide window: a long line for each section, and short ones between them. It says where somebody is, and leads there (scale-band.ts). */
export function ScaleBand({ language }: { language: Language }) {
  const { name, sections } = inLanguage(language, WORDS);
  return (
    <nav className="band" aria-label={name}>
      {sections.map(({ id, name }, i) => (
        <Fragment key={id}>
          {i > 0 && Array.from({ length: EACH - 1 }, (_, n) => <i key={n} className="band-mark" />)}
          <a className="band-mark" href={`#${id}`} aria-label={name}>
            <i />
          </a>
        </Fragment>
      ))}
      <b className="band-name" aria-hidden />
      <i className="band-dot" />
    </nav>
  );
}
