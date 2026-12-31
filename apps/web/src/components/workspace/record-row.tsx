"use client";

import { type Person, shownName } from "@kinemate/schema";
import { dateText, t } from "@kinemate/words";
import Link from "next/link";
import { Fragment, type ReactNode, useState } from "react";
import { cn } from "cn";
import { Tag } from "@/components/tag";
import { Button, buttonVariants } from "@/components/ui/button";

/** "Engineer A · 8 Dec 2026, 09:45": who made a record, and when. */
export const madeBy = (person: Person, at: string) => `${shownName(person)} · ${dateText(at, { dateStyle: "medium", timeStyle: "short" })}`;

/** The number chip that starts a row. `waiting` is the faint one of a record that doesn't exist yet. */
function NumberChip({ id, tone }: { id: string; tone: "latest" | "older" | "waiting" }) {
  return <span className={cn("tag h-6 w-14 justify-center text-[11.5px] font-medium", tone === "latest" ? "text-foreground" : "text-muted-foreground", tone === "waiting" && "opacity-60")}>{id}</span>;
}

/**
 * One revision or version in a list: its number chip, a title, a detail line, a tinted tag on the
 * newest, and an optional button after it. `below` is a line under it all, such as how far processing is.
 * A `faint` title stands for one that isn't there, such as "No note". `now` adds the accent tag of
 * the record the module is just like now, and `inUse` a plain one for the STEP file the module is on while a newer one waits. A `bad` one can't be read: its detail says why, in full.
 */
export function RecordRow({ id, title, faint, bad, detail, latest, now, inUse, action, below }: { id: string; title: string; faint?: boolean; bad?: boolean; detail: string; latest: boolean; now?: boolean; inUse?: boolean; action?: ReactNode; below?: ReactNode }) {
  return (
    <li className="flex flex-col gap-1.5 px-4 py-3">
      <div className="flex items-center gap-3.5">
        <NumberChip id={id} tone={latest ? "latest" : "older"} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={cn("truncate text-sm", faint ? "text-muted-foreground" : "font-medium", bad && "text-bad")} data-says={faint ? undefined : title}>
            {title}
          </span>
          <span className={cn("text-xs text-muted-foreground", bad ? "break-words" : "truncate")} data-says={detail}>
            {detail}
          </span>
        </span>
        {/* The one tinted chip in the list, so the eye lands on the newest. No dot: status dots stay for status. */}
        {latest && (
          <Tag tone="soft" className="h-5 px-2 font-sans text-[11px] font-medium">
            {t("workspace.records.latest")}
          </Tag>
        )}
        {now && <CurrentTag />}
        {inUse && <Tag className="h-5 px-2 text-[11px] font-medium">{t("model.switch.inUse")}</Tag>}
        {action}
      </div>
      {below && <div className="pl-17.5 empty:hidden">{below}</div>}
    </li>
  );
}

/** The tag on the version the module is just like now: the accent, because it is the current one. */
export function CurrentTag() {
  return (
    <span data-says={t("versions.currentHint")} className="tag-accent h-5 px-2 font-sans text-[11px] font-medium">
      {t("versions.current")}
    </span>
  );
}

/** How many records a list shows before "Show all". */
const NEWEST = 4;

/**
 * The records of one kind, newest first. A long list shows its newest few, with a button for the
 * rest, so the page stays an overview. An empty list shows the row the first record will fill.
 * With `page`, the records have a page of their own: the button under the list leads there instead,
 * and shows under a short list too, with the page's own words.
 */
export function RecordList<Item extends { id: string }>({ label, items, row, empty, page }: { label: string; items: Item[] | undefined; row: (item: Item, latest: boolean) => ReactNode; empty: { id: string; title: string; detail: string }; page?: { href: string; label: string } }) {
  const [all, setAll] = useState(false);
  if (!items) return null;
  if (items.length === 0) {
    return (
      <div className="flex items-center gap-3.5 px-4 py-3">
        <NumberChip id={empty.id} tone="waiting" />
        <p className="flex min-w-0 flex-col">
          <span className="text-sm font-medium text-muted-foreground">{empty.title}</span>
          <span className="text-xs text-muted-foreground">{empty.detail}</span>
        </p>
      </div>
    );
  }
  const shown = all ? items : items.slice(0, NEWEST);
  return (
    <>
      <ul aria-label={label} className="divide-y divide-border/50">
        {shown.map((item, index) => (
          <Fragment key={item.id}>{row(item, index === 0)}</Fragment>
        ))}
      </ul>
      {(page || items.length > NEWEST) && (
        <div className="border-t border-border/50 px-1.5 py-1.5">
          {page ? (
            <Link href={page.href} className={buttonVariants({ variant: "quiet", size: "sm" })}>
              {items.length > NEWEST ? t("workspace.records.all", { all: items.length }) : page.label}
            </Link>
          ) : (
            <Button variant="quiet" size="sm" aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? t("workspace.records.fewer") : t("workspace.records.all", { all: items.length })}
            </Button>
          )}
        </div>
      )}
    </>
  );
}
