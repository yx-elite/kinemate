"use client";

import { t } from "@kinemate/words";
import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import { type CSSProperties, memo } from "react";
import { GLIDE } from "@/lib/glide";
import { KIND_ICONS } from "../proposal-view";
import { ApproveButton, type Approved } from "./approve-check";
import type { Sizes } from "./lane";
import type { Row, Section } from "./layout";

/** Nine dots in a wave, in the live colour, while what is around it (`data-on`) moves and the cycle plays. */
export function Wave({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("tl-wave shrink-0", className)}>
      {Array.from({ length: 9 }, (_, at) => (
        <i key={at} style={{ "--n": (at % 3) + Math.floor(at / 3) } as CSSProperties} />
      ))}
    </span>
  );
}

type LineProps = { top: number; sizes: Sizes; out?: boolean; /** Whether something on it moves now. */ on: boolean };
const place = (top: number, height: number) => ({ height, transform: `translateY(${top}px)` });

type NameProps = LineProps & {
  row: Row;
  over: boolean;
  /** Whether it is near the view up and down: a row far away has only its name. */
  near: boolean;
  /** What it turns with, for a pulley with no steps of its own. */
  follows?: string;
  /** How much of it is approved, where you may approve, and by whom. */
  approved?: Approved;
  by?: string;
  onApprove?: (row: Row) => void;
};

/** One row's name: what kind of move it is, or the moving dots while it moves, where it stands now, and the check that approves all its steps. */
export const RowName = memo(function RowName({ row, top, sizes, out, on, over, near, follows, approved, by, onApprove }: NameProps) {
  const Icon = KIND_ICONS[row.kind];
  return (
    <li
      data-row={row.id}
      data-over={over || undefined}
      data-out={out || undefined}
      title={follows ? t("timeline.row.turnsWith", { belt: follows }) : row.short && row.name}
      className={cn("tl-line tl-over flex items-center border-b pr-1.5 pl-3 text-(length:--fs-row)", row.steps.length === 0 && "text-muted-foreground")}
      style={place(top, sizes.row)}
    >
      <span aria-hidden data-on={on || undefined} className="tl-mark mr-2 shrink-0 text-foreground">
        <Icon size={12} />
        <Wave />
      </span>
      <span className="min-w-0 flex-1 truncate">{row.short ?? row.name}</span>
      {near && (row.kind === "slide" || row.kind === "turn") && row.steps.length > 0 && <span aria-hidden data-stands={row.id} className="tl-value ml-1 w-[50px] shrink-0 text-(length:--fs-note)" />}
      {near && onApprove && approved !== undefined && <ApproveButton name={row.name} state={approved} by={by} onToggle={() => onApprove(row)} />}
    </li>
  );
});

/** A section's heading, which folds its rows. */
export const SectionName = memo(function SectionName({ name, count, folded, top, sizes, out, on, onFold }: LineProps & Pick<Section, "name"> & { count: number; folded: boolean; onFold: (section: string) => void }) {
  return (
    <li data-out={out || undefined} className="tl-line tl-band flex border-b" style={place(top, sizes.head)}>
      <button type="button" aria-expanded={!folded} data-on={on || undefined} onClick={() => onFold(name)} className="focus-ring flex min-w-0 flex-1 items-center pr-2.5 pl-3 text-(length:--fs-note) font-semibold">
        <ChevronRight aria-hidden size={12} className={cn("mr-2 shrink-0 text-muted-foreground transition-transform", GLIDE, !folded && "rotate-90")} />
        <span className="truncate">{name}</span>
        <span className="ml-1.5 shrink-0 font-normal text-muted-foreground tabular-nums">{count}</span>
        <Wave className="ml-2" />
      </button>
    </li>
  );
});
