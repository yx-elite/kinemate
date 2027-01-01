import { CompareIcon } from "../../shared/icons.tsx";
import { filled, inLanguage, type Language } from "../../shared/language/language.ts";
import { byWidth, LookPicture } from "../../shared/look/picture.tsx";
import { CalmSection } from "../../shared/section/calm-section.tsx";
import { BigNumber } from "../../shared/section/number.tsx";
import { WORDS } from "./words.ts";
import "./compare.css";

const Revision = ({ name, alt }: { name: string; alt?: string }) => <LookPicture name={`compare/${name}`} widths={byWidth(1600, 2880)} sizes="100vw" width={2880} height={1440} alt={alt} />;
const MIDDLE = 50;

/** Two revisions of a machine in one picture. The line between them is yours to drag (compare.ts). */
export function Compare({ language }: { language: Language }) {
  const words = inLanguage(language, WORDS);
  return (
    <CalmSection
      id="compare"
      name="compare"
      title={words.title}
      words={
        <>
          <p className="section-text">{words.text}</p>
          <ul className="compare-count">
            {words.count.map(({ is, many, words }) => (
              <li key={is} data-is={is}>
                <b>{many}</b> {words}
              </li>
            ))}
          </ul>
        </>
      }
    >
      <div className="compare-frame">
        <BigNumber ways={[-0.05, -0.115]} />
        <div className="compare-new">
          <Revision name="new" alt={words.picture} />
        </div>
        <div className="compare-old" aria-hidden>
          <Revision name="old" />
        </div>
        <div className="compare-soft" />
        <span className="compare-tag" data-side="old">
          {words.old}
        </span>
        <span className="compare-tag" data-side="new">
          {words.new}
        </span>
        <div className="compare-line" role="slider" tabIndex={0} aria-label={words.line} aria-valuemin={0} aria-valuemax={100} aria-valuenow={MIDDLE} aria-valuetext={filled(words.share, { share: MIDDLE })}>
          <i>
            <CompareIcon />
          </i>
        </div>
      </div>
    </CalmSection>
  );
}
