// A page beside the home page: the bar, one section, and the foot.
import type { ReactNode } from "react";
import { Footer } from "../sections/footer/footer.tsx";
import { Menu } from "../sections/menu/menu.tsx";
import { TopBar } from "../sections/top-bar/top-bar.tsx";
import type { Place } from "../shared/language/language.ts";
import { LanguageLine } from "../shared/language/language-line.tsx";
import { Logo } from "../shared/logo.tsx";
import { StartSide } from "./start-side.tsx";
import "./side-page.css";

type Props = Place & { /** Whether it may offer the other language. */ line?: boolean; children: ReactNode };
export const SidePage = ({ line = true, children, ...place }: Props) => (
  <>
    <TopBar {...place}>
      <Logo />
      Kinemate
    </TopBar>
    {line && <LanguageLine {...place} />}
    <Menu {...place} />
    <main className="side-page" id="main">
      {children}
    </main>
    <Footer language={place.language} />
    <StartSide />
  </>
);
