import { inLanguage, type Language } from "../../shared/language/language.ts";
import { byWidth } from "../../shared/look/picture.tsx";
import { SceneNames } from "../../shared/scene/scene-head.tsx";
import { BigNumber } from "../../shared/section/number.tsx";
import { LookOf } from "./look-picture.tsx";
import { LookTabs } from "./tabs.tsx";
import { WORDS } from "./words.ts";
import "./look.css";

/** One machine in four looks. Pinned, the scroll flies the camera round it (look.ts). Narrower, the pictures stand under one another, and on a phone
    there is one picture with four names (tabs.ts). */
export function Look({ language }: { language: Language }) {
  const words = inLanguage(language, WORDS);
  return (
    <section className="scene look" id="look">
      <div className="scene-pin">
        <h2 className="sr">{words.name}</h2>
        <SceneNames label={words.name} steps={words.looks} />
        <div className="scene-stage">
          <div className="look-frame">
            {words.looks.map(({ id, title, text, picture }, i) => (
              <article key={id} className="look-one scene-plain">
                <h3 className="section-title">{title}</h3>
                <p className="section-text">{text}</p>
                <div className={id === "rays" ? "look-still" : "look-still faded"} data-on={i ? undefined : ""}>
                  <LookOf id={id} widths={byWidth(1600, 2880)} width={2880} height={1440} alt={picture} />
                </div>
              </article>
            ))}
            <div className="look-soft" />
          </div>
        </div>
        <BigNumber ways={[-0.16, 0.18]} shape={<b className="look-shape" />} />
        <LookTabs words={words} />
      </div>
    </section>
  );
}
