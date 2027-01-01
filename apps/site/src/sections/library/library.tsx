// The Library page: three whole machines as STEP files, and what will come beside them.
import { DownloadIcon } from "../../shared/icons.tsx";
import { drawn } from "../../shared/language/drawn.tsx";
import { filled, type In, inLanguage, type Language } from "../../shared/language/language.ts";
import { LookPicture } from "../../shared/look/picture.tsx";
import { LIBRARY, SUGGEST } from "../../shared/navigation.ts";
import { CC_BY } from "../../site.ts";
import { MenuCard } from "../menu/menu.tsx";
import { type Machine, MACHINES, pageOf, stepOf } from "./machines.ts";
import { WORDS } from "./words.ts";
import "./library.css";

const Tile = ({ machine, words }: { machine: In<Machine>; words: In<typeof WORDS> }) => {
  const { id, name, says, alt, parts, step, other } = machine,
    facts = { parts, size: step.size, licence: "CC BY 4.0" };
  return (
    <li className="library-tile">
      <div className="library-picture framed">
        <LookPicture name={`library/${id}`} width={1280} height={800} alt={alt} />
      </div>
      <div className="library-words">
        <h2>{name}</h2>
        <p>{says}</p>
        <dl>
          {(["parts", "size", "licence"] as const).map((what) => (
            <div key={what}>
              <dt>{words.facts[what]}</dt>
              <dd>{facts[what]}</dd>
            </div>
          ))}
        </dl>
        {other && (
          <p className="library-other">
            <a href={stepOf(machine, other)} download>
              {other.words}
            </a>{" "}
            ({other.size})
          </p>
        )}
        <div className="library-buttons">
          <a className="btn btn-primary" href={stepOf(machine, step)} aria-label={filled(words.downloadOf, { name })} download>
            <DownloadIcon />
            {words.download}
          </a>
          <a className="btn btn-secondary" href={pageOf(machine)} aria-label={filled(words.pageOf, { name })}>
            {words.page}
          </a>
        </div>
      </div>
    </li>
  );
};
export function Library({ language }: { language: Language }) {
  const words = inLanguage(language, WORDS),
    suggest = inLanguage(language, SUGGEST);
  return (
    <section className="library" id="top">
      <h1 className="section-title">{words.title}</h1>
      <p className="section-text">{words.text}</p>
      <ul className="library-tiles">
        {inLanguage(language, MACHINES).map((machine) => (
          <Tile key={machine.id} machine={machine} words={words} />
        ))}
      </ul>
      <ul className="library-next" aria-label={words.next}>
        {inLanguage(language, LIBRARY.cards).map((card) => (
          <li key={card.href}>
            <MenuCard card={card} />
          </li>
        ))}
      </ul>
      <p className="library-terms">
        {drawn(words.terms, { licence: <a href={CC_BY}>CC BY 4.0</a>, suggest: <a href={suggest.href}>{suggest.words}</a> })}
      </p>
    </section>
  );
}
