"use client";

import { t } from "@kinemate/words";
import { cn } from "cn";
import { Check, ChevronRight, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode, useRef, useState } from "react";
import { at } from "@/components/action-menu";
import { Keys } from "@/components/keys";
import { steadyRows } from "./menu-rows";
import type { ShortcutId } from "@/lib/shortcuts";
import { DropdownMenu, DropdownMenuContent, DropdownMenuDetail, DropdownMenuItem, DropdownMenuLinkItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubTrigger, noteClass } from "@/components/ui/dropdown-menu";

/**
 * One row of a menu on the stage: its icon and words, the key that does the same, and what it does, the page
 * it opens, or the smaller menu it opens beside it (`sub`, one level only). The rows of a smaller
 * menu can share one `onSub`, which hears the chosen row's `id`. A switch shows a tick while it is
 * on (`on`). `detail` is a word or two at its right, such as what is chosen now. `pointed` is what stands in the
 * place of its icon and detail while you point at it: what a click does. `note` is a quiet line over it, such as why it is off. `"line"` splits two groups.
 */
export type MenuEntry =
  | { label: string; icon?: LucideIcon; shortcut?: ShortcutId; keys?: string; onClick?: () => void; href?: string; sub?: MenuEntry[]; onSub?: (id: string) => void; id?: string; on?: boolean; detail?: string; pointed?: { icon: LucideIcon; detail: string }; note?: string; disabled?: boolean; /** What the guide knows it by. */ guide?: string }
  | "line";

/** Where a menu opens: at the pointer for a right-click, or under its "..." button. */
export type MenuAnchor = Element | { x: number; y: number };

/**
 * The menu of a part, a sub-assembly, a row of copies or the empty stage, open while `anchor` is
 * given. Its first line can name what it is about (`title`), as in 3D you can't always tell which
 * part you hit. Every row is something a card, a row or a key can do too, so the menu is never the
 * only way.
 *
 * The menu fades out after it closes, so it keeps the place and rows it was opened with until then:
 * an emptied menu would flash as a small box. While it is open its rows stay in place (`steadyRows`).
 */
export function PartMenu({ anchor, title, entries, onClose }: { anchor: MenuAnchor | null; title?: string; entries: MenuEntry[]; onClose: () => void }) {
  const [kept, setKept] = useState<{ anchor: MenuAnchor; title?: string; entries: MenuEntry[] }>();
  if (anchor !== null && kept?.anchor !== anchor) setKept({ anchor, title, entries });
  const open = anchor !== null;
  // As it opens, `kept` is still the last menu's here, but React draws again with the new one before anything shows.
  const shown = open ? { anchor, title, entries: kept ? steadyRows(kept.entries, entries) : entries } : kept;
  const place = shown?.anchor;
  const point = place !== undefined && !(place instanceof Element);
  return (
    <DropdownMenu open={open} onOpenChange={(next) => !next && onClose()}>
      <DropdownMenuContent
        anchor={place === undefined ? undefined : place instanceof Element ? place : at(place)}
        align={point ? "start" : "end"}
        sideOffset={point ? 2 : 4}
        aria-label={shown?.title ? t("model.menu.of", { part: shown.title }) : t("model.menu.name")}
        className="w-auto max-w-72 min-w-44"
      >
        {shown?.title && <p className={noteClass}>{shown.title}</p>}
        <Entries entries={shown?.entries ?? []} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The rows of a menu, and of the smaller menu a row opens. */
export function Entries({ entries, onSub }: { entries: MenuEntry[]; onSub?: (id: string) => void }) {
  return entries.map((entry, index) => {
    if (entry === "line") return <DropdownMenuSeparator key={`line-${index}`} />;
    const Icon = entry.icon;
    const Pointed = entry.pointed?.icon;
    const rests = Pointed && "group-data-highlighted/row:hidden";
    const name = (
      <>
        {Icon && <Icon aria-hidden className={rests} />}
        {Pointed && <Pointed aria-hidden className="hidden group-data-highlighted/row:block" />}
        <span className="truncate">{entry.label}</span>
      </>
    );
    const words = (
      <>
        {name}
        {(entry.shortcut || entry.keys) && <Keys id={entry.shortcut} keys={entry.keys} className="ml-auto pl-4 pointer-coarse:hidden" />}
        {entry.detail && <DropdownMenuDetail className={rests}>{entry.detail}</DropdownMenuDetail>}
        {entry.pointed && <DropdownMenuDetail className="hidden group-data-highlighted/row:block">{entry.pointed.detail}</DropdownMenuDetail>}
        {entry.on && <Check className={entry.detail ? undefined : entry.shortcut || entry.keys ? "pointer-coarse:ml-auto" : "ml-auto"} />}
      </>
    );
    if (entry.sub)
      return (
        <SmallerMenu key={entry.id ?? entry.label} entry={entry} rows={entry.sub}>
          {name}
        </SmallerMenu>
      );
    return entry.href ? (
      <DropdownMenuLinkItem key={entry.id ?? entry.label} render={<Link href={entry.href} />}>
        {words}
      </DropdownMenuLinkItem>
    ) : (
      <Fragment key={entry.id ?? entry.label}>
        {entry.note && <p className={noteClass}>{entry.note}</p>}
        <DropdownMenuItem data-guide={entry.guide} disabled={entry.disabled} onClick={entry.onClick ?? (() => entry.id !== undefined && onSub?.(entry.id))} className="group/row">
          {words}
        </DropdownMenuItem>
      </Fragment>
    );
  });
}

/** A row that opens a smaller menu with `rows` beside it. `children` is its icon and words. */
function SmallerMenu({ entry, rows, children }: { entry: Exclude<MenuEntry, "line">; rows: MenuEntry[]; children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  /**
   * The row gets the focus back, if the smaller menu still has it. A pick can take the whole menu away at once, such as
   * **New tour**, whose name field comes in its place. Then the row is gone too, and the focus must stay in the field: left
   * to itself, the library would give it to the button of the menu you opened before this one.
   */
  const back = () => {
    const focused = document.activeElement;
    return row.current && (focused === document.body || menu.current?.contains(focused)) ? row.current : false;
  };
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger ref={row} disabled={entry.disabled}>
        {children}
        {entry.detail && <DropdownMenuDetail>{entry.detail}</DropdownMenuDetail>}
        <ChevronRight className={cn("text-muted-foreground", !entry.detail && "ml-auto")} />
      </DropdownMenuSubTrigger>
      <DropdownMenuContent ref={menu} finalFocus={back} side="right" align="start" sideOffset={0} alignOffset={-4} className="w-auto min-w-36">
        <Entries entries={rows} onSub={entry.onSub} />
      </DropdownMenuContent>
    </DropdownMenuSub>
  );
}
