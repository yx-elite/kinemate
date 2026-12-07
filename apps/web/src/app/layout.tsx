import { DEFAULT_SETTINGS } from "@kinemate/schema";
import { KinemateError, tryLoadSettings } from "@kinemate/workspace";
import type { Metadata } from "next";
import { Geist, Geist_Mono, Unbounded } from "next/font/google";
import { connection } from "next/server";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const unbounded = Unbounded({
  variable: "--font-display",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Kinemate",
  description: "AI-assisted machine animation for STEP files.",
};

// The saved theme goes on <html> before the page is sent, so it never flashes the wrong colours.
// A broken settings file must not stop the app from opening: Settings explains the problem.
async function savedTheme() {
  await connection();
  const settings = await tryLoadSettings();
  return settings instanceof KinemateError ? DEFAULT_SETTINGS.theme : settings.theme;
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme={await savedTheme()}
      className={`${geistSans.variable} ${geistMono.variable} ${unbounded.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
