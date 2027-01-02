"use client";

import type { ReactNode } from "react";
import { NumberField } from "@/components/number-field";
import { Slider } from "@/components/ui/slider";
import { SourceLink } from "./source-link";

type Size = { name: string; label: string; unit: string; min: number; max: number; source?: string };

/** A slider goes in steps an engineer would write. */
const stepOf = (range: number) => (range <= 2 ? 0.05 : range <= 20 ? 0.5 : range <= 400 ? 1 : 5);
const unitText = (unit: string) => (unit === "deg" ? "°" : unit === "none" ? "" : unit);
/** A number with its unit, as it stands in a line of words. */
export const withUnit = (number: string, unit: string) => `${number}${unit === "none" || unit === "deg" ? "" : " "}${unitText(unit)}`;

/** One size: its name, its number, and a line to pull it along. `onSet` hears each step while you pull, and `done` once you let go. */
export function SizeRow({ size, value, says, disabled, onSet, children }: { size: Size; value: number; says: string; disabled: boolean; onSet: (name: string, value: number, done: boolean) => void; /** What this value brings. */ children?: ReactNode }) {
  return (
    <li className="flex flex-col">
      <span data-says={says} className="flex items-center gap-1.5">
        <span className="min-w-0 truncate">{size.label}</span>
        <SourceLink url={size.source} />
        <span className="flex-1" />
        <NumberField label={size.label} value={value} unit={unitText(size.unit)} least={size.min} most={size.max} disabled={disabled} onCommit={(next) => onSet(size.name, next, true)} className="w-26 flex-none" />
      </span>
      <Slider label={size.label} value={value} min={size.min} max={size.max} step={stepOf(size.max - size.min)} disabled={disabled} onChange={(next) => onSet(size.name, next, false)} onCommit={(next) => onSet(size.name, next, true)} />
      {children}
    </li>
  );
}
