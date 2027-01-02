"use client";

import type { OpenedWorkspace } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { useRouter } from "next/navigation";
import { type ReactElement, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogSheet, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

/** How wide a dialog is: `quick` for a question or one field, `form` for a side or several fields, `path` for a side and the path of a folder, `list` for the folders of this computer, `sheet` for a technical drawing, as big as the window lets it. */
const widths = { quick: "sm:max-w-[380px]", form: "sm:max-w-[460px]", path: "sm:max-w-[495px]", list: "sm:max-w-[640px]", sheet: "sm:max-w-[min(1280px,92vw,calc((100vh-9rem)*1.4142))]" };

/** Makes a function that closes the dialog and goes to `href`. */
export type GoTo = (href: string) => () => void;

/** How a dialog that makes or opens a workspace is opened, and who takes the workspace. Without `onDone` its page opens. */
export type WorkspaceDialog = { trigger?: ReactElement; open?: boolean; onOpenChange?: (open: boolean) => void; onDone?: (workspace: OpenedWorkspace) => void };

/**
 * A dialog opened by `trigger`, or by `open` when something else opens it, such as a menu item.
 * `children` gets `close`, for when the work is done, and `goTo`, for when it ends on another page.
 */
export function AppDialog({
  trigger,
  open: openFromOutside,
  size = "quick",
  onOpenChange,
  children,
}: {
  trigger?: ReactElement;
  open?: boolean;
  size?: keyof typeof widths;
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
  // Whether it is still open, for work that ends after you closed it.
  const still = useRef(open);
  useEffect(() => {
    still.current = open;
    return () => {
      still.current = false;
    };
  }, [open]);
  const goTo: GoTo = (href) => () => {
    // You stay where you are, and what was made joins the page's lists.
    if (!still.current) return router.refresh();
    close();
    router.push(href);
  };
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {trigger && <DialogTrigger render={trigger} />}
      <DialogContent className={widths[size]}>{children(close, goTo)}</DialogContent>
    </Dialog>
  );
}

export function DialogHeading({ title, description, className }: { title: string; description?: ReactNode; className?: string }) {
  return (
    <DialogHeader className={className}>
      <DialogTitle>{title}</DialogTitle>
      {/* A long folder path wraps anywhere instead of widening the dialog. */}
      {description && <DialogDescription className="min-w-0 wrap-anywhere">{description}</DialogDescription>}
    </DialogHeader>
  );
}

/** The sheet of a dialog with a `side` at its left, such as a picture: the title and `children` stand beside it, and on a phone the side is under the title. */
export function SplitSheet({ side, title, description, className, children }: { side: ReactNode; title: string; description?: string; className?: string; children: ReactNode }) {
  return (
    <DialogSheet className={cn("dialog-split", className)}>
      {side}
      <div className="flex min-h-0 min-w-0 flex-col max-sm:contents">
        <DialogHeading title={title} description={description} className="max-sm:order-first" />
        {children}
      </div>
    </DialogSheet>
  );
}

/** What stands at the left of a dialog's foot, beside its buttons: where the thing goes, or what stays private. */
export const FootNote = ({ children }: { children: ReactNode }) => (
  <div className="mr-auto flex min-h-7 min-w-0 items-center gap-1.5 pl-2 text-xs text-muted-foreground max-sm:order-last">{children}</div>
);

/** Cancel and the main button, for a dialog that is a form. `destructive` makes it the red delete button. `focusCancel` puts focus on Cancel so a stray Enter cancels instead of submitting. */
export function FormFooter({ submitLabel, disabled, destructive, focusCancel, note, guide }: { submitLabel: string; disabled: boolean; destructive?: boolean; focusCancel?: boolean; note?: ReactNode; guide?: string }) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (focusCancel) cancelRef.current?.focus();
  }, [focusCancel]);
  return (
    <DialogFooter>
      {note && <FootNote>{note}</FootNote>}
      <DialogClose render={<Button ref={cancelRef} type="button" variant="raised" />}>{t("common.cancel")}</DialogClose>
      <Button data-guide={guide} type="submit" variant={destructive ? "destructive" : "default"} disabled={disabled}>
        {submitLabel}
      </Button>
    </DialogFooter>
  );
}
