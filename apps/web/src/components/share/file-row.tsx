import type { SharedFile } from "@kinemate/schema";
import { cn } from "cn";
import { File } from "lucide-react";
import { ErrorNote } from "@/components/error-note";
import { ProgressBar } from "@/components/progress-bar";
import { StatusDot } from "@/components/status-dot";
import { fileSize } from "@/lib/file-size";

/** Many mail programs refuse a bigger file: with the letter's own packing it gets a third bigger on its way. */
const MAIL_LIMIT = 18_000_000;

/** The file's name, which you can change, with its ending. Beside it its size, or what is wrong. */
export function FileName({ name, ending, onName, size, wrong }: { name: string; ending: string; onName: (name: string) => void; size: { bytes: number; measuring: boolean } | undefined; wrong: string | undefined }) {
  const big = size !== undefined && size.bytes > MAIL_LIMIT;
  return (
    <div className="flex min-h-10 items-center justify-between gap-x-4 max-sm:flex-col max-sm:items-start max-sm:pt-1">
      <div className="field flex h-8 w-full shrink-0 items-center has-[input:focus-visible]:[box-shadow:var(--shadow-field-focus)] sm:w-64">
        <input aria-label="File name" value={name} onChange={(event) => onName(event.target.value)} autoComplete="off" spellCheck={false} className="h-full min-w-0 flex-1 bg-transparent pr-1 pl-3 text-base outline-none md:text-[13px]" />
        <span aria-hidden className="flex h-full shrink-0 items-center border-l px-2.5 text-[13px] text-muted-foreground">
          {ending}
        </span>
      </div>
      <div role="status" className="flex min-h-6 min-w-0 items-center text-xs text-muted-foreground tabular-nums">
        {wrong ? (
          <ErrorNote className="text-xs">{wrong}</ErrorNote>
        ) : (
          size && (
            <span className={cn("transition-opacity", size.measuring && "opacity-50")}>
              {big ? <StatusDot state="busy">{fileSize(size.bytes)} · too big for most email</StatusDot> : fileSize(size.bytes)}
            </span>
          )
        )}
      </div>
    </div>
  );
}

/** The row while the file is written. */
export const FileSaving = ({ name }: { name: string }) => (
  <div role="status" className="flex h-10 items-center gap-3 text-[13px]">
    <span className="max-w-64 truncate font-medium">{name}</span>
    <span className="meter min-w-0 flex-1 overflow-hidden">
      <ProgressBar label="Writing the file" />
    </span>
  </div>
);

/** "Line 4.kinemate/exports": the last two folders say where. The whole path shows when you point at it. */
const endOf = (folder: string) => folder.split(/[\\/]/).slice(-2).join("/");

/** The saved file: its name, where it is and how big. */
export const FileSaved = ({ file: { file, folder, bytes } }: { file: SharedFile }) => (
  <div role="status" className="flex h-10 items-center gap-2 text-[13px]">
    <File aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    <span title={file} className="min-w-0 truncate font-medium">
      {file}
    </span>
    <code title={folder} className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground max-sm:hidden">
      {endOf(folder)}
    </code>
    <StatusDot state="ok" className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">
      Saved · {fileSize(bytes)}
    </StatusDot>
  </div>
);
