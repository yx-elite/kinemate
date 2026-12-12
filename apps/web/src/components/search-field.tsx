"use client";

import { Search } from "lucide-react";
import type { KeyboardEvent, ReactNode, Ref } from "react";
import { cn } from "cn";
import { Input } from "@/components/ui/input";

/**
 * A search box at a control's 28 px height, with a magnifier inside its left edge. `end` holds
 * small things inside its right edge, such as a count or a filter button, in place of the
 * browser's own clear button.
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
      <div className="relative">
        <Search aria-hidden size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={inputRef}
          type="search"
          aria-label={label}
          placeholder={label}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          className={cn("h-7 pl-8", end !== undefined && "pr-28 [&::-webkit-search-cancel-button]:appearance-none")}
        />
        {end !== undefined && <div className="absolute inset-y-0 right-0 flex items-center">{end}</div>}
      </div>
    </div>
  );
}
