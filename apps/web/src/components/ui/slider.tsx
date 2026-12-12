"use client";

import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { cn } from "cn";
import type { ReactNode } from "react";

type Props = {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  /** Hears the value once you let go, or after a key: for a value shown while you drag and saved after. */
  onCommit?: (value: number) => void;
  disabled?: boolean;
  className?: string;
  /** Says the value in words, such as an effort's name, for screen readers. */
  valueText?: (value: number) => string;
  /** Drawn in a tall track, a control's height, in place of the thin line and its fill. */
  bed?: ReactNode;
};

/**
 * One number you drag along a line. The filled part is carbon in light mode and lime in dark
 * mode, like the main action: it is the live value. The arrow keys move it one step. With a `bed`,
 * the track is 20 px tall, the bed shows the value, such as the effort's slats, and the
 * thumb is a blank button taller than the track (`thumb`).
 */
export function Slider({ label, value, min, max, step, onChange, onCommit, disabled, className, valueText, bed }: Props) {
  return (
    <SliderPrimitive.Root
      value={value}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      thumbAlignment="edge"
      onValueChange={(next) => onChange(next as number)}
      onValueCommitted={onCommit && ((next) => onCommit(next as number))}
      className={cn("w-full", className)}
    >
      <SliderPrimitive.Control className={cn("flex w-full touch-none items-center select-none data-disabled:opacity-50", bed ? "h-6" : "h-5")}>
        <SliderPrimitive.Track className={cn("relative grow", bed ? "bed h-5 cursor-pointer" : "track h-1 rounded-full p-0")}>
          {bed ?? <SliderPrimitive.Indicator className="h-full rounded-full bg-primary" />}
          <SliderPrimitive.Thumb
            aria-label={label}
            getAriaValueText={valueText && ((_, next) => valueText(next))}
            className={cn("cursor-grab active:cursor-grabbing", bed ? "thumb h-6 w-3" : "raised size-4 rounded-full")}
          />
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}
