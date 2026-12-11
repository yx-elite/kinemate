"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { cn } from "cn";
import { useIconHover } from "@/components/animated-icon";
import type { AnimatedIcon } from "@/components/still-icon";

export type Choice<V extends string> = { value: V; label: string; icon?: AnimatedIcon; count?: number };

type Props<V extends string> = {
  label: string;
  value: V;
  onChange: (value: V) => void;
  choices: readonly Choice<V>[];
  className?: string;
  /** Greys the choice out, for a setting that does nothing now, so it stays in its place. */
  disabled?: boolean;
};

/** One raised-when-chosen part of a segmented choice. Smaller copies, such as in a menu, change its height and padding. */
export const segment =
  "item flex h-[30px] min-w-0 cursor-pointer items-center justify-center gap-2 px-3 text-[13px] font-medium text-muted-foreground transition-[color,background-color,box-shadow] select-none hover:text-foreground data-checked:text-foreground data-disabled:cursor-default data-disabled:text-muted-foreground/60";

/**
 * One choice out of a few, side by side in a sunken track, with the chosen one raised.
 * It is a radio group, so the arrow keys move the choice. 36 px tall, like a default button.
 */
export function Segmented<V extends string>({ label, value, onChange, choices, className, disabled }: Props<V>) {
  return (
    <RadioGroup aria-label={label} value={value} disabled={disabled} onValueChange={(next) => onChange(next as V)} className={cn("track inline-flex max-w-full gap-0.5", className)}>
      {choices.map((choice) => (
        <Segment key={choice.value} {...choice} />
      ))}
    </RadioGroup>
  );
}

function Segment({ value, label, icon: Icon, count }: Choice<string>) {
  const { ref, hover } = useIconHover();
  return (
    <Radio.Root
      value={value}
      className={segment}
      {...hover}
    >
      {Icon && <Icon ref={ref} size={15} />}
      <span className="truncate">{label}</span>
      {count !== undefined && <span className="font-mono text-[11px] text-muted-foreground">{count}</span>}
    </Radio.Root>
  );
}
