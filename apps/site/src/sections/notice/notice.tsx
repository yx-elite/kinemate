// One calm page that says one thing, with a picture and a way on: for what isn't there yet, and for an address that leads nowhere.
import type { ReactNode } from "react";
import { ABOUT, type In, inLanguage, type Language } from "../../shared/language/language.ts";
import { LookPicture } from "../../shared/look/picture.tsx";
import { Soon } from "../../shared/soon.tsx";
import type { NoticeWords } from "./notices.ts";
import "./notice.css";

export const Notice = ({ of: { chip, title, says, picture, button }, children }: { of: In<NoticeWords>; children?: ReactNode }) => (
  <section className="notice" id="top">
    <div className="notice-words">
      <Soon words={chip} />
      <h1>{title}</h1>
      <p>{says}</p>
      <a className="btn btn-primary" href={button.href}>
        {button.words}
      </a>
      {children}
    </div>
    <div className="notice-picture" aria-hidden>
      <LookPicture {...picture} sizes="(max-width: 760px), (max-aspect-ratio: 1/1) 100vw, 60vw" />
    </div>
  </section>
);
/** The same, smaller, in the other language. */
export function AlsoIn({ language, of }: { language: Language; of: NoticeWords }) {
  const { title, says, button } = inLanguage(language, of);
  return (
    <div className="notice-also" lang={ABOUT[language].tag}>
      <h2>{title}</h2>
      <p>{says}</p>
      <a href={button.href} hrefLang={ABOUT[language].tag}>
        {button.words}
      </a>
    </div>
  );
}
