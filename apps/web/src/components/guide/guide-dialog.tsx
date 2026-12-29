"use client";

import { t } from "@kinemate/words";
import { useRouter } from "next/navigation";
import { AppDialog, DialogHeading, FormFooter } from "@/components/app-dialog";
import { ErrorNote } from "@/components/error-note";
import { ProgressBar } from "@/components/progress-bar";
import { DialogBody, DialogSheet } from "@/components/ui/dialog";
import { fileSize } from "@/lib/file-size";
import { useStored, valueStore } from "@/lib/value-store";
import { useSample } from "./use-sample";

const dialogOpen = valueStore(false);

/** Opens the window that starts the guide, from your menu and the guide's own list. */
export const askToStartGuide = () => dialogOpen.put(true);

/** The window that starts the guide on a new copy of the sample machine. It stands once, in the app's shell. */
export function GuideDialog() {
  const open = useStored(dialogOpen, (now) => now);
  return (
    <AppDialog open={open} onOpenChange={dialogOpen.put}>
      {(close) => <StartGuide close={close} />}
    </AppDialog>
  );
}

function StartGuide({ close }: { close: () => void }) {
  const router = useRouter();
  const { sample, offline, busy, error, start } = useSample();
  const words = busy ? sampleWords(sample, busy) : offline ? t("guide.sample.offline") : sample && !sample.here ? t("guide.start.size", { size: fileSize(sample.size) }) : undefined;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void start((href) => {
          close();
          router.push(href);
        });
      }}
    >
      <DialogSheet>
        <DialogHeading title={t("guide.name")} />
        <DialogBody className="gap-2">
          <p className="text-sm text-pretty">{t("guide.start.text")}</p>
          {words && <p className="text-[13px] text-muted-foreground tabular-nums">{words}</p>}
          {busy && <ProgressBar label={words!} value={busy === "downloading" && sample ? (sample.done ?? 0) / sample.size : undefined} />}
          <ErrorNote>{error}</ErrorNote>
        </DialogBody>
      </DialogSheet>
      <FormFooter submitLabel={t("guide.start.submit")} disabled={!sample || busy !== undefined} />
    </form>
  );
}

/** What a sample on its way says: how much of it came, or that it opens. */
export const sampleWords = (sample: ReturnType<typeof useSample>["sample"], busy: "downloading" | "opening") =>
  busy === "opening" ? t("guide.sample.opening") : t("guide.sample.downloading", { done: fileSize(sample?.done ?? 0), size: fileSize(sample?.size ?? 0) });
