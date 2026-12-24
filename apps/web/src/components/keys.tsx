"use client";

import { cn } from "cn";
import { ArrowBigUp, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronUp, Command, CornerDownLeft, Delete, type LucideIcon, Option } from "lucide-react";
import { Fragment } from "react";
import { keyParts, keysOf, keyText, type ShortcutId, useMac } from "@/lib/shortcuts";

/**
 * A sign is drawn, never taken from a font: a font's ⌃ is a small caret and its ⌘ is another size.
 * A drawn sign is one letter high and stands on the letters' own line, moved down a little so its
 * middle is the middle of a capital.
 */
const DRAWN: Record<string, LucideIcon> = { mod: Command, shift: ArrowBigUp, alt: Option, ctrl: ChevronUp, enter: CornerDownLeft, del: Delete, left: ArrowLeft, right: ArrowRight, up: ArrowUp, down: ArrowDown };

/**
 * The keys of a shortcut, as plain muted signs with no box, wherever they show: a tooltip, a menu
 * row, a sentence or the shortcuts panel. Give the shortcut's `id` from `lib/shortcuts.ts`, or
 * written `keys` for one that is not a shortcut of its own, such as "shift+3" for the third saved
 * view. A Mac shows signs ("⇧⌘Z"); Windows shows words joined by "+" ("Ctrl+Shift+Z").
 */
export function Keys({ id, keys, className }: { id?: ShortcutId; keys?: string; className?: string }) {
  const mac = useMac();
  const written = keys ?? (id ? keysOf(id, mac) : "");
  const ways = keyParts(written, mac);
  const drawn = ways.some((way) => way.some((part) => part.sign));
  return (
    <kbd className={cn("keys", className)}>
      {/* A screen reader, and a test, reads the signs as words. */}
      {drawn && <span className="sr-only">{keyText(written, mac)}</span>}
      {ways.map((way, at) => (
        <span key={at} aria-hidden={drawn || undefined} className={cn("inline-flex items-baseline", mac && "gap-0.5")}>
          {way.map((part, n) => {
            const Sign = part.sign ? DRAWN[part.name] : undefined;
            return (
              <Fragment key={n}>
                {!mac && n > 0 && "+"}
                {Sign ? <Sign className="size-[1em] translate-y-[round(0.14em,1px)]" strokeWidth={2} /> : part.text}
              </Fragment>
            );
          })}
        </span>
      ))}
    </kbd>
  );
}
