"use client";

import { Fragment } from "react";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckItem, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** One choice, with a word or two at its right in the menu (`detail`), such as how long it is. `disabled`, it shows but can't be chosen; `note` explains why underneath. */
export type SelectOption<V extends string> = { value: V; label: string; detail?: string; disabled?: boolean; note?: string };

/**
 * One choice out of many: a button that shows the chosen one, and a menu to choose another. For a
 * few choices side by side, use `<Segmented>` instead. `wide` fills the place it stands in, with the
 * arrow at its right end and a menu as wide, or wider for long words. `"line"` splits two groups of options.
 */
export function SelectMenu<V extends string>({ label, value, options, onChange, disabled, size = "sm", wide }: { label: string; value: V; options: readonly (SelectOption<V> | "line")[]; onChange: (value: V) => void; disabled?: boolean; size?: "sm" | "default"; wide?: boolean }) {
  const choices = options.filter((option) => option !== "line");
  const current = (choices.find((option) => option.value === value) ?? choices[0])?.label ?? "";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="raised" size={size} disabled={disabled} aria-label={t("shell.chosen", { label, choice: current })} className={cn(wide && "w-full justify-between")} />}>
        <span className={cn("truncate", !wide && "max-w-48")}>{current}</span>
        <ChevronDown size={12} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={cn("w-auto", wide ? "max-w-72 min-w-(--anchor-width)" : "min-w-44")}>
        <DropdownMenuRadioGroup aria-label={label} value={value} onValueChange={(next: string) => onChange(next as V)}>
          {options.map((option, at) =>
            option === "line" ? (
              <DropdownMenuSeparator key={`line-${at}`} />
            ) : (
              <Fragment key={option.value}>
                <DropdownMenuCheckItem value={option.value} detail={option.detail} disabled={option.disabled}>
                  <span data-says={option.label} className="min-w-0 flex-1 truncate">
                    {option.label}
                  </span>
                </DropdownMenuCheckItem>
                {option.note && <p className="px-2 pt-0.5 pb-1.5 text-xs leading-snug text-muted-foreground">{option.note}</p>}
              </Fragment>
            ),
          )}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
