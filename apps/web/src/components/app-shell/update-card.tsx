"use client";

import { t } from "@kinemate/words";
import { ArrowDownToLine, ArrowUpRight } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { restartToUpdate, useUpdateReady } from "@/lib/desktop";
import { GLIDE } from "@/lib/glide";
import { whatsNewUrl } from "@/lib/links";

/**
 * At the foot of the open sidebar, above the AI: a new version is downloaded, and Restart
 * installs it, and a link says what is new in it. Only the desktop app shows it. A version that comes while you work rises in once.
 * While the sidebar is shut, the dot on your face says the same.
 */
export function UpdateCard() {
  const { version, arrived, restarting } = useUpdateReady();
  if (!version) return null;
  return <Card version={version} arrived={arrived} restarting={restarting} />;
}

/** The notice rose in already, so a card drawn again, such as in the phone's drawer, is simply there. */
let risen = false;

function Card({ version, arrived, restarting }: { version: string; arrived: boolean; restarting: boolean }) {
  const [rises] = useState(arrived && !risen);
  useEffect(() => {
    risen = true;
  }, []);
  return (
    <section
      aria-label={t("shell.update.title")}
      className={cn("panel-card mb-2 flex shrink-0 items-start gap-2 p-2.5", rises && cn("transition-[translate,opacity] starting:translate-y-2 starting:opacity-0", GLIDE))}
    >
      <span className="tile-lg">
        <ArrowDownToLine aria-hidden size={18} />
      </span>
      {/* In a sidebar too narrow for both, Restart goes under the words. */}
      <div className="flex min-w-0 flex-1 flex-wrap items-start gap-x-2 gap-y-1">
        <div className="flex max-w-full min-w-0 flex-auto flex-col items-start leading-[18px]">
          <span className="max-w-full truncate text-[13px] font-medium">{t("shell.update.title")}</span>
          <span className="max-w-full truncate text-xs text-muted-foreground">Kinemate {version}</span>
          {/* A small line that is easy to hit: it takes clicks from 4 px above it to 8 px below. */}
          <a
            href={whatsNewUrl(version)}
            target="_blank"
            rel="noreferrer"
            className="link relative mt-0.5 inline-flex items-center gap-0.5 text-(length:--fs-note) leading-4 after:absolute after:-inset-x-2 after:-top-1 after:-bottom-2"
          >
            {t("common.whatsNew")}
            <ArrowUpRight aria-hidden className="size-3" />
          </a>
        </div>
        <Button variant="raised" size="sm" className="mt-1" disabled={restarting} onClick={() => void restartToUpdate()}>
          {t("shell.update.restart")}
        </Button>
      </div>
    </section>
  );
}
