"use client"

import { Menu as MenuPrimitive } from "@base-ui/react/menu"
import { cn } from "cn"
import { Check } from "lucide-react"
import { ScrollArea } from "@/components/ui/scroll-area"

function DropdownMenu({ ...props }: MenuPrimitive.Root.Props) {
  return <MenuPrimitive.Root data-slot="dropdown-menu" {...props} />
}

function DropdownMenuTrigger({ ...props }: MenuPrimitive.Trigger.Props) {
  return <MenuPrimitive.Trigger data-slot="dropdown-menu-trigger" {...props} />
}

function DropdownMenuContent({
  align = "start",
  alignOffset = 0,
  side = "bottom",
  sideOffset = 4,
  anchor,
  className,
  children,
  ...props
}: MenuPrimitive.Popup.Props &
  Pick<
    MenuPrimitive.Positioner.Props,
    "align" | "alignOffset" | "side" | "sideOffset" | "anchor"
  >) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Positioner
        className="isolate z-50 outline-none"
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
        anchor={anchor}
      >
        <MenuPrimitive.Popup
          data-slot="dropdown-menu-content"
          className={cn("pops menu z-50 max-h-(--available-height) w-(--anchor-width) min-w-32 flex flex-col overflow-hidden text-popover-foreground outline-none data-closed:overflow-hidden", className )}
          {...props}
        >
          <ScrollArea viewportClassName="p-1">{children}</ScrollArea>
        </MenuPrimitive.Popup>
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  )
}

/** The look of a menu row, for rows built from other parts, such as a choice in a menu. */
export const itemClass =
  "item relative flex h-7 cursor-default items-center gap-2 px-2 text-[13px] outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5"

function DropdownMenuItem({ className, ...props }: MenuPrimitive.Item.Props) {
  return (
    <MenuPrimitive.Item
      data-slot="dropdown-menu-item"
      className={cn(itemClass, className)}
      {...props}
    />
  )
}

/** A menu row that goes to a page. It closes the menu, like a plain item. */
function DropdownMenuLinkItem({ className, ...props }: MenuPrimitive.LinkItem.Props) {
  return (
    <MenuPrimitive.LinkItem
      data-slot="dropdown-menu-link-item"
      closeOnClick
      className={cn(itemClass, className)}
      {...props}
    />
  )
}

function DropdownMenuRadioGroup({ ...props }: MenuPrimitive.RadioGroup.Props) {
  return <MenuPrimitive.RadioGroup data-slot="dropdown-menu-radio-group" {...props} />
}

function DropdownMenuRadioItem({ ...props }: MenuPrimitive.RadioItem.Props) {
  return <MenuPrimitive.RadioItem data-slot="dropdown-menu-radio-item" {...props} />
}

/** What a row says at its right, in quiet words, such as how long something is. */
function DropdownMenuDetail({ className, children }: { className?: string; children: string }) {
  return <span className={cn("ml-auto shrink-0 pl-4 text-xs text-muted-foreground tabular-nums", className)}>{children}</span>
}

/** A row you choose one of: it closes the menu, and a check stands at its end while it is the chosen one. The `detail`s of all rows end in one line, so the check then has a place of its own. */
function DropdownMenuCheckItem({ className, children, detail, ...props }: MenuPrimitive.RadioItem.Props & { detail?: string }) {
  return (
    <MenuPrimitive.RadioItem data-slot="dropdown-menu-check-item" closeOnClick className={cn(itemClass, className)} {...props}>
      {children}
      {detail !== undefined && <DropdownMenuDetail>{detail}</DropdownMenuDetail>}
      <MenuPrimitive.RadioItemIndicator keepMounted={detail !== undefined} className="data-unchecked:invisible">
        <Check size={14} />
      </MenuPrimitive.RadioItemIndicator>
    </MenuPrimitive.RadioItem>
  )
}

/** A row that opens a smaller menu beside it, one level deep, such as Look from. */
function DropdownMenuSub({ ...props }: MenuPrimitive.SubmenuRoot.Props) {
  return <MenuPrimitive.SubmenuRoot data-slot="dropdown-menu-sub" {...props} />
}

function DropdownMenuSubTrigger({ className, ...props }: MenuPrimitive.SubmenuTrigger.Props) {
  return <MenuPrimitive.SubmenuTrigger data-slot="dropdown-menu-sub-trigger" className={cn(itemClass, className)} {...props} />
}

/** A small heading over the rows of a menu, or a note under one of them. */
export const noteClass = "truncate px-2 pt-1 pb-1.5 text-xs text-muted-foreground"

/** The thin line between two groups of a menu, also in a popover laid out like one. */
export const separatorClass = "-mx-1 my-1 h-px bg-border/60"

function DropdownMenuSeparator({
  className,
  ...props
}: MenuPrimitive.Separator.Props) {
  return (
    <MenuPrimitive.Separator
      data-slot="dropdown-menu-separator"
      className={cn(separatorClass, className)}
      {...props}
    />
  )
}

export {
  DropdownMenu,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLinkItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuCheckItem,
  DropdownMenuDetail,
  DropdownMenuSeparator,
}
