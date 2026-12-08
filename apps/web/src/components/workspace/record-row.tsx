import { type Person, shownName } from "@kinemate/schema";
import type { ReactNode } from "react";
import { Tag } from "@/components/tag";

const WHEN = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

/** "Engineer A · 8 Dec 2026, 09:45": who made a record, and when. */
export const madeBy = (person: Person, at: string) => `${shownName(person)} · ${WHEN.format(new Date(at))}`;

/**
 * One revision or version in a list: its number, a title, a detail line, a tag on the newest, and an
 * optional button. `below` is a line under it all, such as how far processing is.
 */
export function RecordRow({ id, title, detail, latest, action, below }: { id: string; title: string; detail: string; latest: boolean; action?: ReactNode; below?: ReactNode }) {
  const row = (
    <div className="flex items-center gap-4">
      <span className="w-12 shrink-0 font-mono text-xs text-muted-foreground">{id}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium" title={title}>
          {title}
        </span>
        <span className="truncate text-xs text-muted-foreground">{detail}</span>
      </span>
      {latest && <Tag>Latest</Tag>}
      {action}
    </div>
  );
  return (
    <li className="flex flex-col gap-1.5 px-4 py-3">
      {row}
      {below && <div className="pl-16">{below}</div>}
    </li>
  );
}
