import { TickIcon } from "../../shared/icons.tsx";
import { filled, type In, inLanguage, type Language } from "../../shared/language/language.ts";
import { byWidth, LookPicture } from "../../shared/look/picture.tsx";
import { SceneTitles } from "../../shared/scene/scene-head.tsx";
import { BigNumber } from "../../shared/section/number.tsx";
import { hueOf, Marks, PlayButton } from "../../shared/timeline/timeline.tsx";
import { WORDS as TIMELINE } from "../../shared/timeline/words.ts";
import { barWith, cycleWith, cyclesPerHour, inSeconds, onRuler, ROWS, RULER, STEP } from "./cycle.ts";
import { LATER, WORDS } from "./words.ts";
import "./motion.css";
import "./panel.css";

type Words = In<typeof WORDS & typeof LATER>;
const SIZE = { width: 2400, height: 1920 },
  /** The pictures of the three steps where they stand under one another. */
  PLAIN = ["motion/colours", "motion/half", "motion/start"];
const Plain = ({ words }: { words: Words }) => (
  <div className="motion-plain">
    {words.steps.map(({ title, text, picture }, i) => (
      <article key={title} className="scene-plain">
        <h3 className="section-title">{title}</h3>
        <p className="section-text">{text}</p>
        <div className="motion-picture faded">
          <LookPicture name={PLAIN[i]} widths={byWidth(1200, 2400)} sizes="100vw" alt={picture} {...SIZE} />
        </div>
      </article>
    ))}
  </div>
);

/** The machine in layers (layers.ts): grey, each moving part in its row's colour, each part as it is, and the whole machine at two moments. */
const Machine = () => (
  <div className="motion-machine">
    <LookPicture name="motion/grey" {...SIZE} />
    {ROWS.map(({ id, place: [left, top, width, height] }) => {
      const style = { left: `${left * 100}%`, top: `${top * 100}%`, width: `${width * 100}%`, height: `${height * 100}%` };
      return ["colour", "own"].map((kind) => (
        <div key={`${id} ${kind}`} className="motion-layer motion-part" data-part={id} data-kind={kind} style={style}>
          <LookPicture name={`motion/part-${id}-${kind}`} kind="webp" />
        </div>
      ));
    })}
    <div className="motion-layer" data-layer="middle">
      <LookPicture name="motion/middle" {...SIZE} />
    </div>
    <div className="motion-layer" data-layer="start">
      <LookPicture name="motion/start" widths={{ 2400: 2400 }} {...SIZE} />
    </div>
  </div>
);

/** The timeline, which fills bit by bit (panel.ts). */
const Panel = ({ words, play }: { words: Words; play: string }) => (
  <div className="motion-panel glass k-line">
    <div className="k-top">
      <PlayButton name={play} />
      <p className="motion-count" role="status">
        {words.looking}
      </p>
      <p className="motion-total">
        {words.time} <b>{inSeconds(cycleWith(STEP.first))}</b>
        <span>{filled(words.hourly, { cycles: cyclesPerHour(STEP.first) })}</span>
      </p>
    </div>
    <div className="k-field">
      <div className="k-ruler">
        <Marks cycle={RULER} />
      </div>
      {ROWS.map(({ id, kind, far, hue, bars }) => (
        <div key={id} className="k-row motion-row" style={hueOf(hue)}>
          <div className="k-of">
            <i className="motion-dot" />
            {words.rows[id]}
          </div>
          <div className="motion-what">
            {filled(words.does[kind], { far })}
            <i className="motion-tick">
              <TickIcon />
            </i>
          </div>
          <div className="k-lane">
            {bars.map((bar) => {
              const { from, to } = barWith(bar, STEP.first),
                style = { left: onRuler(from), width: `calc(${onRuler(to - from)} - 2px)` };
              if (bar[2] !== "own")
                return (
                  <div key={from} className="k-bar" style={style}>
                    <span className="k-fill" />
                  </div>
                );
              return (
                <div
                  key={from}
                  className="k-bar motion-bar"
                  style={style}
                  role="slider"
                  tabIndex={0}
                  aria-label={words.bar}
                  aria-valuemin={STEP.least}
                  aria-valuemax={STEP.most}
                  aria-valuenow={STEP.first}
                >
                  <div className="motion-in">
                    <span className="k-fill" />
                  </div>
                  <em>{inSeconds(STEP.first)}</em>
                  <i className="motion-grip" />
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <div className="k-lanes">
        <div className="k-head" style={{ left: 0 }} />
      </div>
    </div>
  </div>
);

/** From a machine that stands still to one that runs (motion.ts). Without a pinned scene its three steps are pictures under one another. */
export function Motion({ language }: { language: Language }) {
  const words = inLanguage(language, { ...WORDS, ...LATER });
  return (
    <section className="scene motion" id="motion">
      <div className="scene-pin">
        <h2 className="sr">{words.name}</h2>
        <Plain words={words} />
        <SceneTitles label={words.name} steps={words.steps} />
        <div className="scene-stage motion-stage">
          <Machine />
          <BigNumber ways={[-0.66, -0.24]} shape={<b className="motion-shape" />} />
          <Panel words={words} play={inLanguage(language, TIMELINE.play)} />
          <p className="motion-hint" role="status">
            {words.drag}
          </p>
        </div>
      </div>
    </section>
  );
}
