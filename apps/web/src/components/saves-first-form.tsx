"use client";

import type { ReactNode } from "react";
import { DialogHeading, FormFooter } from "@/components/app-dialog";
import { ErrorNote } from "@/components/error-note";
import { DialogBody, DialogSheet } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { editsLanded } from "@/hooks/use-lands-before-version";

type Props = {
  title: string;
  description: string;
  submitLabel: string;
  /** What the dialog's foot says beside the buttons. */
  note?: string;
  /** What the guide knows the main button by. */
  guide?: string;
  /** Asks the helper for the change. What it returns runs once that is done and the dialog is closed. */
  change: () => Promise<() => void>;
  close: () => void;
  children: ReactNode;
};

/** The form of a dialog that asks before the whole module changes, such as to an older version. The helper saves the work of now as a version first. */
export function SavesFirstForm({ title, description, submitLabel, note, guide, change, close, children }: Props) {
  const action = useAction();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        action.run(async () => {
          // Every edit made before goes into the version that keeps the work, also one still on its way.
          await editsLanded();
          const finish = await change();
          return () => {
            close();
            finish();
          };
        });
      }}
    >
      <DialogSheet>
        <DialogHeading title={title} description={description} />
        <DialogBody>
          {children}
          <ErrorNote>{action.error}</ErrorNote>
        </DialogBody>
      </DialogSheet>
      <FormFooter guide={guide} submitLabel={submitLabel} disabled={action.pending} note={note} />
    </form>
  );
}
