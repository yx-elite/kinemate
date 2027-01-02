"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { useIconHover } from "@/components/animated-icon";
import type { AnimatedIcon } from "@/components/still-icon";
import { Tag } from "@/components/tag";
import { Tip } from "@/components/tip";
import { useThumb } from "@/hooks/use-thumb";

export type Choice<V extends string> = { value: V; label: string; /** The whole words for when you point at it, in a row too slim for a longer language. */ title?: string; icon?: AnimatedIcon; /** Planned: it can't be chosen yet, says "Soon", and this is what it will be, for when you point at it. */ soon?: string; /** It can't be chosen now, and why, for when you point at it. */ off?: string; /** What the guide knows it by. */ guide?: string };

type Props<V extends string> = {
  label: string;
  value: V;
  onChange: (value: V) => void;
  /** Hears a click on the part that is chosen already. */
  onAgain?: () => void;
  choices: readonly Choice<V>[];
  className?: string;
  /** Greys the choice out, for a setting that does nothing now, so it stays in its place. */
  disabled?: boolean;
  /** "sm" on the 3D stage: 28 px in all, the height of the buttons beside it. */
  size?: "default" | "sm";
  /** Fills the width it is given, each part as wide as its words and a share of the room left. */
  wide?: boolean;
  /** Floats on the 3D stage by itself, in a frosted bar as the stage's pages stand in: 36 px, with parts of 28 px and every word in the full text colour. */
  floats?: boolean;
  /** Stands in a bar of the 3D stage with other things: its parts as `floats` has them, and no frame of its own. */
  inBar?: boolean;
  /** On a phone, the parts that aren't chosen show only their icon, and the chosen one takes the room left. */
  narrow?: boolean;
  /** Every part shows only its icon, with its name for when you point at it. */
  icons?: boolean;
};

/** A segment of the compact choice: 22 px, so with the track's 3 px around it the choice is 28 px, like a small button. Menus use it too. */
export const SEGMENT_SM = "h-[22px] px-2.5";

/** One raised-when-chosen part of a segmented choice. Smaller copies, such as in a menu, change its height and padding. */
export const segment =
  "item flex h-[calc(var(--control)-6px)] min-w-0 cursor-pointer items-center justify-center gap-2 px-3 text-[13px] font-medium text-muted-foreground transition-[color,background-color,box-shadow] select-none hover:text-foreground data-checked:text-foreground data-disabled:cursor-default data-disabled:text-muted-foreground/60";

/**
 * One choice out of a few, side by side in a sunken track, with the chosen one raised.
 * It is a radio group, so the arrow keys move the choice. As tall as a button or a field, or 28 px
 * with `size="sm"`, like the small buttons on the 3D stage.
 *
 * The raised look is one layer under the words that slides to the chosen part. It is placed once
 * the parts are measured: until then, as in the page the helper sends, the chosen part is raised
 * itself, so nothing flashes. It is put in place at once the first time, and glides after that.
 */
export function Segmented<V extends string>({ label, value, onChange, onAgain, choices, className, disabled, size = "default", wide, floats, inBar, narrow, icons }: Props<V>) {
  const { track, thumb, placed } = useThumb<HTMLDivElement>("[data-checked]", [value, choices.length]);
  return (
    <RadioGroup ref={track} aria-label={label} value={value} disabled={disabled} onValueChange={(next) => onChange(next as V)} className={cn(floats ? "menu p-1" : !inBar && "choices", "relative isolate inline-flex max-w-full gap-0.5", wide && "flex w-full", narrow && "max-sm:flex max-sm:w-full", disabled && "*:pointer-events-none", className)}>
      {thumb}
      {choices.map((choice) => (
        <Segment key={choice.value} {...choice} onAgain={choice.value === value ? onAgain : undefined} sizing={cn(size === "sm" && SEGMENT_SM, (floats || inBar) && "h-7 text-foreground", wide && "flex-auto", narrow && NARROW, icons && "px-2")} flat={placed} narrow={narrow} icons={icons} />
      ))}
    </RadioGroup>
  );
}

/** A part on a phone in a `narrow` choice: as small as its icon, unless it is the chosen one. */
const NARROW = "max-sm:flex-none max-sm:px-2.5 max-sm:data-checked:flex-1";

function Segment({ value, label, title, icon: Icon, soon, off, guide, onAgain, sizing, flat, narrow, icons }: Choice<string> & { onAgain?: () => void; sizing: string; flat: boolean; narrow?: boolean; icons?: boolean }) {
  const { ref, hover } = useIconHover();
  const tip = soon ?? off ?? title ?? (icons ? label : undefined);
  const part = (
    <Radio.Root
      data-guide={guide}
      value={value}
      disabled={soon !== undefined || off !== undefined}
      onClick={onAgain}
      className={cn(segment, sizing, flat && "segment-flat", soon && "gap-1.5")}
      {...hover}
    >
      {Icon && <Icon ref={ref} size={15} />}
      <span className={cn("truncate", narrow && "max-sm:[:not([data-checked])>&]:sr-only", icons && "sr-only")}>{label}</span>
      {soon && <Tag>{t("shell.soon")}</Tag>}
    </Radio.Root>
  );
  return tip === undefined ? part : <Tip label={tip}>{part}</Tip>;
}
