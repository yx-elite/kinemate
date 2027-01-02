"use client";

import { checkNeeds, type Measured, type NeedFound } from "@kinemate/make/concept";
import type { MakeNeed } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";
import { cn } from "cn";
import { Circle } from "lucide-react";
import { useState } from "react";
import { NumberField } from "@/components/number-field";
import { Input } from "@/components/ui/input";
import { Mark } from "../group";

/** What the machine must do, line by line: what you said, what Kinora guessed, and what a program measured of it, once there is something to measure. Without `onChange` the lines only show. */
export function NeedsList({ needs, measured, onChange }: { needs: readonly MakeNeed[]; measured: Measured | null; onChange?: (id: string, value: number | string) => void }) {
  return (
    <ul className="card-fields flex flex-col gap-1.5">
      {checkNeeds(needs, measured ?? {}).map(({ need, found, ok }) => (
        <li key={need.id} className="flex gap-2">
          <span className="flex h-7 items-center">{ok === null ? <Circle aria-hidden size={13} className="shrink-0 text-muted-foreground opacity-50" /> : <Mark ok={ok} />}</span>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className={cn("flex min-h-7 items-center gap-2 leading-4.5", typeof need.value === "string" && "flex-wrap")}>
              <span data-says={need.label} className="min-w-16 flex-1 truncate leading-7">
                {need.label}
              </span>
              {onChange ? <Value need={need} onChange={(value) => onChange(need.id, value)} /> : <span className="text-right tabular-nums">{valueOf(need)}</span>}
            </span>
            <span className={cn("text-(length:--fs-note) leading-4 text-muted-foreground tabular-nums", ok === false && "text-destructive")}>
              {[need.from === "guessed" && t("make.needs.guessed"), onChange && limitOf(need), ok !== null ? t("make.needs.measured", { value: amount(found!, need.unit) }) : measured || !need.measure ? t("make.needs.unchecked") : null, ok === false && offBy({ need, found })].filter(Boolean).join(" · ")}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

const amount = (value: number, unit: string) => `${numberText(Number(value.toPrecision(3)), 2)} ${unit}`.trim();
/** By how much a requirement is missed. */
export function offBy({ need, found }: Pick<NeedFound, "need" | "found">) {
  const off = found! - Number(need.value);
  return t(off > 0 ? "make.needs.over" : "make.needs.under", { value: amount(Math.abs(off), need.unit) });
}
const limitOf = ({ is }: MakeNeed) => (is === "least" ? t("make.needs.least") : is === "most" ? t("make.needs.most") : "");
const valueOf = (need: MakeNeed) => [limitOf(need), typeof need.value === "number" ? numberText(need.value, 2) : need.value, need.unit].filter(Boolean).join(" ");

function Value({ need, onChange }: { need: MakeNeed; onChange: (value: number | string) => void }) {
  const [text, setText] = useState<string>();
  if (typeof need.value === "number")
    return <NumberField label={need.label} value={need.value} unit={need.unit} onCommit={onChange} className="w-26 flex-none" />;
  const commit = () => {
    if (text?.trim() && text.trim() !== need.value) onChange(text.trim());
    setText(undefined);
  };
  return <Input aria-label={need.label} value={text ?? need.value} maxLength={80} onChange={(event) => setText(event.target.value)} onBlur={commit} onKeyDown={(event) => (event.key === "Enter" ? commit() : event.key === "Escape" && setText(undefined))} className="h-7 px-2 text-(length:--fs-row) md:text-(length:--fs-row)" />;
}
