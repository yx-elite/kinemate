import { LastButtons } from "../../shared/download/download-buttons.tsx";
import { inLanguage, type Language } from "../../shared/language/language.ts";
import { type Board, BoardPicture, KeyCap, KeyRound } from "../../shared/key/press-key.tsx";
import { CalmSection } from "../../shared/section/calm-section.tsx";
import { BigNumber } from "../../shared/section/number.tsx";
import { LeavesButton } from "../leaves/leaves.tsx";
import key from "./key.json";
import { KEY_WIDE } from "./wide.ts";
import { WORDS } from "./words.ts";
import "./download.css";

const { size, place, logo } = key;
const BOARD: Board = {
  name: "download/key",
  widths: [1400, 2560],
  sizes: (share) => `(max-width: 760px) calc(${KEY_WIDE.phone} * ${share.toFixed(4)}), calc(${KEY_WIDE.window} * ${share.toFixed(4)})`,
};

/** Our logo as it lies in the dish of the cap. It draws itself through a mask as wide as its curve (download.ts). */
const KeyLogo = () => (
  <svg className="download-logo" viewBox={logo.box} aria-hidden>
    <defs>
      <mask id="download-draws" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
        <path className="download-draws" pathLength={100} d={logo.along} />
      </mask>
    </defs>
    <path className="download-live" d={logo.handles} />
    <path mask="url(#download-draws)" d={logo.curve} />
    <path d={logo.start} />
    <path className="download-hole" d={logo.startHole} />
    <g className="download-pops" style={{ transformOrigin: logo.endMiddle }}>
      <path className="download-live" d={logo.end} />
      <path className="download-hole" d={logo.endHole} />
    </g>
  </svg>
);

/** The end of the page: the downloads, and one big key that can be pressed. */
export function Download({ language }: { language: Language }) {
  const words = inLanguage(language, WORDS);
  return (
    <CalmSection
      id="download"
      name="download"
      title={words.title}
      behind={<BigNumber ways={[-0.16, 0]} />}
      words={
        <>
          <LastButtons language={language} />
          <p className="download-stays">
            {words.stays} <LeavesButton language={language} />
          </p>
        </>
      }
    >
      <div className="download-key press-board" style={{ aspectRatio: size.join(" / ") }}>
        <BoardPicture board={BOARD} />
        <KeyRound board={BOARD} of="cap" place={place} />
        <KeyCap board={BOARD} of="cap" place={place}>
          <KeyLogo />
        </KeyCap>
        <button className="download-hit" type="button" aria-label={words.key} style={place.cap} />
      </div>
    </CalmSection>
  );
}
