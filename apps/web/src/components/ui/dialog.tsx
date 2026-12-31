"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { t } from "@kinemate/words"
import { cn } from "cn"

import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { XIcon } from "lucide-react"

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-carbon/40 dims",
        className
      )}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean
}) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className={cn(
          // In the middle by its margins: moved by half its size, an odd one would stand on half pixels, and its words go soft on a plain screen.
          // Never a grid: Safari stretches the row of one to `max-h`, so a short dialog fills the window.
          "float-tray fixed inset-0 z-50 m-auto flex h-fit max-h-[calc(100dvh-var(--dialog-air,2.5rem))] w-full max-w-[calc(100%-2rem)] flex-col overflow-hidden text-sm text-popover-foreground outline-none sm:max-w-md rises",
          className
        )}
        {...props}
      >
        <ScrollArea className="max-h-[calc(100dvh-var(--dialog-air,2.5rem))]" viewportClassName="grid grid-cols-[minmax(0,1fr)]">
          {children}
        </ScrollArea>
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            // The X sits on the title's middle line inside the top-right of the dialog sheet.
            render={
              <Button
                variant="quiet"
                className="absolute top-[19px] right-[15px]"
                size="icon-sm"
              />
            }
          >
            <XIcon />
            <span className="sr-only">{t("common.close")}</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  )
}

/** The unified elevated top sheet inside a dialog tray (holds header + body). */
function DialogSheet({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-sheet"
      className={cn("sheet overflow-hidden", className)}
      {...props}
    />
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-1 px-4 pt-4 pr-12", className)}
      {...props}
    />
  )
}

/** The padded form/content area inside DialogSheet. */
function DialogBody({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-body"
      className={cn("grid gap-3.5 p-4", className)}
      {...props}
    />
  )
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 px-2 pt-2.5 pb-1.5 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    />
  )
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "font-heading text-lg leading-6 font-semibold tracking-tight",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogSheet,
  DialogTitle,
  DialogTrigger,
}
