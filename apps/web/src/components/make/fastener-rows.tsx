"use client";

import { numberText, t } from "@kinemate/words";
import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import { type ReactNode, useState } from "react";
import { HiddenFoot } from "@/components/model/hidden-foot";
import type { HiddenParts } from "@/components/model/use-hidden-parts";
import { GLIDE } from "@/lib/glide";

/** The fasteners of a list in one row with their number, folded until you open it or choose one of them. */
export function FastenerRows({ count, holds, className, children }: { count: number; /** The chosen one that stands in it, if any. */ holds: string | number | null; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<typeof holds>(null);
  if (holds !== seen) {
    setSeen(holds);
    if (holds !== null) setOpen(true);
  }
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cn("item focus-ring flex min-h-7 w-full cursor-pointer items-center gap-2 px-1.5 text-left text-(length:--fs-row) text-muted-foreground", className)}>
        <span className="flex w-4 shrink-0 justify-end">
          <ChevronRight aria-hidden className={cn("size-3 transition-transform", GLIDE, open && "rotate-90")} />
        </span>
        <span className="min-w-0 flex-1 truncate">{t("model.tree.fasteners")}</span>
        <span className="text-(length:--fs-note) tabular-nums">{numberText(count)}</span>
      </button>
      {open && children}
    </>
  );
}

const NOTHING: never[] = [];
const nothing = () => Promise.resolve();

/** The foot of a list on the Design and the Change page: how many fasteners are hidden, with **Show** or **Hide**, as on the Model page. */
export function FastenerFoot({ hiding, paths }: { hiding: HiddenParts; paths: readonly string[] }) {
  return <HiddenFoot hiding={{ ...hiding, showAll: undefined }} fasteners={{ paths, check: NOTHING, mark: nothing }} canEdit={false} hintsRest={false} onlyWords="" onSelect={nothing} />;
}
