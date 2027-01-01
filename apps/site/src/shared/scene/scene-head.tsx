import "./scene.css";

/** One step of a pinned scene: its name, and a line about it. */
export type Step = { title: string; text: string };

/** The head of a pinned scene whose names are short: they stand side by side, with the line of the chosen one under them. */
export function SceneNames({ label, steps }: { label: string; steps: readonly Step[] }) {
  return (
    <div className="scene-head">
      <div className="scene-words" role="group" aria-label={label}>
        {steps.map(({ title }) => (
          <button key={title} type="button">
            {title}
          </button>
        ))}
      </div>
      <div className="scene-line">
        <p className="scene-say">
          {steps.map(({ title, text }) => (
            <span key={title} data-words="">
              {text}
            </span>
          ))}
        </p>
        <div className="scene-marks" aria-hidden="true">
          {steps.map(({ title }) => (
            <i key={title} className="scene-mark" />
          ))}
        </div>
      </div>
    </div>
  );
}

/** The head of a pinned scene with long titles: one at a time, under a row of marks to press. */
export function SceneTitles({ label, steps }: { label: string; steps: readonly Step[] }) {
  return (
    <div className="scene-head scene-one">
      {steps.map(({ title, text }) => (
        <div key={title} className="scene-unit" data-words="">
          <h3 className="section-title">{title}</h3>
          <p className="section-text">{text}</p>
        </div>
      ))}
      <div className="scene-dots" role="group" aria-label={label}>
        {steps.map(({ title }) => (
          <button key={title} type="button" aria-label={title}>
            <i className="scene-mark" />
          </button>
        ))}
      </div>
    </div>
  );
}
