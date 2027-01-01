import { PlayIcon } from "../../shared/icons.tsx";
import { inLanguage, type Language } from "../../shared/language/language.ts";
import { byWidth, Picture } from "../../shared/look/picture.tsx";
import { FILM } from "../../site.ts";
import { WORDS } from "./words.ts";
import "./film.css";

/** The film in a section of its own, where the first view doesn't open into it. Every link to the film opens the player (player.ts). */
export function Film({ language }: { language: Language }) {
  const words = inLanguage(language, WORDS);
  return (
    <section className="film" id="film">
      <h2>{words.title}</h2>
      <a className="film-frame" href={FILM.web} data-grows="" aria-label={words.link}>
        <span className="film-picture">
          <Picture name="film/preview" widths={byWidth(1400, 2560)} sizes="(max-width: 760px) 100vw, min(1500px, 92vw)" width={2560} height={1440} />
        </span>
        <span className="film-play">
          <PlayIcon />
          {words.watch} <b>{FILM.long}</b>
        </span>
      </a>
    </section>
  );
}
