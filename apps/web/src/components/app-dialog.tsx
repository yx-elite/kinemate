"use client";

import { useRouter } from "next/navigation";
import { type ReactElement, type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

/** Makes a function that closes the dialog and goes to `href`. */
export type GoTo = (href: string) => () => void;

/** A dialog opened by `trigger`. `children` gets `close`, for when the work is done, and `goTo`, for when it ends on another page. */
export function AppDialog({
  trigger,
  wide,
  onOpenChange,
  children,
}: {
  trigger: ReactElement;
  wide?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: (close: () => void, goTo: GoTo) => ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
  };
  const close = () => handleOpenChange(false);
  const goTo: GoTo = (href) => () => {
    close();
    router.push(href);
  };
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={trigger} />
      <DialogContent className={wide ? "sm:max-w-[680px]" : "sm:max-w-[440px]"}>{children(close, goTo)}</DialogContent>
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

/** Cancel and the main button, for a dialog that is a form. `destructive` makes it the red delete button. */
export function FormFooter({ submitLabel, disabled, destructive }: { submitLabel: string; disabled: boolean; destructive?: boolean }) {
  return (
    <DialogFooter>
      <DialogClose render={<Button type="button" variant="raised" />}>Cancel</DialogClose>
      <Button type="submit" variant={destructive ? "destructive" : "default"} disabled={disabled}>
        {submitLabel}
      </Button>
    </DialogFooter>
  );
}
