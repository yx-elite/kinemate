import type { ReactNode } from "react";
import { WifiIcon } from "../../shared/icons.tsx";
import { ABOUT, filled, type In, inLanguage, type Language, LANGUAGES } from "../../shared/language/language.ts";
import { LookPicture } from "../../shared/look/picture.tsx";
import { CalmSection } from "../../shared/section/calm-section.tsx";
import { BigNumber } from "../../shared/section/number.tsx";
import { image } from "../../site.ts";
import { PAGES, WORDS } from "./words.ts";
import "./facts.css";
import "./offline.css";
import "./files.css";
import "./team.css";
import "./languages.css";

type Words = In<typeof WORDS>;

/** One fact: a small thing to use, its name and one line. */
const Fact = ({ of, words: { title, says }, children }: { of: string; words: { title: string; says: string }; children: ReactNode }) => (
  <li className="glass" data-fact={of}>
    <i className="fact-edge" aria-hidden />
    <div className="fact-stage" role="group" aria-label={title}>
      {children}
    </div>
    <h3>{title}</h3>
    <p className="fact-says">{says}</p>
  </li>
);
/** Some buttons of which one is chosen (choice.ts). */
const Choice = ({ name, label, children }: { name: string; label: string; children: ReactNode }) => (
  <div className={`fact-choice ${name}`} role="group" aria-label={label}>
    {children}
  </div>
);

/** The switch turns the internet off, and the scale of a cycle goes on. */
const Offline = ({ words }: { words: Words["offline"] }) => (
  <Fact of="offline" words={words}>
    <div className="fact-net">
      <button className="fact-switch" type="button" role="switch" aria-checked="false" aria-label={words.internet}>
        <i />
      </button>
      <WifiIcon />
    </div>
    <div className="fact-scale" role="slider" tabIndex={0} aria-label={words.playhead} aria-valuemin={0} aria-valuemax={100} aria-valuenow={40}>
      <u />
    </div>
  </Fact>
);
const Files = ({ words }: { words: Words["files"] }) => (
  <Fact of="files" words={words}>
    <div className="fact-machines" aria-hidden>
      <noscript>
        <LookPicture name={`facts/clay-${words.all[0].machine}`} kind="webp" widths={{ 400: 400 }} />
      </noscript>
    </div>
    <Choice name="fact-files" label={words.list}>
      {words.all.map(({ machine, name, about }, i) => (
        <button key={machine} type="button" aria-pressed={i === 0} aria-label={about} data-machine={machine}>
          {name}
        </button>
      ))}
    </Choice>
  </Fact>
);
const Team = ({ words }: { words: Words["team"] }) => (
  <Fact of="team" words={words}>
    <Choice name="fact-team" label={words.list}>
      {[1, 2, 3].map((n) => (
        <button key={n} type="button" aria-pressed={n === 1} aria-label={filled(words.person, { n })}>
          <img src={image(`facts/person-${n}.svg`)} width={56} height={56} loading="lazy" alt="" />
          <span>
            <em>{words.builds}</em>
            <em>{words.views}</em>
          </span>
        </button>
      ))}
    </Choice>
  </Fact>
);
const Languages = ({ words, language }: { words: Words["languages"]; language: Language }) => (
  <Fact of="languages" words={words}>
    <p className="fact-word" aria-hidden>
      {PAGES.flatMap((page, i) =>
        LANGUAGES.map((one) => (
          <b key={i + one} lang={ABOUT[one].tag} data-on={i === 0 && one === language ? "" : undefined}>
            {page[one]}
          </b>
        )),
      )}
    </p>
    <Choice name="fact-tongues raises" label={words.list}>
      {LANGUAGES.map((one) => (
        <button key={one} type="button" aria-pressed={one === language} lang={ABOUT[one].tag} aria-label={ABOUT[one].name}>
          {ABOUT[one].short}
        </button>
      ))}
    </Choice>
  </Fact>
);

/** Four facts, each a small thing to use. They play by themselves until somebody uses one (facts.ts). */
export function Facts({ language }: { language: Language }) {
  const words = inLanguage(language, WORDS);
  return (
    <CalmSection id="facts" name="facts" title={words.title} behind={<BigNumber ways={[-0.1, 0.055]} />}>
      <ul>
        <Offline words={words.offline} />
        <Files words={words.files} />
        <Team words={words.team} />
        <Languages words={words.languages} language={language} />
      </ul>
    </CalmSection>
  );
}
