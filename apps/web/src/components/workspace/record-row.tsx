import { type Person, shownName } from "@kinemate/schema";
import type { ReactNode } from "react";
import { cn } from "cn";
import { StatusDot } from "@/components/status-dot";
import { Tag } from "@/components/tag";

const WHEN = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

/** "Engineer A · 8 Dec 2026, 09:45": who made a record, and when. */
export const madeBy = (person: Person, at: string) => `${shownName(person)} · ${WHEN.format(new Date(at))}`;

/**
 * One revision or version in a list: its number chip, a title, a detail line, a live tag on the
 * newest, and an optional button. `below` is a line under it all, such as how far processing is.
 */
export function RecordRow({ id, title, detail, latest, action, below }: { id: string; title: string; detail: string; latest: boolean; action?: ReactNode; below?: ReactNode }) {
  const row = (
    <div className="flex items-center gap-3.5">
      <span className={cn("tag h-6 w-14 justify-center font-mono text-[11.5px] font-medium", latest ? "text-foreground" : "text-muted-foreground")}>{id}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium" title={title}>
          {title}
        </span>
        <span className="truncate text-xs text-muted-foreground">{detail}</span>
      </span>
      {latest && (
        <Tag className="h-5.5 gap-1.5 px-2 font-sans text-[11.5px] font-medium text-foreground">
          <StatusDot state="ok" className="gap-1.5">
            Latest
          </StatusDot>
        </Tag>
      )}
      {action}
    </div>
  );
  return (
    <li className="flex flex-col gap-1.5 px-4 py-3">
      {row}
      {below && <div className="pl-17.5">{below}</div>}
    </li>
  );
}
