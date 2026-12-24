"use client";

import { numberText } from "@kinemate/words";
import { cn } from "cn";
import { useState } from "react";
import { Input } from "@/components/ui/input";

/**
 * A number you type, 28 px tall like the buttons beside it, with its unit inside its right edge.
 * It takes effect when you press Enter or leave the field, and Escape puts back what it showed. A
 * number outside `least` and `most` is brought inside.
 */
export function NumberField({ label, value, unit, least = 0, most = Infinity, disabled, onCommit, className }: { label: string; value: number; unit: string; least?: number; most?: number; disabled?: boolean; onCommit: (value: number) => void; className?: string }) {
  const shown = numberText(Number(value.toFixed(2)), 2, { useGrouping: false });
  const [text, setText] = useState<string>();
  const commit = () => {
    if (text === undefined) return;
    const typed = Number(text.replace(",", "."));
    setText(undefined);
    if (text.trim() === "" || !Number.isFinite(typed)) return;
    const next = Math.min(most, Math.max(least, typed));
    if (next !== value) onCommit(next);
  };
  return (
    <span className={cn("relative flex min-w-0 flex-1 items-center", className)}>
      <Input
        aria-label={label}
        inputMode="decimal"
        value={text ?? shown}
        disabled={disabled}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
          if (event.key === "Escape") setText(undefined);
        }}
        className="h-7 pr-11 pl-2 text-[13px] tabular-nums md:text-[13px]"
      />
      <span aria-hidden className={cn("pointer-events-none absolute right-2 text-xs text-muted-foreground", disabled && "opacity-50")}>
        {unit}
      </span>
    </span>
  );
}
