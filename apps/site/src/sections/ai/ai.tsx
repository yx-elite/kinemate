import { Fragment } from "react";
import { AIS } from "../../shared/ai-marks.tsx";
import { filled, type In, inLanguage, type Language } from "../../shared/language/language.ts";
import { type Board, BoardPicture, type KeyPlace, KeyCap, KeyRound } from "../../shared/key/press-key.tsx";
import { CalmSection } from "../../shared/section/calm-section.tsx";
import { BigNumber } from "../../shared/section/number.tsx";
import keys from "./keys.json";
import { ROW_WIDE } from "./row.ts";
import { SIGN_IN, WORDS } from "./words.ts";
import "./ai.css";

/** The name on each key, and the line about it: the name once more, and how it signs in. */
function keysIn(language: Language, { more, moreLine, named, gap }: In<typeof WORDS>) {
  return [
    ...AIS.map(({ id, name }) => ({ id: id as string, name, named: filled(named, { name }), how: gap + inLanguage(language, SIGN_IN[id]) })),
    { id: "", name: more, named: moreLine, how: "" },
  ];
}
type Key = ReturnType<typeof keysIn>[number];
type Name = keyof typeof keys;
/** One row of six keys, and two rows of three for a narrow window. */
const BOARDS: Record<Name, Board> = {
  row: { name: "ai/row", widths: [1600, 2880], sizes: (share) => `calc(${ROW_WIDE} * ${share.toFixed(4)})` },
  grid: { name: "ai/grid", widths: [800, 1200], sizes: (share) => `${(share * 100).toFixed(2)}vw` },
};

/** The dashed place of a logo that isn't there yet, on the blank cap of the last key. */
const Blank = ({ box, ring, plus }: (typeof keys)[Name]["blank"]) => (
  <svg className="ai-blank" viewBox={box} aria-hidden>
    <path d={ring} />
    <path d={plus} />
  </svg>
);
function Block({ of, label, names }: { of: Name; label: string; names: readonly Key[] }) {
  const { size, keys: places, blank } = keys[of],
    board = BOARDS[of],
    last = places.length - 1;
  return (
    <div className="ai-block press-board" data-block={of} role="radiogroup" aria-label={label} style={{ aspectRatio: size.join(" / ") }}>
      <BoardPicture board={board} />
      {places.map((place, i) => (
        <KeyRound key={i} board={board} of={`${i + 1}`} place={place} />
      ))}
      {places.map((place: KeyPlace, i) => (
        <KeyCap key={i} board={board} of={`${i + 1}`} place={place}>
          {i === last && <Blank {...blank} />}
        </KeyCap>
      ))}
      {places.map(({ lamp, hit, print }, i) => (
        <Fragment key={i}>
          <i className="ai-lamp" style={lamp} />
          <button
            className="ai-key"
            type="button"
            role="radio"
            aria-checked={i === 0}
            tabIndex={i ? -1 : 0}
            data-of={names[i].id}
            data-named={names[i].named}
            data-how={names[i].how}
            style={hit}
          >
            <span style={{ "--print": print }}>{names[i].name}</span>
          </button>
        </Fragment>
      ))}
    </div>
  );
}

/** "Works with the AI you have": a key for each AI program, and one of them is always the chosen one (ai.ts). */
export function Ai({ language }: { language: Language }) {
  const words = inLanguage(language, WORDS),
    names = keysIn(language, words);
  return (
    <CalmSection id="ai" name="ai" title={words.title} behind={<BigNumber ways={[-0.16, 0.055]} />} words={<p className="section-text">{words.text}</p>}>
      <div className="ai-stage">
        <Block of="row" label={words.keys} names={names} />
        <Block of="grid" label={words.keys} names={names} />
        <div className="ai-say" role="status">
          <p>
            <b>{names[0].named}</b>
            {names[0].how}
          </p>
        </div>
      </div>
    </CalmSection>
  );
}
