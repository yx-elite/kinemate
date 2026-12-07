"use client";

import { type ReactElement, type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

/** A dialog opened by `trigger`. `children` gets a `close` function, for when the work is done. */
export function AppDialog({ trigger, wide, children }: { trigger: ReactElement; wide?: boolean; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent className={wide ? "sm:max-w-[640px]" : "sm:max-w-[520px]"}>{children(() => setOpen(false))}</DialogContent>
    </Dialog>
  );
}

export function DialogHeading({ title, description }: { title: string; description: string }) {
  return (
    <DialogHeader>
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription>{description}</DialogDescription>
    </DialogHeader>
  );
}

/** Cancel and the main button, for a dialog that is a form. */
export function FormFooter({ submitLabel, disabled }: { submitLabel: string; disabled: boolean }) {
  return (
    <DialogFooter>
      <DialogClose render={<Button type="button" variant="outline" size="lg" />}>Cancel</DialogClose>
      <Button type="submit" size="lg" disabled={disabled}>
        {submitLabel}
      </Button>
    </DialogFooter>
  );
}
