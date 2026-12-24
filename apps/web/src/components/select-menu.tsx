"use client";

import { t } from "@kinemate/words";
import { cn } from "cn";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckItem, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export type SelectOption<V extends string> = { value: V; label: string };

/**
 * One choice out of many: a button that shows the chosen one, and a menu to choose another. For a
 * few choices side by side, use `<Segmented>` instead. `wide` fills the place it stands in, with the
 * arrow at its right end.
 */
export function SelectMenu<V extends string>({ label, value, options, onChange, disabled, size = "sm", wide }: { label: string; value: V; options: readonly SelectOption<V>[]; onChange: (value: V) => void; disabled?: boolean; size?: "sm" | "default"; wide?: boolean }) {
  const current = options.find((option) => option.value === value)?.label ?? options[0]?.label;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="raised" size={size} disabled={disabled} aria-label={t("shell.chosen", { label, choice: current })} className={cn(wide && "w-full justify-between")} />}>
        <span className={cn("truncate", !wide && "max-w-48")}>{current}</span>
        <ChevronDown size={12} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-44">
        <DropdownMenuRadioGroup aria-label={label} value={value} onValueChange={(next: string) => onChange(next as V)}>
          {options.map((option) => (
            <DropdownMenuCheckItem key={option.value} value={option.value}>
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
            </DropdownMenuCheckItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
