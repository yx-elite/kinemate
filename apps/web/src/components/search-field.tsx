"use client";

import { t } from "@kinemate/words";
import { Search, X } from "lucide-react";
import type { KeyboardEvent, ReactNode, Ref } from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * A search box at a control's 28 px height, with a magnifier inside its left edge, and a cross inside its
 * right edge that clears it once it holds words. `end` holds other small things there, such as a count,
 * and then brings its own cross.
 */
export function SearchField({
  label,
  value,
  onChange,
  onKeyDown,
  inputRef,
  end,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  inputRef?: Ref<HTMLInputElement>;
  end?: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <div data-search className="relative">
        <Search aria-hidden size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={inputRef}
          type="search"
          aria-label={label}
          placeholder={label}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          className={cn("h-7 pl-8 [&::-webkit-search-cancel-button]:appearance-none", end === undefined ? "pr-7" : "pr-28")}
        />
        <div className="absolute inset-y-0 right-0 flex items-center">
          {end ??
            (value && (
              <Button
                variant="quiet"
                size="icon-sm"
                aria-label={t("shell.clearSearch")}
                onClick={(event) => {
                  onChange("");
                  event.currentTarget.closest("[data-search]")?.querySelector("input")?.focus();
                }}
              >
                <X />
              </Button>
            ))}
        </div>
      </div>
    </div>
  );
}
