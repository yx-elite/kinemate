"use client";

import { Ellipsis } from "lucide-react";
import Link from "next/link";
import { type ComponentType, Fragment, type ReactElement, type ReactNode, useState } from "react";
import { Keys } from "@/components/keys";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import type { ShortcutId } from "@/lib/shortcuts";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLinkItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export type Action = {
  label: string;
  icon: ComponentType<{ size?: number; className?: string }>;
  onSelect?: () => void;
  /** Where the action goes. A full web address opens in a new tab. */
  href?: string;
  /** Quiet text on the right, such as a version. */
  hint?: string;
  /** The action's shortcut, from `lib/shortcuts.ts`: its keys stand on the right as plain grey signs. */
  shortcut?: ShortcutId;
  /** An accent tag on the right for something that waits for you, such as a new version. */
  tag?: string;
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
        <ActionGroups groups={groups} lineFirst={!!header} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A menu's groups of rows, split by thin lines. `lineFirst` puts one above the first group too, under a header. */
function ActionGroups({ groups, lineFirst = false }: { groups: Action[][]; lineFirst?: boolean }) {
  return groups.map((group, index) => (
    <Fragment key={group[0]?.label ?? index}>
      {(index > 0 || lineFirst) && <DropdownMenuSeparator />}
      {group.map((action) => (
        <ActionItem key={action.label} action={action} />
      ))}
    </Fragment>
  ));
}

/** One row of a menu: a static icon, a label, and maybe a tag or a quiet hint on the right. */
export function ActionItem({ action: { label, icon: Icon, onSelect, href, hint, shortcut, tag, soon, danger } }: { action: Action }) {
  const content = (
    <>
      <Icon size={14} className="pointer-events-none" />
      {label}
      {soon && <Tag className="ml-auto">{soon}</Tag>}
      {tag && (
        <Tag tone="accent" className="ml-auto">
          {tag}
        </Tag>
      )}
      {hint && <span className="ml-auto pl-6 text-xs text-muted-foreground">{hint}</span>}
      {shortcut && <Keys id={shortcut} className="ml-auto pl-6 pointer-coarse:hidden" />}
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

/** The place of a right-click, as a box with no size, for a menu to open at. */
export const at = ({ x, y }: { x: number; y: number }) => ({ getBoundingClientRect: () => DOMRect.fromRect({ x, y, width: 0, height: 0 }) });

type RowMenuProps = {
  /** The name of the "..." button, such as "More actions for Infeed". */
  label: string;
  groups: Action[][];
  /** Classes of the "..." button, such as how it hides until you point at its row (`dotsOnHover`). */
  className?: string;
  /**
   * A row or a card that also opens the menu with a right-click. It gets the "..." button to place,
   * and whether the menu is open, so it can hold its pointed-at look meanwhile. Without it, only the
   * "..." button shows, as in a page header.
   */
  children?: (dots: ReactNode, open: boolean) => ReactNode;
};

/**
 * The menu of a thing in a list, such as a workspace or a module: from its "..." button, or a
 * right-click anywhere on its row or card. It opens to the right of its "...", then down, or right
 * and down from the pointer, and flips only at the window's edge.
 */
export function RowMenu({ label, groups, className, children }: RowMenuProps) {
  const [open, setOpen] = useState(false);
  // Where a right-click opened it; none when "..." did. Kept after closing, so the menu fades out where it was.
  const [point, setPoint] = useState<{ x: number; y: number }>();
  // The menu's own trigger, so Enter or Space opens it with the first row focused.
  const dots = (
    <DropdownMenuTrigger render={<Button variant="quiet" size="icon-sm" aria-label={label} data-open={open ? "" : undefined} className={className} />}>
      <Ellipsis />
    </DropdownMenuTrigger>
  );
  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        // Only "..." opens it through here; a right-click opens it below.
        if (next) setPoint(undefined);
        setOpen(next);
      }}
      modal={false}
    >
      {children ? (
        <div
          className="contents"
          onContextMenu={(event) => {
            event.preventDefault();
            setPoint({ x: event.clientX, y: event.clientY });
            setOpen(true);
          }}
        >
          {children(dots, open)}
        </div>
      ) : (
        dots
      )}
      {/* Not modal: a modal menu lays an invisible cover over the page, and a card you point at under it
          flips between the pointer and the cover, so its "Open" slid in and out. A click outside still closes it. */}
      <DropdownMenuContent
        anchor={point && at(point)}
        side="right"
        align="start"
        sideOffset={point ? 0 : 4}
        aria-label={label}
        className="w-auto min-w-48"
      >
        <ActionGroups groups={groups} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The "..." of a row or card that hides until you point at it or its menu is open. A touch screen always shows it. */
export const dotsOnHover =
  "opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 data-open:opacity-100 [@media(hover:none)]:opacity-100";
