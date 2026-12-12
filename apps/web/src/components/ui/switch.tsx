"use client";

import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "cn";
import { GLIDE } from "@/lib/glide";

type Props = {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
};

/**
 * Something that is on or off. On, the holder is carbon in light mode and lime in dark mode, like
 * the main action: it is live. Off and locked, the holder is a darker grey, so it still shows on a
 * white card. Space and Enter flip it.
 */
export function Switch({ label, checked, onChange, disabled, className }: Props) {
  return (
    <SwitchPrimitive.Root
      aria-label={label}
      checked={checked}
      onCheckedChange={onChange}
      disabled={disabled}
      className={cn("track focus-ring group flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors data-checked:bg-primary data-disabled:cursor-not-allowed data-disabled:bg-foreground/15", className)}
    >
      <SwitchPrimitive.Thumb className={cn("raised block size-4 rounded-full transition-transform data-checked:translate-x-4", GLIDE)} />
    </SwitchPrimitive.Root>
  );
}
