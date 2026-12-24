"use client";

import { t } from "@kinemate/words";
import { useLayoutEffect } from "react";
import { MissingCard } from "@/components/page/missing-card";
import { useDesktop } from "@/lib/desktop";

/** What stands in place of a page that fails for a reason Kinemate has no words for. The desktop app's row stays over it. */
export default function PageFailed({ retry }: { retry: () => void }) {
  const desktop = useDesktop();
  // Next.js draws a page that fails while it loads in the browser, where the script of the root layout doesn't run.
  useLayoutEffect(() => {
    if (desktop) document.documentElement.dataset.desktop = desktop.platform;
  }, [desktop]);
  return (
    <main className="relative flex-1">
      <MissingCard title={t("workspace.missing.page")} message={t("errors.crashed")} retry={retry} />
    </main>
  );
}
