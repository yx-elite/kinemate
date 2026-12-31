"use client";

import { t } from "@kinemate/words";
import { Button, buttonVariants } from "@/components/ui/button";
import { restartToUpdate, useUpdateReady } from "@/lib/desktop";
import { RELEASES_URL } from "@/lib/links";

/** The way to a newer Kinemate, where only that one can go on: restarts into the update the desktop app has ready, else leads to the download page. */
export function UpdateButton({ size = "sm" }: { size?: "sm" | "default" }) {
  const { version, restarting } = useUpdateReady();
  if (version) {
    return (
      <Button variant="raised" size={size} disabled={restarting} onClick={() => void restartToUpdate()}>
        {t("shell.profile.restart")}
      </Button>
    );
  }
  return (
    <a href={RELEASES_URL} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "raised", size })}>
      <span>{t("builder.newer.update")}</span>
    </a>
  );
}
