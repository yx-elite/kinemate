// The small card "What leaves your computer": one short sentence a row.
import { CloseIcon, DownloadIcon, MicrophoneIcon, SafeIcon, SendIcon } from "../../shared/icons.tsx";
import { inLanguage, type Language } from "../../shared/language/language.ts";
import { WORDS } from "./words.ts";
import "./leaves.css";

const ROWS = [
  { Icon: SendIcon, says: "ai" },
  { Icon: MicrophoneIcon, says: "voice" },
  { Icon: DownloadIcon, says: "updates" },
] as const;
/** A link to `#leaves` opens it too (shared/scroll/links.ts). */
export const LeavesButton = ({ language }: { language: Language }) => (
  <button className="leaves-button" type="button" popoverTarget="leaves">
    {inLanguage(language, WORDS.title)}
  </button>
);
export function Leaves({ language }: { language: Language }) {
  const words = inLanguage(language, WORDS);
  return (
    <div className="leaves glass" id="leaves" popover="auto" role="dialog" aria-labelledby="leaves-title">
      <div className="leaves-top">
        <h3 id="leaves-title">{words.title}</h3>
        <button className="leaves-close" type="button" popoverTarget="leaves" popoverTargetAction="hide" aria-label={words.close}>
          <CloseIcon />
        </button>
      </div>
      <ul>
        <li>
          <i className="leaves-safe">
            <SafeIcon />
          </i>
          <span>{words.stays}</span>
        </li>
        {ROWS.map(({ Icon, says }) => (
          <li key={says}>
            <Icon />
            <span>{words[says]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
