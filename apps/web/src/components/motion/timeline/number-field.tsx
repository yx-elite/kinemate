"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";

/**
 * A number you type, with its unit after it. It takes effect when you press Enter or leave the
 * field, and Escape puts back what it showed. A number outside `least` and `most` is brought inside.
 */
export function NumberField({ label, value, unit, least = 0, most = Infinity, disabled, onCommit }: { label: string; value: number; unit: string; least?: number; most?: number; disabled?: boolean; onCommit: (value: number) => void }) {
  const shown = String(Number(value.toFixed(2)));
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
    <span className="flex items-center gap-1.5">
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
        className="h-7 w-20 px-2 tabular-nums"
      />
      <span className="text-muted-foreground">{unit}</span>
    </span>
  );
}
