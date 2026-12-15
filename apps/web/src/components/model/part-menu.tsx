"use client";

import { Check, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLinkItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubTrigger } from "@/components/ui/dropdown-menu";

/**
 * One row of a menu on the stage: its words, the key that does the same, and what it does, the page
 * it opens, or the smaller menu it opens beside it (`sub`, one level only). The rows of a smaller
 * menu can share one `onSub`, which hears the chosen row's `id`. A switch shows a tick while it is
 * on (`on`). `"line"` splits two groups.
 */
export type MenuEntry =
  | { label: string; keys?: string; onClick?: () => void; href?: string; sub?: MenuEntry[]; onSub?: (id: string) => void; id?: string; on?: boolean; disabled?: boolean }
  | "line";

/** Where a menu opens: at the pointer for a right-click, or under its "..." button. */
export type MenuAnchor = Element | { x: number; y: number };

/** The place of a right-click, as a box with no size, for the menu to open at. */
const at = ({ x, y }: { x: number; y: number }) => ({ getBoundingClientRect: () => DOMRect.fromRect({ x, y, width: 0, height: 0 }) });

/**
 * The menu of a part, a sub-assembly, a row of copies or the empty stage, open while `anchor` is
 * given. Its first line can name what it is about (`title`), as in 3D you can't always tell which
 * part you hit. Every row is something a card, a row or a key can do too, so the menu is never the
 * only way.
 *
 * The menu fades out after it closes, so it keeps the place and rows it was opened with until then:
 * an emptied menu would flash as a small box.
 */
export function PartMenu({ anchor, title, entries, onClose }: { anchor: MenuAnchor | null; title?: string; entries: MenuEntry[]; onClose: () => void }) {
  const [kept, setKept] = useState<{ anchor: MenuAnchor; title?: string; entries: MenuEntry[] }>();
  if (anchor !== null && kept?.anchor !== anchor) setKept({ anchor, title, entries });
  const open = anchor !== null;
  const shown = open ? { anchor, title, entries } : kept;
  const place = shown?.anchor;
  const point = place !== undefined && !(place instanceof Element);
  return (
    <DropdownMenu open={open} onOpenChange={(next) => !next && onClose()}>
      <DropdownMenuContent
        anchor={place === undefined ? undefined : place instanceof Element ? place : at(place)}
        align={point ? "start" : "end"}
        sideOffset={point ? 2 : 4}
        aria-label={shown?.title ? `Menu of ${shown.title}` : "Part menu"}
        className="w-auto max-w-72 min-w-44"
      >
        {shown?.title && <p className="truncate px-2 pt-1 pb-1.5 text-xs text-muted-foreground">{shown.title}</p>}
        <Entries entries={shown?.entries ?? []} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The rows of a menu, and of the smaller menu a row opens. */
function Entries({ entries, onSub }: { entries: MenuEntry[]; onSub?: (id: string) => void }) {
  return entries.map((entry, index) => {
    if (entry === "line") return <DropdownMenuSeparator key={`line-${index}`} />;
    const words = (
      <>
        <span className="truncate">{entry.label}</span>
        {entry.keys && <kbd className="ml-auto pl-4 font-sans text-xs text-muted-foreground pointer-coarse:hidden">{entry.keys}</kbd>}
        {entry.on && <Check className={entry.keys ? "pointer-coarse:ml-auto" : "ml-auto"} />}
      </>
    );
    if (entry.sub)
      return (
        <DropdownMenuSub key={entry.label}>
          <DropdownMenuSubTrigger>
            <span className="truncate">{entry.label}</span>
            <ChevronRight className="ml-auto text-muted-foreground" />
          </DropdownMenuSubTrigger>
          <DropdownMenuContent side="right" align="start" sideOffset={0} alignOffset={-4} className="w-auto min-w-36">
            <Entries entries={entry.sub} onSub={entry.onSub} />
          </DropdownMenuContent>
        </DropdownMenuSub>
      );
    return entry.href ? (
      <DropdownMenuLinkItem key={entry.label} render={<Link href={entry.href} />}>
        {words}
      </DropdownMenuLinkItem>
    ) : (
      <DropdownMenuItem key={entry.label} disabled={entry.disabled} onClick={entry.onClick ?? (() => entry.id !== undefined && onSub?.(entry.id))}>
        {words}
      </DropdownMenuItem>
    );
  });
}
