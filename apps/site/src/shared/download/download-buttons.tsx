// The download buttons. The page knows the computer before it draws (first-scripts.ts), so all are in the page and the styles show the one that fits.
import { DOWNLOADS, REPO } from "../../site.ts";
import { DownloadIcon, GitHubIcon, StarIcon } from "../icons.tsx";
import { filled, type In, inLanguage, type Language } from "../language/language.ts";
import { Soon } from "../soon.tsx";
import { WORDS } from "./words.ts";
import "./download-buttons.css";

/** Kinemate is a beta still. Once it isn't, take this line and its two uses away. */
const Beta = () => <Soon words="Beta" />;
type Words = In<typeof WORDS>;
type System = { name: string; about: "mac" | "windows"; file: string };
const MAC: System = { name: "Mac", about: "mac", file: DOWNLOADS.mac },
  WINDOWS: System = { name: "Windows", about: "windows", file: DOWNLOADS.windows };

/** The file for this computer. A very narrow window leaves out the name, so the buttons stay on one line. */
const ForThis = ({ system: { name, about, file }, words }: { system: System; words: Words }) => (
  <a className={`btn btn-primary for-${about}`} href={file} download>
    <DownloadIcon />
    <span>
      {words.download}
      <span className="for-long">{filled(words.forThis, { name })}</span>
    </span>
    <Beta />
  </a>
);
/** The quiet link under it, for the other computer. */
const Also = ({ on, system: { name, about, file }, words }: { on: System; system: System; words: Words }) => (
  <a className={`also for-${on.about}`} href={file} title={words[about]} download>
    {filled(words.alsoFor, { name })}
  </a>
);
const Get = ({ words, children }: { words: Words; children?: React.ReactNode }) => (
  <div className="get">
    <ForThis system={MAC} words={words} />
    <ForThis system={WINDOWS} words={words} />
    {children}
    <Also on={MAC} system={WINDOWS} words={words} />
    <Also on={WINDOWS} system={MAC} words={words} />
  </div>
);

/** In the first view. A phone's button leads to the end of the page, where both files are. */
export function FirstButtons({ language }: { language: Language }) {
  const words = inLanguage(language, WORDS);
  return (
    <div className="gets">
      <Get words={words}>
        <a className="btn btn-primary for-other" href="#download">
          <DownloadIcon />
          {words.download}
          <Beta />
        </a>
      </Get>
      <a className="btn btn-secondary" href={REPO}>
        <StarIcon className="star" />
        {words.star}
      </a>
    </div>
  );
}
/** At the end of the page. */
export function LastButtons({ language }: { language: Language }) {
  const words = inLanguage(language, WORDS);
  return (
    <div className="gets">
      <Get words={words} />
      {[MAC, WINDOWS].map(({ name, file }) => (
        <a key={name} className="btn btn-primary for-other" href={file} download>
          <DownloadIcon />
          {name}
          <Beta />
        </a>
      ))}
      <a className="btn btn-secondary" href={REPO}>
        <GitHubIcon />
        {words.view}
      </a>
    </div>
  );
}
