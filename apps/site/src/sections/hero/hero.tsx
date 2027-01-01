import { asScript } from "../../shared/as-script.ts";
import { AiMarks, AIS } from "../../shared/ai-marks.tsx";
import { FirstButtons } from "../../shared/download/download-buttons.tsx";
import { PlayIcon } from "../../shared/icons.tsx";
import { type In, inLanguage, type Language } from "../../shared/language/language.ts";
import { LOOKS } from "../../shared/look/look.ts";
import { Timeline } from "../../shared/timeline/timeline.tsx";
import { NARROW } from "../../shared/window.ts";
import { FILM, image, media } from "../../site.ts";
import { WORDS as FILM_WORDS } from "../film/words.ts";
import { Cinema } from "./cinema.tsx";
import { CELL, START } from "./cell.ts";
import { type Desk, DESKS } from "./layout.ts";
import { LATER, WORDS } from "./words.ts";
import "./hero.css";
import "./desk.css";
import "./screen.css";

type Words = In<typeof WORDS>;

/** The desk with the laptop, for a wide window and for a narrow one. The mat and the small things on it are layers of their own, because they are wider. */
const DeskPictures = ({ words }: { words: Words }) =>
  LOOKS.map((look) => (
    <div key={look} className={`desk-look on-${look}`}>
      <picture className="desk-layer">
        <source media={NARROW} srcSet={image(`hero/mat-phone-${look}.webp`)} />
        <img src={image(`hero/mat-wide-${look}.webp`)} loading="lazy" alt="" />
      </picture>
      <picture className="desk-layer desk-things">
        <img src={image(`hero/things-${look}.webp`)} loading="lazy" alt="" />
      </picture>
      <picture>
        <source
          media={NARROW}
          srcSet={`${image(`hero/desk-phone-${look}-780.avif`)} 780w, ${media(`hero/desk-phone-${look}-1170.avif`)} 1170w`}
          sizes="100vw"
          width={1170}
          height={1170}
        />
        <img
          srcSet={`${image(`hero/desk-wide-${look}-1440.avif`)} 1440w, ${media(`hero/desk-wide-${look}-2880.avif`)} 2880w`}
          sizes="max(992px, 151svh)"
          src={image(`hero/desk-wide-${look}-1440.avif`)}
          width={2880}
          height={1800}
          loading="lazy"
          fetchPriority="high"
          alt={words.picture}
        />
      </picture>
    </div>
  ));

type OfCell = { words: Words; language: Language };
const CellTimeline = ({ words: { machine, cycle, rows }, ...more }: OfCell & { hint?: string; glass?: boolean }) => (
  <Timeline of={CELL} rows={rows} now={START} name={machine} what={cycle} {...more} />
);

/** The app on the laptop's screen (layout.ts lays it there). */
const LaptopScreen = ({ words, language }: OfCell) => (
  <div className="screen">
    <div className="screen-stage" tabIndex={0} role="application" aria-label={words.turn} />
    <CellTimeline words={words} language={language} hint={words.hint} glass />
    <i className="screen-notch" />
  </div>
);
/** Where the key stands on the picture of the desk. It is in the page itself, so the key is there as soon as its picture is. */
const keyOn = ({ width, height, cap, hole, down: [right, down], key }: Desk, says: string) => {
  const boxOf = (box: typeof cap) =>
      Object.entries(box)
        .map((one) => one.join(":"))
        .join(";"),
    share = (way: number, of: string) => `${((way / parseFloat(of)) * 100).toFixed(3)}%`;
  return `.desk-key{${boxOf(cap)}}.desk-hole{clip-path:${hole}}.desk-cap{--down:${share(right, cap.width)},${share((down * width) / height, cap.height)}}.desk-hit{${boxOf(key)}}.desk-say{left:${says};top:${parseFloat(key.top) + parseFloat(key.height)}%}`;
};
const KEY = `${keyOn(DESKS.wide, `${parseFloat(DESKS.wide.key.left) + parseFloat(DESKS.wide.key.width) / 2}%`)}@media ${NARROW}{${keyOn(DESKS.phone, DESKS.phone.key.left)}}`;
/** A press before the page's own code is there is kept for it (key.ts). The second one takes the first back. */
function keepsPress() {
  const root = document.documentElement;
  document.querySelector(".desk-hit")!.addEventListener("click", () => "started" in root.dataset || root.toggleAttribute("data-pressed"));
}

/** The key beside it. Going down is one small picture of its cap that moves, over a picture of its block: the rim of the block hides the cap's foot. */
const DeskKey = ({ press, start }: { press: string; start: string }) => (
  <>
    <style dangerouslySetInnerHTML={{ __html: KEY }} />
    <div className="desk-key" aria-hidden>
      <div className="desk-block" />
      <div className="desk-hole">
        <div className="desk-cap" />
      </div>
    </div>
    <p className="desk-say" aria-hidden>
      <span>{press}</span>
    </p>
    <button className="desk-hit" type="button" aria-pressed={false} aria-label={start} />
    <script dangerouslySetInnerHTML={{ __html: asScript(keepsPress) }} />
  </>
);

/** The first view: what Kinemate is, and a machine that runs at the press of a key. As the page scrolls on, its laptop opens into the film. */
export function Hero({ language }: { language: Language }) {
  const words = inLanguage(language, WORDS),
    film = inLanguage(language, FILM_WORDS);
  return (
    <section className="first" id="top">
      <div className="first-pin hero">
        <div className="hero-words">
          <h1>
            {words.title[0]}
            <br />
            {words.title[1]}
            <span className="hero-word">{words.title[2]}</span>
          </h1>
          <p className="hero-text">{words.text}</p>
          <FirstButtons language={language} />
          <a className="hero-film" href={FILM.web}>
            <PlayIcon />
            {film.watch} <span>{FILM.long}</span>
          </a>
          <a className="hero-ais" href="#ai" aria-label={`${words.ais} ${AIS.map(({ name }) => name).join(", ")}`}>
            <span>{words.ais}</span>
            <AiMarks />
          </a>
        </div>
        <div className="desk">
          <div className="desk-pair">
            <DeskPictures words={words} />
          </div>
          <LaptopScreen words={words} language={language} />
          <DeskKey {...inLanguage(language, LATER)} />
        </div>
        <div className="hand">
          <p className="hand-hint" data-hint="">
            {words.hintLine}
          </p>
          <CellTimeline words={words} language={language} />
        </div>
        <Cinema words={film} />
      </div>
    </section>
  );
}
