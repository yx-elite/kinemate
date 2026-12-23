"use client";

import { Pin, X } from "lucide-react";
import { Reorder, useIsPresent } from "motion/react";
import { type FocusEvent, type HTMLAttributes, type MouseEvent, type ReactNode, type Ref, useRef } from "react";
import { cn } from "cn";
import { useIconHover } from "@/components/animated-icon";
import { MODULE_PAGES } from "@/components/app-shell/nav";
import type { MenuAnchor } from "@/components/model/part-menu";
import type { AnimatedIcon } from "@/components/still-icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { modulePageOf } from "@/lib/hrefs";
import type { ModuleTab, TabGroup } from "@/lib/tabs";

/** How the tabs glide to a new place, come and go. */
export const SOFT = { duration: 0.3, ease: [0.23, 1, 0.32, 1] as const };

/** The icon of each page of a module: a tab wears the one of the page it shows, or comes back to. */
export const PAGE_ICONS: Record<string, AnimatedIcon> = Object.fromEntries(MODULE_PAGES.map(({ page, icon }) => [page, icon]));

type Movable = {
  /** Its key in the row. */
  value: string;
  /** Whether a group ends with it. */
  last: boolean;
  /** Whether it is in your hand: then it wears the raised look itself. */
  held: boolean;
  onHold: (held: boolean) => void;
  onPress: () => void;
  onMenu: (at: MenuAnchor) => void;
};

/** Anything in the row you can drag: a tab, or the name of a group with its tabs. A click presses it, and so do Enter and Space. */
function Item({ ref, value, last, held, onHold, onPress, onMenu, raised, still, children, ...rest }: Movable & { ref?: Ref<HTMLDivElement>; /** The tab that shows. */ raised?: boolean; /** It can't be dragged now, as you write in it. */ still?: boolean; children: ReactNode } & Pick<HTMLAttributes<HTMLDivElement>, "role" | "className" | "aria-label" | "aria-selected" | "aria-expanded" | "onMouseDown" | "onAuxClick" | "onMouseEnter" | "onMouseLeave" | "onFocus" | "onBlur">) {
  // A drag ends in a click on whatever is under the pointer: that click presses nothing.
  const dragged = useRef(false);
  // While it fades out it is no part of the row any more.
  const present = useIsPresent();
  return (
    <Reorder.Item
      ref={ref}
      inert={!present}
      as="div"
      value={value}
      data-key={value}
      data-last={last ? "" : undefined}
      data-checked={held || raised ? "" : undefined}
      tabIndex={0}
      dragListener={!still}
      onPointerDown={() => (dragged.current = false)}
      onClickCapture={(event) => dragged.current && event.stopPropagation()}
      onClick={onPress}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        onPress();
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        onMenu({ x: event.clientX, y: event.clientY });
      }}
      onDragStart={() => {
        dragged.current = true;
        onHold(true);
      }}
      onDragEnd={() => onHold(false)}
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.15 } }}
      transition={SOFT}
      // Let go, it glides home as fast as the others make room.
      dragTransition={{ bounceStiffness: 500, bounceDamping: 45 }}
      {...rest}
    >
      {children}
    </Reorder.Item>
  );
}

/** One module's tab. Its raised look is the thumb's, so it slides: the tab only carries the words. `twin`: another tab has the same name, so it says its workspace too. `tip`: its tooltip may show, so not while a menu is open or a tab is in your hand. */
export function TabItem({ tab, on, flat, twin, tip, onClose, ...item }: Movable & { ref?: Ref<HTMLDivElement>; tab: ModuleTab; on: boolean; flat: boolean; twin: boolean; tip: boolean; onClose: () => void }) {
  const Icon = PAGE_ICONS[modulePageOf(tab.href)];
  const { ref: icon, hover } = useIconHover<MouseEvent<HTMLDivElement>, FocusEvent<HTMLDivElement>>();
  return (
    <Item
      {...item}
      {...hover}
      role="tab"
      aria-selected={on}
      aria-label={`${tab.name}, ${tab.workspaceName}`}
      raised={on}
      // The middle button closes, as in a browser. Windows would start its round scroll pointer on it.
      onMouseDown={(event) => event.button === 1 && event.preventDefault()}
      onAuxClick={(event) => event.button === 1 && onClose()}
      className={cn("tab window-hold", flat && !item.held && "segment-flat")}
    >
      {tab.pinned ? <Pin className="size-3.5 shrink-0" /> : <Icon ref={icon} size={14} />}
      <Tooltip disabled={!tip}>
        <TooltipTrigger render={<span className="tab-words" />}>
          <span data-name={tab.name} className="tab-name">
            <span className="truncate">{tab.name}</span>
          </span>
          {twin && tab.workspaceName !== tab.name && <span className="max-w-28 shrink-100 truncate font-normal text-muted-foreground">{tab.workspaceName}</span>}
        </TooltipTrigger>
        <TooltipContent side="bottom">{tab.workspaceName}</TooltipContent>
      </Tooltip>
      {!tab.pinned && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Close ${tab.name}`}
          onClick={(event) => {
            event.stopPropagation();
            onClose();
          }}
          className="tab-x"
        >
          <X className="size-3" />
        </button>
      )}
    </Item>
  );
}

/** The name of a group, before its tabs. A click folds the group away or opens it. `onNamed` ends the renaming, with the new name or none. */
export function GroupItem({ group, count, naming, onNamed, ...item }: Movable & { ref?: Ref<HTMLDivElement>; group: TabGroup; count: number; naming: boolean; onNamed: (name?: string) => void }) {
  // Enter and Escape take the field away, which would name the group a second time.
  const done = useRef(false);
  const end = (name?: string) => {
    if (done.current) return;
    done.current = true;
    onNamed(name?.trim() || undefined);
  };
  return (
    <Item {...item} still={naming} role="button" aria-expanded={!group.folded} aria-label={`Group ${group.name}, ${count} ${count === 1 ? "tab" : "tabs"}`} className="tab-group window-hold">
      <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: `var(--km-row-${group.hue})` }} />
      {naming ? (
        <input
          autoFocus
          aria-label="Name of the group"
          defaultValue={group.name}
          maxLength={40}
          onFocus={(event) => {
            done.current = false;
            event.target.select();
          }}
          onClick={(event) => event.stopPropagation()}
          onBlur={(event) => end(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") end(event.currentTarget.value);
            else if (event.key === "Escape") end();
          }}
          className="tab-group-field"
        />
      ) : (
        <span className="max-w-40 truncate">{group.name}</span>
      )}
      {group.folded && !naming && <span className="font-normal text-muted-foreground tabular-nums">{count}</span>}
    </Item>
  );
}
