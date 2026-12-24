"use client";

import type { StepTime } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { createPortal } from "react-dom";
import { type PointedStore, usePointed } from "./pointed";
import type { Hue } from "./rows";
import { fixed } from "./words";

/** How wide the card gets at most, and how far it stands from its bar and from the window's edge, in pixels. */
const WIDE = 320;
const ASIDE = 6;

/** What a step's card says: its row, what it does, and when. */
export type StepWords = { name: string; does: string; time: StepTime; hue: Hue };

/**
 * A small card over the bar under the pointer: the moving part's name, what the step does, and from
 * when to when. It is only to read: it never takes the pointer, and a click on the bar opens the
 * step. A screen reader hears the same from the bar itself.
 */
export function HoverCard({ store, wordsOf }: { store: PointedStore; wordsOf: (step: string) => StepWords | undefined }) {
  const pointed = usePointed(store);
  const said = pointed && wordsOf(pointed.step);
  if (!pointed || !said) return null;
  const { box } = pointed;
  const above = box.top > 90;
  return createPortal(
    <div
      aria-hidden
      data-hue={said.hue}
      key={pointed.step}
      className="bar-card on-stage pointer-events-none fixed z-50 w-max py-2 pr-3 pl-[21px]"
      style={{ maxWidth: WIDE, left: Math.max(ASIDE, Math.min(window.innerWidth - WIDE - ASIDE, box.left)), ...(above ? { bottom: window.innerHeight - box.top + ASIDE } : { top: box.bottom + ASIDE }) }}
    >
      <p className="truncate text-(length:--fs-name) leading-[17px] font-semibold">{said.name}</p>
      <p className="truncate text-(length:--fs-note) leading-4 text-muted-foreground">{said.does}</p>
      <p className="truncate text-(length:--fs-note) leading-4 text-muted-foreground tabular-nums">{timeWords(said.time)}</p>
    </div>,
    document.body,
  );
}

/** From when to when a step is, and how long, such as "89.20 s → 89.70 s (0.50 s)". */
export const timeWords = ({ start, end }: StepTime) => t("common.times.exact", { from: fixed(start, 2), to: fixed(end, 2), long: fixed(end - start, 2) });

