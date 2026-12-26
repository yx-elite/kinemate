"use client";

import { t } from "@kinemate/words";
import { type ReactNode, useState } from "react";
import { DialogHeading, FormFooter } from "@/components/app-dialog";
import { ErrorNote } from "@/components/error-note";
import { NameField } from "@/components/name-field";
import { DialogBody, DialogSheet } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";

type Props = {
  title: string;
  description?: string;
  /** What deleting does, in a sentence or two. */
  children: ReactNode;
  submitLabel: string;
  /** For what can't come back: the red button works only once this name is typed. */
  typeToConfirm?: string;
  /** Deletes, then hands back what to do next, such as closing the dialog. */
  onDelete: () => Promise<() => void>;
};

/** The inside of a dialog that asks before deleting, with the red delete button. */
export function DeleteForm({ title, description, children, submitLabel, typeToConfirm, onDelete }: Props) {
  const action = useAction();
  const [typed, setTyped] = useState("");
  const confirmed = typeToConfirm === undefined || typed.trim() === typeToConfirm;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (confirmed) action.run(onDelete);
      }}
    >
      <DialogSheet>
        <DialogHeading title={title} description={description} />
        <DialogBody>
          <p className="text-sm text-pretty">{children}</p>
          {typeToConfirm !== undefined && (
            <NameField label={t("shell.typeToConfirm", { name: typeToConfirm })} value={typed} onChange={setTyped} placeholder={typeToConfirm} />
          )}
          <ErrorNote>{action.error}</ErrorNote>
        </DialogBody>
      </DialogSheet>
      <FormFooter submitLabel={submitLabel} disabled={action.pending || !confirmed} destructive />
    </form>
  );
}
