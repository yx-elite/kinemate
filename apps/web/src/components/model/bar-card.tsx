"use client";

import { cn } from "cn";
import type { ReactNode } from "react";
import { Info } from "@/components/look/parts";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { CARD_TITLE } from "./stage-card";

/**
 * The top of a small card on the stage: its title on one line, then `tag`, such as a count, and an
 * "i" that shows `info`, what the card is for, only when asked. So every card starts the same,
 * and the help takes no room.
 */
export function CardTop({ title, tag, info }: { title: string; tag?: ReactNode; info?: ReactNode }) {
  return (
    <div className="flex h-11 shrink-0 items-center gap-1.5 px-3">
      <h2 className={CARD_TITLE}>{title}</h2>
      {tag}
      {info && <Info label={title}>{info}</Info>}
    </div>
  );
}

/**
 * A quiet icon button in the stage's bar, named by its tooltip, and the small card it opens above
 * the bar, such as Display or Views. `open` and `onOpenChange` are for a card that closes itself.
 */
export function BarCard({ label, icon, open, onOpenChange, className, children }: { label: string; icon: ReactNode; open?: boolean; onOpenChange?: (open: boolean) => void; className?: string; children: ReactNode }) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <Tooltip>
        <PopoverTrigger
          render={
            <TooltipTrigger aria-label={label} render={<Button variant="quiet" size="icon-sm" />}>
              {icon}
            </TooltipTrigger>
          }
        />
        <TooltipContent side="top">{label}</TooltipContent>
      </Tooltip>
      <PopoverContent aria-label={label} side="top" align="end" sideOffset={12} collisionPadding={12} className={cn("max-w-[calc(100vw-1.5rem)]", className)}>
        {children}
      </PopoverContent>
    </Popover>
  );
}
