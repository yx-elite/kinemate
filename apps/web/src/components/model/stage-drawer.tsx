"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import type { ReactNode } from "react";
import { XIcon } from "@/components/icons/x";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogOverlay, DialogPortal, DialogTrigger } from "@/components/ui/dialog";

/**
 * A drawer over the stage on a phone, opened by a button over the tools, or by something else
 * through `open`. With `keeps`, what is in it lives on while the drawer is shut, such as a message you are writing. `close` names the button that shuts it. A dialog, so Escape closes it and focus stays inside while it is open.
 */
export function StageDrawer({ label, close, trigger, title, open, keeps = false, onOpenChange, children }: { label: string; close: string; trigger?: ReactNode; title?: ReactNode; open?: boolean; keeps?: boolean; onOpenChange?: (open: boolean) => void; children: ReactNode }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {trigger && <DialogTrigger render={<Button variant="raised" size="sm" />}>{trigger}</DialogTrigger>}
      <DialogPortal keepMounted={keeps}>
        <DialogOverlay />
        <DialogPrimitive.Popup
          aria-label={label}
          className="float fixed inset-x-2 bottom-2 z-50 flex max-h-[75dvh] flex-col overflow-hidden outline-none transition-transform duration-300 ease-out data-ending-style:translate-y-full data-starting-style:translate-y-full"
        >
          <div className="flex items-center pr-2.5">
            <div className="flex h-band min-w-0 flex-1 items-center gap-2 px-4">{title}</div>
            <DialogClose render={<Button variant="quiet" size="icon-sm" aria-label={close} />}>
              <XIcon size={16} />
            </DialogClose>
          </div>
          {children}
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  );
}
