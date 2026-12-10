"use client";

import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { cn } from "cn";

type Props = {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  className?: string;
};

/**
 * One number you drag along a line. The filled part is carbon in light mode and lime in dark
 * mode, like the main action: it is the live value. The arrow keys move it one step.
 */
export function Slider({ label, value, min, max, step, onChange, disabled, className }: Props) {
  return (
    <SliderPrimitive.Root
      value={value}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      thumbAlignment="edge"
      onValueChange={(next) => onChange(next as number)}
      className={cn("w-full", className)}
    >
      <SliderPrimitive.Control className="flex h-5 w-full touch-none items-center select-none data-disabled:opacity-50">
        <SliderPrimitive.Track className="track relative h-1 grow rounded-full p-0">
          <SliderPrimitive.Indicator className="h-full rounded-full bg-primary" />
          <SliderPrimitive.Thumb aria-label={label} className="raised size-4 cursor-grab rounded-full active:cursor-grabbing" />
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}
