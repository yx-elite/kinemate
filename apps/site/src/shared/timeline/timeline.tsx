// The timeline of the app, for few rows and seen from far.
import type { CSSProperties, ReactNode } from "react";
import { filled, inLanguage, type Language } from "../language/language.ts";
import { WORDS } from "./words.ts";
import "./timeline.css";

/** One step of a row: from when, until when, and what it reaches. A step with no number has the words of its row. */
type Bar = readonly [from: number, to: number, reaches?: string];
export type Row = { id: string; hue: string; kind: string; bars: readonly Bar[]; unit?: string; at?: readonly number[] };
/** What a row is called, and what its steps do. */
type RowWords = { name: string; step?: string };
export type Cycle = { cycle: number; rate: number; rows: readonly Row[] };

const KINDS: Record<string, ReactNode> = {
  turn: <path d="M20 11a8 8 0 1 0-2.3 6.2M20 5v6h-6" />,
  belt: (
    <>
      <rect x="2.5" y="7.5" width="19" height="9" rx="4.5" />
      <path d="M7.5 12h.01M12 12h.01M16.5 12h.01" />
    </>
  ),
  slide: <path d="M4 12h16M15 7l5 5-5 5M4 6v12" />,
};
const Sign = ({ children }: { children: ReactNode }) => (
  <svg className="k-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

/** Play and Pause in one button. `data-plays` on something around it says which of the two shows. */
export const PlayButton = ({ name }: { name: string }) => (
  <button className="k-play btn btn-primary" type="button" data-play="" aria-label={name}>
    <svg className="k-go" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M7.5 5.2v13.6c0 .7.8 1.1 1.4.7l10.2-6.8c.5-.3.5-1.1 0-1.4L8.9 4.5c-.6-.4-1.4 0-1.4.7Z" />
    </svg>
    <svg className="k-rest" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="6.5" y="5" width="3.8" height="14" rx="1.1" />
      <rect x="13.7" y="5" width="3.8" height="14" rx="1.1" />
    </svg>
  </button>
);

/** The marks and numbers of a ruler that is `cycle` seconds long, with `marks` marks to a second. */
export const Marks = ({ cycle, marks = 1 }: { cycle: number; marks?: number }) => (
  <>
    {Array.from({ length: Math.floor(cycle * marks + 1e-6) + 1 }, (_, i) => (
      <i key={i} data-full={i % marks ? undefined : ""} style={{ left: share(i / marks, cycle) }} />
    ))}
    {Array.from({ length: Math.ceil(cycle) }, (_, second) => (
      <span key={second} style={{ left: share(second, cycle) }}>
        {second || "0 s"}
      </span>
    ))}
  </>
);
const share = (time: number, cycle: number) => `${((time / cycle) * 100).toFixed(2)}%`;
export const hueOf = (hue: string) => ({ "--hue": `var(--km-row-${hue})` }) as CSSProperties;

/** Words go on a bar that has room for them, as in the app. A lane is about 576 points long here, a letter about 8, and a Chinese sign 14. */
const fits = (part: number, words: string) => part * 576 > [...words].reduce((wide, sign) => wide + (sign > "\u2e80" ? 14 : 8.4), 14);

function Lane({ bars, step = "", cycle, now }: { bars: readonly Bar[]; step?: string; cycle: number; now: number }) {
  return (
    <div className="k-lane">
      {/* Between two steps a row waits. */}
      {bars.slice(1).map(([from], i) => {
        const [, end] = bars[i];
        return from - end > 0.15 && <u key={from} style={{ left: `calc(${share(end, cycle)} + 2px)`, width: `calc(${share(from - end, cycle)} - 6px)` }} />;
      })}
      {bars.map(([from, to, words = step]) => {
        const runs = from <= now && to > now;
        return (
          <i
            key={from}
            className="k-bar"
            style={{ left: share(from, cycle), width: `calc(${share(to - from, cycle)} - 2px)` }}
            data-from={from}
            data-to={to}
            data-done={to <= now ? "" : undefined}
            data-run={runs ? "" : undefined}
          >
            <b className="k-fill" style={runs ? { transform: `translateX(${(((now - from) / (to - from) - 1) * 100).toFixed(1)}%)` } : undefined} />
            {fits((to - from) / cycle, words) && <em>{words}</em>}
          </i>
        );
      })}
    </div>
  );
}

type Props = { language: Language; of: Cycle; /** The words of its rows, by their id. */ rows: Record<string, RowWords>; /** Where the playhead stands, in seconds. */ now: number; name: string; what: string; hint?: string; /** It lies over a machine. */ glass?: boolean };
export function Timeline({ language, of: { cycle, rate, rows }, rows: named, now, name, what, hint, glass }: Props) {
  const words = inLanguage(language, WORDS);
  return (
    <div className={`k-line${glass ? " glass" : ""}`} data-line="">
      <div className="k-top">
        <PlayButton name={words.play} />
        <button className="k-back" type="button" data-back="" aria-label={words.toStart}>
          <Sign>
            <path d="M6 5.5v13M18.5 6.6v10.8c0 .8-.9 1.2-1.5.8l-7.6-5.4c-.5-.4-.5-1.2 0-1.6L17 5.8c.6-.4 1.5 0 1.5.8Z" />
          </Sign>
        </button>
        <p className="k-name">
          <b>{name}</b>
          <span>{what}</span>
        </p>
        {hint && (
          <p className="k-hint" data-hint="" role="status">
            {hint}
          </p>
        )}
        <p className="k-cycle">
          {words.cycle} <b>{cycle.toFixed(1)} s</b>
        </p>
      </div>
      <div className="k-field">
        <div
          className="k-ruler"
          data-ruler=""
          role="slider"
          tabIndex={0}
          aria-label={words.ruler}
          aria-valuemin={0}
          aria-valuemax={cycle}
          aria-valuenow={now}
          aria-valuetext={filled(words.moment, { time: now })}
        >
          <Marks cycle={cycle} marks={5} />
        </div>
        {rows.map(({ id, hue, kind, bars, at, unit }) => (
          <div key={id} className="k-row" data-row={id} style={hueOf(hue)}>
            <button type="button" aria-label={filled(words.show, { name: named[id].name })} className="k-of">
              <Sign>{KINDS[kind]}</Sign>
              <span>{named[id].name}</span>
              {at && <small data-value="">{`${at[Math.round(now * rate)]}${unit}`}</small>}
            </button>
            <Lane bars={bars} step={named[id].step} cycle={cycle} now={now} />
          </div>
        ))}
        <div className="k-lanes">
          <div className="k-head" data-head="" style={{ left: share(now, cycle) }}>
            <b data-time="">{now.toFixed(1)}</b>
          </div>
        </div>
      </div>
    </div>
  );
}
