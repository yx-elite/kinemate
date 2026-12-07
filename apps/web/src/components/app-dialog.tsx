"use client";

import { useRouter } from "next/navigation";
import { type ReactElement, type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

/** Makes a function that closes the dialog and goes to `href`. */
export type GoTo = (href: string) => () => void;

/** A dialog opened by `trigger`. `children` gets `close`, for when the work is done, and `goTo`, for when it ends on another page. */
export function AppDialog({ trigger, wide, children }: { trigger: ReactElement; wide?: boolean; children: (close: () => void, goTo: GoTo) => ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const goTo: GoTo = (href) => () => {
    close();
    router.push(href);
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent className={wide ? "sm:max-w-[640px]" : "sm:max-w-[520px]"}>{children(close, goTo)}</DialogContent>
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
      <DialogClose render={<Button type="button" variant="raised" size="lg" />}>Cancel</DialogClose>
      <Button type="submit" size="lg" disabled={disabled}>
        {submitLabel}
      </Button>
    </DialogFooter>
  );
}
