"use client";

import type { SampleState } from "@kinemate/schema";
import { t } from "@kinemate/words";
import type { ComponentProps } from "react";
import { ProgressBar } from "@/components/progress-bar";
import { Button } from "@/components/ui/button";
import { fileSize } from "@/lib/file-size";
import type { LibraryNow, Stand } from "./use-library";

/** What stands beside a machine's button: how much there is to download, how far that is, or that it is here. */
function standWords(one: SampleState, stand: Stand) {
  const size = fileSize(one.size);
  if (stand === "opening") return t("library.state.opening");
  // All of it came: it is unpacked now.
  if (stand === "downloading") return (one.done ?? 0) >= one.size ? t("library.state.unpacking") : t("library.state.downloading", { done: fileSize(one.done ?? 0), size });
  return stand === "here" ? t("library.state.here") : stand === "update" ? t("library.state.update", { size }) : stand === "away" ? t("library.state.needsInternet") : size;
}

/** The one button of a machine. Its words follow how far it is: Download, Cancel, Open, or Update when a newer edition waits. */
export function LibraryButton({ library, one, ...props }: { library: LibraryNow; one: SampleState } & Pick<ComponentProps<typeof Button>, "variant" | "size" | "className">) {
  const stand = library.stand(one);
  const way = { download: library.download, away: library.download, update: library.download, downloading: library.cancel, here: library.open, opening: library.open }[stand];
  const words = { download: t("library.download"), away: t("library.download"), update: t("library.update"), downloading: t("common.cancel"), here: t("library.open"), opening: t("library.open") }[stand];
  return (
    <Button {...props} type="button" disabled={stand === "away" || stand === "opening"} aria-label={`${words}: ${one.name}`} onClick={() => void way(one)}>
      {words}
    </Button>
  );
}

/** What stands beside a machine's button, over a bar while it is on its way. The two are no higher than the button, so nothing moves as a download starts. */
export function LibraryStand({ library, one, children }: { library: LibraryNow; one: SampleState; /** Other words while nothing is on its way. */ children?: string }) {
  const stand = library.stand(one);
  const going = stand === "downloading" || stand === "opening";
  const words = standWords(one, stand);
  return (
    <span className="flex max-w-60 min-w-0 flex-1 flex-col gap-1 text-xs text-muted-foreground">
      <span className="truncate tabular-nums">{going ? words : (children ?? words)}</span>
      {going && <ProgressBar label={words} value={stand === "downloading" && (one.done ?? 0) < one.size ? (one.done ?? 0) / one.size : undefined} />}
    </span>
  );
}
