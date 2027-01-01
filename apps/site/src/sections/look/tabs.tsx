import type { In } from "../../shared/language/language.ts";
import { byWidth } from "../../shared/look/picture.tsx";
import { LookOf } from "./look-picture.tsx";
import type { WORDS } from "./words.ts";
import "./tabs.css";

const SIZE = { width: 1290, height: 1075 };

/** On a phone: one picture and four names under it, always in sight together (tabs.ts). */
export const LookTabs = ({ words }: { words: In<typeof WORDS> }) => (
  <div className="look-tabs">
    <p className="section-title look-tabs-title" aria-hidden>
      {words.title}
    </p>
    <div className="look-tabs-says">
      {words.looks.map(({ id, text }, i) => (
        <p key={id} id={`says-${id}`} className="section-text" data-on={i ? undefined : ""}>
          {text}
        </p>
      ))}
    </div>
    <div
      className="look-tabs-panel"
      id="look-panel"
      role="tabpanel"
      aria-labelledby={`tab-${words.looks[0].id}`}
      aria-describedby={`says-${words.looks[0].id}`}
      tabIndex={0}
    >
      {words.looks.map(({ id, picture }, i) => (
        <div key={id} className={id === "rays" ? "look-tabs-picture" : "look-tabs-picture faded"} data-on={i ? undefined : ""} aria-hidden={i > 0}>
          <LookOf id={`phone-${id}`} widths={byWidth(860, 1290)} alt={picture} {...SIZE} />
        </div>
      ))}
    </div>
    <div className="look-tabs-row raises" role="tablist" aria-label={words.tabs}>
      {words.looks.map(({ id, title }, i) => (
        <button key={id} type="button" role="tab" id={`tab-${id}`} aria-controls="look-panel" aria-selected={!i} tabIndex={i ? -1 : 0}>
          {title}
        </button>
      ))}
    </div>
  </div>
);
