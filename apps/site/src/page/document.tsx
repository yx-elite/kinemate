// The frame of every page of the site but the docs: its fonts, its shared styles and its first scripts.
import { Geist } from "next/font/google";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { preload } from "react-dom";
import { ScrollBar } from "../sections/scroll-bar/scroll-bar.tsx";
import { ABOUT, inLanguage, type Language } from "../shared/language/language.ts";
import { FIRST_SCRIPT } from "./first-scripts.ts";
import { WORDS } from "./words.ts";
import "../shared/styles/all.css";
import "./fonts/titles.css";

/** Chinese is in the font that Macs, Windows or Linux have for it. Only its titles have a font of their own (fonts/titles.css). */
const text = Geist({ variable: "--font-sans", subsets: ["latin"], fallback: ["system-ui", "PingFang SC", "Microsoft YaHei", "Noto Sans SC", "sans-serif"] });
/** The logo's font, with only the letters of "Kinemate". */
const logo = localFont({ variable: "--font-logo", src: "./fonts/unbounded-kinemate.woff2", weight: "600", adjustFontFallback: false });

type Props = { language: Language; /** More fonts that the first view needs. */ fonts?: string[]; children: ReactNode };
export const Document = ({ language, fonts = [], children }: Props) => {
  for (const one of fonts) preload(one, { as: "font", type: "font/woff2", crossOrigin: "" });
  return (
    // The first script writes on <html> before React looks.
    <html lang={ABOUT[language].tag} data-theme="light" className={`${text.variable} ${logo.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: FIRST_SCRIPT }} />
      </head>
      <body>
        <a className="skip" href="#main">
          {inLanguage(language, WORDS.skip)}
        </a>
        {children}
        <ScrollBar />
      </body>
    </html>
  );
};
