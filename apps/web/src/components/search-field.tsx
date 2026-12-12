"use client";

import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";

/** A search box at a control's 28 px height, with a magnifier inside its left edge. */
export function SearchField({ label, value, onChange, className }: { label: string; value: string; onChange: (value: string) => void; className?: string }) {
  return (
    <div className={className}>
      <div className="relative">
        <Search aria-hidden size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" aria-label={label} placeholder={label} value={value} onChange={(event) => onChange(event.target.value)} className="h-7 pl-8" />
      </div>
    </div>
  );
}
