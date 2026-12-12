"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { cn } from "cn";
import { useLayoutEffect, useRef, useState } from "react";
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
  /** "sm" on the 3D stage: 28 px in all, the height of the buttons beside it. */
  size?: "default" | "sm";
};

/** A segment of the compact choice: 22 px, so with the track's 3 px around it the choice is 28 px, like a small button. Menus use it too. */
export const SEGMENT_SM = "h-[22px] px-2.5";

/** One raised-when-chosen part of a segmented choice. Smaller copies, such as in a menu, change its height and padding. */
export const segment =
  "item flex h-[30px] min-w-0 cursor-pointer items-center justify-center gap-2 px-3 text-[13px] font-medium text-muted-foreground transition-[color,background-color,box-shadow] select-none hover:text-foreground data-checked:text-foreground data-disabled:cursor-default data-disabled:text-muted-foreground/60";

/** Where the chosen part sits in its track, in pixels, and whether the thumb glides there: not the first time. */
type Place = { left: number; top: number; width: number; height: number; glides: boolean };

/**
 * One choice out of a few, side by side in a sunken track, with the chosen one raised.
 * It is a radio group, so the arrow keys move the choice. 36 px tall, like a large button, or 28 px
 * with `size="sm"`, like the small buttons on the 3D stage.
 *
 * The raised look is one layer under the words that slides to the chosen part. It is placed once
 * the parts are measured: until then, as in the page the helper sends, the chosen part is raised
 * itself, so nothing flashes. It is put in place at once the first time, and glides after that.
 */
export function Segmented<V extends string>({ label, value, onChange, choices, className, disabled, size = "default" }: Props<V>) {
  const track = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Place>();
  useLayoutEffect(() => {
    const box = track.current;
    if (!box) return;
    // The watcher measures once as it starts, before the next picture, and again when the track changes size.
    const watch = new ResizeObserver(() => {
      const chosen = box.querySelector<HTMLElement>("[data-checked]");
      setPlace((was) => {
        if (!chosen || chosen.offsetWidth === 0) return undefined;
        const next = { left: chosen.offsetLeft, top: chosen.offsetTop, width: chosen.offsetWidth, height: chosen.offsetHeight, glides: was !== undefined };
        return was && was.left === next.left && was.top === next.top && was.width === next.width && was.height === next.height && was.glides ? was : next;
      });
    });
    watch.observe(box);
    return () => watch.disconnect();
  }, [value, choices.length]);
  return (
    <RadioGroup ref={track} aria-label={label} value={value} disabled={disabled} onValueChange={(next) => onChange(next as V)} className={cn("track relative isolate inline-flex max-w-full gap-0.5", className)}>
      {place && <span aria-hidden data-thumb style={{ width: place.width, height: place.height, transform: `translate(${place.left}px, ${place.top}px)`, transitionDuration: place.glides ? undefined : "0s" }} className="segment-thumb pointer-events-none absolute top-0 left-0 -z-10 p-0" />}
      {choices.map((choice) => (
        <Segment key={choice.value} {...choice} height={size === "sm" ? SEGMENT_SM : ""} flat={place !== undefined} />
      ))}
    </RadioGroup>
  );
}

function Segment({ value, label, icon: Icon, count, height, flat }: Choice<string> & { height: string; flat: boolean }) {
  const { ref, hover } = useIconHover();
  return (
    <Radio.Root
      value={value}
      className={cn(segment, height, flat && "segment-flat")}
      {...hover}
    >
      {Icon && <Icon ref={ref} size={15} />}
      <span className="truncate">{label}</span>
      {count !== undefined && <span className="font-mono text-[11px] text-muted-foreground">{count}</span>}
    </Radio.Root>
  );
}
