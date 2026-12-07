"use client";

import { Ellipsis } from "lucide-react";
import { Fragment } from "react";
import { cn } from "cn";
import { useIconHover } from "@/components/animated-icon";
import { SoonTag } from "@/components/soon-tag";
import type { AnimatedIcon } from "@/components/still-icon";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export type Action = {
  label: string;
  icon: AnimatedIcon;
  onSelect?: () => void;
  /** Greys the action out and shows this tag, such as "Soon". */
  soon?: string;
};

/** The one popover menu: a "..." button that opens groups of actions, split by thin lines. */
export function ActionMenu({ label, groups, className }: { label: string; groups: Action[][]; className?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="icon-sm" aria-label={label} className={cn("bg-surface", className)} />}>
        <Ellipsis />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-56">
        {groups.map((group, index) => (
          <Fragment key={group[0]?.label ?? index}>
            {index > 0 && <DropdownMenuSeparator />}
            {group.map((action) => (
              <ActionItem key={action.label} action={action} />
            ))}
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ActionItem({ action: { label, icon: Icon, onSelect, soon } }: { action: Action }) {
  const { ref, hover } = useIconHover();
  return (
    <DropdownMenuItem disabled={!!soon} onClick={onSelect} {...hover}>
      <Icon ref={ref} size={16} />
      {label}
      {soon && <SoonTag className="ml-auto">{soon}</SoonTag>}
    </DropdownMenuItem>
  );
}
