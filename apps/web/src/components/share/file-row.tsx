import type { SharedFile } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { File } from "lucide-react";
import type { ReactNode } from "react";
import { ErrorNote } from "@/components/error-note";
import { ProgressBar } from "@/components/progress-bar";
import { StatusDot } from "@/components/status-dot";
import { fileSize } from "@/lib/file-size";
import { isSafari } from "./is-safari";
import type { Made } from "./use-video";

/** Many mail programs refuse a bigger file: with the letter's own packing it gets a third bigger on its way. */
const MAIL_LIMIT = 18_000_000;

/** How big the file gets, and whether that is too big to send. */
export const FileSize = ({ bytes, measuring }: { bytes: number; measuring: boolean }) => (
  <span className={cn("transition-opacity", measuring && "opacity-50")}>{bytes > MAIL_LIMIT ? <StatusDot state="busy">{fileSize(bytes)} · {t("share.file.tooBig")}</StatusDot> : fileSize(bytes)}</span>
);

/** The file's name, which you can change, with its ending. Beside it `about` says what file it gets, or what is `wrong`. Optional `hint` stands cleanly beneath it. */
export function FileName({ name, ending, onName, about, wrong, hint }: { name: string; ending: string; onName: (name: string) => void; about: ReactNode; wrong: string | undefined; hint?: ReactNode }) {
  return (
    <div>
      <div className="flex min-h-8 items-center gap-x-3 max-sm:flex-wrap">
        <div className="field flex h-8 w-full shrink-0 items-center has-[input:focus-visible]:[box-shadow:var(--shadow-field-focus)] sm:w-64">
          <input aria-label={t("share.file.name")} value={name} onChange={(event) => onName(event.target.value)} autoComplete="off" spellCheck={false} className="h-full min-w-0 flex-1 bg-transparent pr-1 pl-3 text-base outline-none md:text-[13px]" />
          <span aria-hidden className="flex h-full shrink-0 items-center border-l px-2.5 text-[13px] text-muted-foreground">
            {ending}
          </span>
        </div>
        <div role="status" className="flex min-h-6 min-w-0 items-center text-xs text-muted-foreground tabular-nums">
          {wrong ? <ErrorNote className="text-xs">{wrong}</ErrorNote> : about}
        </div>
      </div>
      {!wrong && hint}
    </div>
  );
}

/** The row while the file is written. */
export const FileSaving = ({ name }: { name: string }) => (
  <div role="status" className="flex h-8 items-center gap-3 text-[13px]">
    <span className="max-w-64 truncate font-medium">{name}</span>
    <span className="meter min-w-0 flex-1 overflow-hidden">
      <ProgressBar label={t("share.file.writing")} />
    </span>
  </div>
);

/** The row while a video is made, picture by picture. */
export const FilmMaking = ({ made: { made, all, left }, rays }: { made: Made; rays?: boolean }) => (
  <div>
    <div className="flex h-8 items-center gap-3 text-[13px] tabular-nums">
      <span className="shrink-0 font-medium">{all ? t("share.video.frame", { made, all }) : t("share.video.gettingReady")}</span>
      <span className="meter min-w-0 flex-1 overflow-hidden">
        <ProgressBar label={t("share.video.recording")} value={all && made / all} />
      </span>
      <span className="shrink-0 text-xs text-muted-foreground">{left}</span>
    </div>
    {isSafari() ? (
      <p className="text-xs text-muted-foreground">{t("share.video.safari")}</p>
    ) : (
      rays && <p className="text-xs text-muted-foreground">{t("share.video.keepVisible")}</p>
    )}
  </div>
);

/** "Line 4.kinemate/exports": the last two folders say where. The whole path shows when you point at it. */
const endOf = (folder: string) => folder.split(/[\\/]/).slice(-2).join("/");

/** The saved file: its name, where it is and how big. */
export const FileSaved = ({ file: { file, folder, bytes } }: { file: SharedFile }) => (
  <div role="status" className="flex h-8 items-center gap-2 text-[13px]">
    <File aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    <span data-says={file} className="min-w-0 truncate font-medium">
      {file}
    </span>
    <code data-says={folder} className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground max-sm:hidden">
      {endOf(folder)}
    </code>
    <StatusDot state="ok" className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">
      {t("share.file.saved")} · {fileSize(bytes)}
    </StatusDot>
  </div>
);
