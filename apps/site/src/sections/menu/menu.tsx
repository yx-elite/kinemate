// The menu: one glass panel for the three words of the top bar, and one list of the same for a phone (menu.ts moves them).
import type { CSSProperties } from "react";
import { inLanguage, type Language, type Place } from "../../shared/language/language.ts";
import { LanguageList } from "../../shared/language/language-list.tsx";
import { WORDS as LANGUAGE } from "../../shared/language/words.ts";
import { Soon } from "../../shared/soon.tsx";
import { type Card, type Group, MENU, type Way } from "../../shared/navigation.ts";
import { CloseIcon, MenuIcon } from "../../shared/icons.tsx";
import { LanguageMenu } from "./languages.tsx";
import { MenuPicture } from "./picture.tsx";
import { WORDS } from "./words.ts";
import "./menu.css";
import "./list.css";

/** The three words in the top bar. */
export const MenuWords = ({ language }: { language: Language }) => (
  <nav className="menu-words" aria-label={inLanguage(language, WORDS.name)}>
    {inLanguage(language, MENU).map(({ id, words }) => (
      <button key={id} type="button" aria-expanded="false" aria-controls={`menu-${id}`}>
        {words}
      </button>
    ))}
  </nav>
);
/** The button in their place in a narrow window. */
export const MenuTap = ({ language }: { language: Language }) => (
  <button
    className="menu-tap"
    type="button"
    aria-expanded="false"
    aria-controls="menu-list"
    aria-label={inLanguage(language, WORDS.name)}
    data-close={inLanguage(language, WORDS.close)}
  >
    <MenuIcon />
    <CloseIcon />
  </button>
);

/** Things in a menu come up one after the other, each in its turn. */
const turnOf = (at?: number) => (at === undefined ? undefined : ({ "--turn": at } as CSSProperties));
/** A way with its picture, its name and one line. The Library page shows its own three this way too. */
export const MenuCard = ({ card: { words, says, href, picture, soon }, big = false, at }: { card: Card; big?: boolean; at?: number }) => (
  <a className={`menu-card${big ? " menu-big" : ""}`} href={href} style={turnOf(at)}>
    <MenuPicture of={picture} />
    <span className="menu-text">
      <b>
        {words}
        {soon && <Soon words={soon} />}
      </b>
      <span>{says}</span>
    </span>
  </a>
);
const Part = ({ group: { id, words, big, cards, links } }: { group: Group }) => (
  <div className="menu-part" id={`menu-${id}`} role="group" aria-label={words}>
    <MenuCard card={big} big at={0} />
    <div className="menu-cards">
      {cards.map((card, i) => (
        <MenuCard key={card.href} card={card} at={1 + i} />
      ))}
    </div>
    <ul className="menu-links">
      {links.map(({ words, href }, i) => (
        <li key={href}>
          <a href={href} style={turnOf(1 + cards.length + i)}>
            {words}
          </a>
        </li>
      ))}
    </ul>
  </div>
);
const Row = ({ words, href, soon }: Way) => (
  <li>
    <a href={href}>
      {words}
      {soon && <Soon words={soon} />}
    </a>
  </li>
);
export function Menu(place: Place) {
  const { language } = place,
    menu = inLanguage(language, MENU);
  return (
    <>
      <i className="menu-scrim" aria-hidden />
      <div className="menu" hidden>
        <div className="menu-glass glass" aria-hidden />
        {menu.map((group) => (
          <Part key={group.id} group={group} />
        ))}
      </div>
      <LanguageMenu {...place} />
      <div className="menu-drop menu-list glass" id="menu-list" role="dialog" aria-label={inLanguage(language, WORDS.name)} hidden>
        <div className="menu-rows">
          <div className="menu-language">
            <h3 aria-hidden>{inLanguage(language, LANGUAGE.name)}</h3>
            <LanguageList {...place} />
          </div>
          {menu.map(({ id, words, big, cards, links }) => (
            <div key={id}>
              <h3>{words}</h3>
              <ul>
                {[big, ...cards, ...links].map((way) => (
                  <Row key={way.href} {...way} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
