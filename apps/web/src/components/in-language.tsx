"use client";

import { locale as shownLocale, setLocale } from "@kinemate/words";
import { useRouter } from "next/navigation";
import { Fragment, type ReactNode, useEffect } from "react";

/**
 * Shows the whole app in the locale the page was sent in. A new one draws everything again, with no
 * reload: a text is read once when its screen is drawn, so no old text can stay.
 */
export function InLanguage({ locale, children }: { locale: string; children: ReactNode }) {
  setLocale(locale);
  useEffect(() => window.kinemateDesktop?.showsLanguage(locale), [locale]);
  return <Fragment key={locale}>{children}</Fragment>;
}

/**
 * On every page: notices when the helper sent it in another locale than this window shows, because the
 * language was changed in another window, and brings the whole window to it.
 */
export function KeepLanguage({ sent }: { sent: string }) {
  const router = useRouter();
  useEffect(() => {
    if (sent !== shownLocale()) router.refresh();
  }, [sent, router]);
  return null;
}
