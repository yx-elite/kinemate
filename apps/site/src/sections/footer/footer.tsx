// The page's foot: who we are and where things are.
import { GitHubIcon, XIcon, YouTubeIcon } from "../../shared/icons.tsx";
import { Logo } from "../../shared/logo.tsx";
import { drawn } from "../../shared/language/drawn.tsx";
import { filled, inLanguage, type Language, pathIn } from "../../shared/language/language.ts";
import { COLUMNS } from "../../shared/navigation.ts";
import { Soon } from "../../shared/soon.tsx";
import { CC_BY, REPO, VERSION } from "../../site.ts";
import { WORDS } from "./words.ts";
import "./footer.css";

const PLACES = [
  { name: "GitHub", href: REPO, Icon: GitHubIcon },
  { name: "X", href: "https://x.com/kinemate3d", Icon: XIcon },
  { name: "YouTube", href: "https://www.youtube.com/@kinemate3d", Icon: YouTubeIcon },
];
const isFile = (href: string) => /\.(dmg|exe)$/.test(href);
export function Footer({ language }: { language: Language }) {
  const words = inLanguage(language, WORDS);
  return (
    <footer className="foot">
      <div className="foot-top">
        <div>
          <a className="brand" href={pathIn(language, "/")}>
            <Logo />
            Kinemate
          </a>
          <p>{words.text}</p>
        </div>
        <nav className="foot-ways" aria-label={words.ways}>
          {inLanguage(language, COLUMNS).map(({ title, ways }) => (
            <div key={title}>
              <h3>{title}</h3>
              <ul>
                {ways.map(({ words, href, soon }) => (
                  <li key={href}>
                    <a href={href} download={isFile(href) || undefined}>
                      {words}
                    </a>
                    {soon && <Soon words={soon} />}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
      <div className="foot-end">
        <p>{drawn(words.open, { version: VERSION, licence: <a href={CC_BY}>CC BY 4.0</a> })}</p>
        <ul className="foot-social">
          {PLACES.map(({ name, href, Icon }) => (
            <li key={name}>
              <a href={href} aria-label={filled(words.place, { name })}>
                <Icon />
              </a>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  );
}
