import { DEFAULT_SETTINGS } from "@kinemate/schema";
import { locale, t } from "@kinemate/words";
import { KinemateError, tryLoadSettings } from "@kinemate/workspace";
import type { Metadata } from "next";
import { Geist, Geist_Mono, Unbounded } from "next/font/google";
import { connection } from "next/server";
import { FreshOnBack } from "@/components/fresh-on-back";
import { InLanguage } from "@/components/in-language";
import { SavedChoices } from "@/components/saved-choices";
import { Says } from "@/components/says";
import { ShownTheme } from "@/components/settings/theme-picker";
import { WindowEdge } from "@/components/window-edge";
import "./globals.css";
import { makeIsOn } from "@/server/make-is-on";

// Geist has no Chinese. The computer's own font for the page's language writes it, such as Microsoft YaHei.
const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
  fallback: ["system-ui", "sans-serif"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const unbounded = Unbounded({
  variable: "--font-display",
  subsets: ["latin"],
});

export const generateMetadata = (): Metadata => ({ title: "Kinemate", description: t("home.description") });

// The saved theme and see-through go on <html> before the page is sent, so it never flashes the wrong
// look. A broken settings file must not stop the app from opening: Settings explains the problem.
async function savedLook() {
  await connection();
  const settings = await tryLoadSettings();
  return settings instanceof KinemateError ? DEFAULT_SETTINGS : settings;
}

// The desktop app says so on <html> before the first picture, so the room for its top row is there from the start.
const MARK_DESKTOP = "if(window.kinemateDesktop)document.documentElement.dataset.desktop=window.kinemateDesktop.platform";

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const { theme, seeThrough, floorGrid, counters, motionArrows, arrowSize, motionLabels, panels, textSize, share, video, models, pinned, askBeforeChange, spendingLimitUsd, spendingLimitOn, guide, suppliers, provider } = await savedLook();
  return (
    <html
      lang={locale()}
      data-make={makeIsOn() ? "" : undefined}
      data-theme={theme}
      data-solid={seeThrough ? undefined : ""}
      data-text={textSize}
      // The script below adds `data-desktop` before React looks.
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${unbounded.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <script dangerouslySetInnerHTML={{ __html: MARK_DESKTOP }} />
        <WindowEdge />
        <FreshOnBack />
        <InLanguage locale={locale()}>
          <SavedChoices saved={{ theme, seeThrough, floorGrid, counters, motionArrows, arrowSize, motionLabels, panels, textSize, share, video, models, pinned, askBeforeChange, spendingLimitUsd, spendingLimitOn, guide, suppliers }} provider={provider?.kind ?? null}>
            <ShownTheme />
            {children}
            <Says />
          </SavedChoices>
        </InLanguage>
      </body>
    </html>
  );
}
