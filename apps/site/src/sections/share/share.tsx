import { CloseIcon, FullScreenIcon, SmallScreenIcon } from "../../shared/icons.tsx";
import { type In, inLanguage, type Language } from "../../shared/language/language.ts";
import { byWidth, Picture } from "../../shared/look/picture.tsx";
import { Logo } from "../../shared/logo.tsx";
import { CalmSection } from "../../shared/section/calm-section.tsx";
import { BigNumber } from "../../shared/section/number.tsx";
import { WORDS } from "./words.ts";
import "./share.css";
import "./shots.css";

type Words = In<typeof WORDS>;

/** A browser window with the film of the tour in it. A button opens the real shared file in its place. */
const Browser = ({ words }: { words: Words }) => (
  <div className="share-window glass">
    <div className="share-top glass">
      <i />
      <i />
      <i />
      <span className="share-title">{words.machine}</span>
      <div className="share-acts">
        <button className="share-big" type="button" aria-label={words.fullScreen} hidden>
          <FullScreenIcon />
          <SmallScreenIcon />
          <span>{words.fullScreen}</span>
        </button>
        <button className="share-close" type="button" aria-label={words.closeFile} hidden>
          <CloseIcon />
          <span>{words.close}</span>
        </button>
      </div>
    </div>
    <div className="share-in">
      <div className="share-film">
        <Picture
          name="share/first"
          widths={byWidth(1600, 2400)}
          sizes="(max-width: 760px) 100vw, 60vw"
          width={2400}
          height={1500}
          decoding="async"
          alt={words.picture}
        />
      </div>
    </div>
  </div>
);
/** Three shots of a tour. They fly into one file, and the file into the browser (share.ts). */
const Shots = ({ words }: { words: Words }) =>
  words.shots.map((name, i) => (
    <figure key={name} className="share-shot glass glass-shut" aria-hidden>
      <Picture name={`share/shot-${i + 1}`} kind="webp" width={640} height={400} />
      <figcaption>
        <i>{i + 1}</i>
        {name}
      </figcaption>
    </figure>
  ));

export function Share({ language }: { language: Language }) {
  const words = inLanguage(language, WORDS);
  return (
    <CalmSection
      id="share"
      name="share"
      title={words.title}
      behind={<BigNumber ways={[-0.16, 0.055]} />}
      words={
        <>
          <p className="section-text">{words.text}</p>
          <div className="share-do">
            <button className="btn btn-primary share-open" type="button">
              <span>{words.open}</span>
            </button>
            <span className="share-note" role="status">
              {words.size}
            </span>
          </div>
        </>
      }
    >
      <div className="share-stage">
        <Browser words={words} />
        <Shots words={words} />
        <div className="share-file glass" aria-hidden>
          <Logo />
          <b>{words.machine}.html</b>
        </div>
      </div>
    </CalmSection>
  );
}
