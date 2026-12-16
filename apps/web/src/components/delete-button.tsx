"use client";

import { cn } from "cn";
import { Trash2 } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { toast } from "sonner";
import { AppDialog } from "@/components/app-dialog";
import { DeleteForm } from "@/components/delete-form";
import { Button } from "@/components/ui/button";

type Props = Omit<ComponentProps<typeof DeleteForm>, "onDelete" | "submitLabel"> & {
  /** What the button does, such as "Delete v002". A trash icon shows it, unless `words` asks for the words instead. */
  label: string;
  /** Shows `label` as the button's words, for a settings row. */
  words?: boolean;
  /** The icon in place of the trash, for a clear that is no delete, such as making something again. */
  icon?: ReactNode;
  /** The red button's words in the dialog. The button's own label when left out. */
  submitLabel?: string;
  disabled?: boolean;
  className?: string;
  /** Does it. A failure shows in the dialog, which stays open. */
  onDelete: () => Promise<unknown>;
  /** Said once it is done. */
  done: string;
  /** Runs once it is done and the dialog closed, such as reading a list again. */
  onDone?: () => void;
};

/**
 * The one button for anything that deletes or clears: quiet and grey, red only while you point at
 * it or while its dialog is open. It never deletes at once: the dialog says what goes, and its red
 * button does it. Delete buttons inside a "..." menu are a `danger` item with the same dialog.
 */
export function DeleteButton({ label, words, icon, submitLabel = label, disabled, className, onDelete, done, onDone, ...form }: Props) {
  return (
    <AppDialog
      trigger={
        <Button
          variant="quiet"
          size={words ? "sm" : "icon-sm"}
          aria-label={words ? undefined : label}
          title={words ? undefined : label}
          disabled={disabled}
          className={cn("hover:text-bad aria-expanded:text-bad", className)}
        >
          {words ? label : (icon ?? <Trash2 />)}
        </Button>
      }
    >
      {(close) => (
        <DeleteForm
          {...form}
          submitLabel={submitLabel}
          onDelete={async () => {
            await onDelete();
            return () => {
              close();
              toast.success(done);
              onDone?.();
            };
          }}
        />
      )}
    </AppDialog>
  );
}
