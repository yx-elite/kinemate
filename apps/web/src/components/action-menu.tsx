"use client";

import { Ellipsis } from "lucide-react";
import Link from "next/link";
import { type ComponentType, Fragment, type ReactElement, type ReactNode } from "react";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLinkItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export type Action = {
  label: string;
  icon: ComponentType<{ size?: number; className?: string }>;
  onSelect?: () => void;
  /** Where the action goes. A full web address opens in a new tab. */
  href?: string;
  /** Quiet text on the right, such as a shortcut or a version. */
  hint?: string;
  /** Greys the action out and shows this tag, such as "Soon" or a countdown. */
  soon?: string;
  /** A delete that asks first: grey like the rest, red only while pointed at. */
  danger?: boolean;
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
  /** How far the menu stands from its button, in pixels: more for a button inside a bar, so the menu clears the bar. */
  offset?: number;
};

/** The one popover menu: a "..." button that opens groups of actions, split by thin lines. */
export function ActionMenu({ label, groups, className, trigger, header, offset }: Props) {
  const opener = trigger ?? (
    <Button variant="quiet" size="icon-sm" aria-label={label} className={className}>
      <Ellipsis />
    </Button>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={opener} />
      <DropdownMenuContent align="end" sideOffset={offset} className="w-auto min-w-44">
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

/** One row of a menu: a static icon, a label, and maybe a tag or a quiet hint on the right. */
export function ActionItem({ action: { label, icon: Icon, onSelect, href, hint, soon, danger } }: { action: Action }) {
  const content = (
    <>
      <Icon size={15} className="pointer-events-none" />
      {label}
      {soon && <Tag className="ml-auto">{soon}</Tag>}
      {hint && <span className="ml-auto pl-6 text-xs text-muted-foreground">{hint}</span>}
    </>
  );
  if (href === undefined) {
    return (
      <DropdownMenuItem disabled={!!soon} onClick={onSelect} className={danger ? "data-highlighted:text-bad" : undefined}>
        {content}
      </DropdownMenuItem>
    );
  }
  const link = href.startsWith("http") ? <a href={href} target="_blank" rel="noreferrer" /> : <Link href={href} />;
  return (
    <DropdownMenuLinkItem render={link} onClick={onSelect}>
      {content}
    </DropdownMenuLinkItem>
  );
}
