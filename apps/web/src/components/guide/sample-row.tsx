"use client";

import { t } from "@kinemate/words";
import { ChevronRight } from "lucide-react";
import { ProgressBar } from "@/components/progress-bar";
import { fileSize } from "@/lib/file-size";
import { sampleWords } from "./guide-dialog";
import type { useSample } from "./use-sample";

/** The way to the sample machine for someone with no STEP file: its picture, how much there is to download, and then how far that is. */
export function SampleRow({ machine: { sample, offline, busy }, disabled, onClick }: { machine: ReturnType<typeof useSample>; disabled: boolean; onClick: () => void }) {
  const detail = busy ? sampleWords(sample, busy) : offline ? t("guide.sample.offline") : !sample || sample.here ? t("guide.sample.detailHere") : t("guide.sample.detail", { size: fileSize(sample.size) });
  return (
    <button type="button" disabled={disabled || !sample || busy !== undefined} onClick={onClick} className="item flex w-full items-center gap-3 p-2 text-left enabled:cursor-pointer">
      <span aria-hidden className="tile-picture size-12 shrink-0 bg-[url(/welcome/cell-light.webp)] bg-cover bg-center dark:bg-[url(/welcome/cell-dark.webp)]" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium">{t("guide.sample.try")}</span>
        <span className="truncate text-xs text-muted-foreground tabular-nums">{detail}</span>
        {busy && (
          <span className="mt-1 block">
            <ProgressBar label={detail} value={busy === "downloading" && sample ? (sample.done ?? 0) / sample.size : undefined} />
          </span>
        )}
      </span>
      {!busy && <ChevronRight aria-hidden size={16} className="shrink-0 text-muted-foreground" />}
    </button>
  );
}
