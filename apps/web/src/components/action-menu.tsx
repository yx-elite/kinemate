"use client";

import { Ellipsis } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactElement, type ReactNode } from "react";
import { useIconHover } from "@/components/animated-icon";
import { Tag } from "@/components/tag";
import type { AnimatedIcon } from "@/components/still-icon";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLinkItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export type Action = {
  label: string;
  icon: AnimatedIcon;
  onSelect?: () => void;
  /** Where the action goes. A full web address opens in a new tab. */
  href?: string;
  /** Quiet text on the right, such as a shortcut or a version. */
  hint?: string;
  /** Greys the action out and shows this tag, such as "Soon" or a countdown. */
  soon?: string;
};

type Props = {
  /** The name of the "..." button. */
  label: string;
  groups: Action[][];
  className?: string;
  /** A button that opens the menu in place of "...", with its own text. */
  trigger?: ReactElement;
  /** Text above the actions, such as who is building. */
  header?: ReactNode;
};

/** The one popover menu: a "..." button that opens groups of actions, split by thin lines. */
export function ActionMenu({ label, groups, className, trigger, header }: Props) {
  const opener = trigger ?? (
    <Button variant="quiet" size="icon-sm" aria-label={label} className={className}>
      <Ellipsis />
    </Button>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={opener} />
      <DropdownMenuContent align="end" className="w-auto min-w-44">
        {header}
        {groups.map((group, index) => (
          <Fragment key={group[0]?.label ?? index}>
            {(index > 0 || header) && <DropdownMenuSeparator />}
            {group.map((action) => (
              <ActionItem key={action.label} action={action} />
            ))}
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** One row of a menu: an icon, a label, and maybe a tag or a quiet hint on the right. */
export function ActionItem({ action: { label, icon: Icon, onSelect, href, hint, soon } }: { action: Action }) {
  const { ref, hover } = useIconHover();
  const content = (
    <>
      <Icon ref={ref} size={15} />
      {label}
      {soon && <Tag className="ml-auto">{soon}</Tag>}
      {hint && <span className="ml-auto pl-6 text-xs text-muted-foreground">{hint}</span>}
    </>
  );
  if (href === undefined) {
    return (
      <DropdownMenuItem disabled={!!soon} onClick={onSelect} {...hover}>
        {content}
      </DropdownMenuItem>
    );
  }
  const link = href.startsWith("http") ? <a href={href} target="_blank" rel="noreferrer" /> : <Link href={href} />;
  return (
    <DropdownMenuLinkItem render={link} onClick={onSelect} {...hover}>
      {content}
    </DropdownMenuLinkItem>
  );
}
