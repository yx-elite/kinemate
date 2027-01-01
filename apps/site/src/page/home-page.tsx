import { Ai } from "../sections/ai/ai.tsx";
import { Compare } from "../sections/compare/compare.tsx";
import { Download } from "../sections/download/download.tsx";
import { Facts } from "../sections/facts/facts.tsx";
import { Film } from "../sections/film/film.tsx";
import { Footer } from "../sections/footer/footer.tsx";
import { Hero } from "../sections/hero/hero.tsx";
import { Leaves } from "../sections/leaves/leaves.tsx";
import { Look } from "../sections/look/look.tsx";
import { Menu } from "../sections/menu/menu.tsx";
import { Motion } from "../sections/motion/motion.tsx";
import { END, open, OUT } from "../sections/opening/opening.ts";
import { OpeningCover, OpeningLogo } from "../sections/opening/opening.tsx";
import { ScaleBand } from "../sections/scale-band/scale-band.tsx";
import { Share } from "../sections/share/share.tsx";
import { TopBar } from "../sections/top-bar/top-bar.tsx";
import { inLanguage, type Language } from "../shared/language/language.ts";
import { LanguageLine } from "../shared/language/language-line.tsx";
import { asScript } from "../shared/as-script.ts";
import { laterWords } from "./later-words.ts";
import { describe } from "./metadata.ts";
import { StartHome } from "./start-home.tsx";
import { HOME } from "./words.ts";

const PATH = "/";
export const describeHome = (language: Language) => describe({ ...inLanguage(language, HOME), language, path: PATH });

export function HomePage({ language }: { language: Language }) {
  const place = { language, path: PATH };
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: asScript(open, OUT, END) }} />
      <OpeningCover />
      <TopBar {...place}>
        <OpeningLogo />
      </TopBar>
      <LanguageLine {...place} />
      <Menu {...place} />
      <main id="main">
        <Hero language={language} />
        <Film language={language} />
        <Motion language={language} />
        <Ai language={language} />
        <Look language={language} />
        <Compare language={language} />
        <Share language={language} />
        <Facts language={language} />
        <Download language={language} />
      </main>
      <ScaleBand language={language} />
      <Footer language={language} />
      <Leaves language={language} />
      <StartHome words={laterWords(language)} />
    </>
  );
}
