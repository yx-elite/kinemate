"use client";

import { useRouter } from "next/navigation";
import { type ReactElement, type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

/** Makes a function that closes the dialog and goes to `href`. */
export type GoTo = (href: string) => () => void;

/**
 * A dialog opened by `trigger`, or by `open` when something else opens it, such as a menu item.
 * `children` gets `close`, for when the work is done, and `goTo`, for when it ends on another page.
 */
export function AppDialog({
  trigger,
  open: openFromOutside,
  wide,
  onOpenChange,
  children,
}: {
  trigger?: ReactElement;
  open?: boolean;
  wide?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: (close: () => void, goTo: GoTo) => ReactNode;
}) {
  const router = useRouter();
  const [openHere, setOpenHere] = useState(false);
  const open = openFromOutside ?? openHere;
  const handleOpenChange = (next: boolean) => {
    setOpenHere(next);
    onOpenChange?.(next);
  };
  const close = () => handleOpenChange(false);
  const goTo: GoTo = (href) => () => {
    close();
    router.push(href);
  };
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {trigger && <DialogTrigger render={trigger} />}
      <DialogContent className={wide ? "sm:max-w-[680px]" : "sm:max-w-[440px]"}>{children(close, goTo)}</DialogContent>
    </Dialog>
  );
}

export function DialogHeading({ title, description }: { title: string; description: string }) {
  return (
    <DialogHeader>
      <DialogTitle>{title}</DialogTitle>
      {/* A long folder path wraps anywhere instead of widening the dialog. */}
      <DialogDescription className="wrap-anywhere">{description}</DialogDescription>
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
