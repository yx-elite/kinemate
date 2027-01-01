// The film as large as the window, after the zoom (zoom.ts). It shows only there: every other window gets the plain section (sections/film).
import { PlayIcon } from "../../shared/icons.tsx";
import type { In } from "../../shared/language/language.ts";
import { FILM, media } from "../../site.ts";
import type { WORDS } from "../film/words.ts";
import "./cinema.css";

export const Cinema = ({ words }: { words: In<typeof WORDS> }) => (
  <>
    <div className="cinema" aria-hidden>
      <i className="cinema-ground" />
      <img src={media("film/preview-2560.avif")} width={2560} height={1440} loading="lazy" decoding="async" alt="" />
      <video muted loop playsInline preload="none" tabIndex={-1} disableRemotePlayback />
    </div>
    <div className="cinema-foot">
      <h2>{words.title}</h2>
      <a className="btn btn-primary" href={FILM.web} aria-label={words.link}>
        <PlayIcon />
        {words.watch} <span>{FILM.long}</span>
      </a>
    </div>
  </>
);
