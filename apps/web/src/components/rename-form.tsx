"use client";

import { type moduleNameProblem, NAME_MAX } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { type ReactNode, useState } from "react";
import { DialogHeading, FormFooter, SplitSheet } from "@/components/app-dialog";
import { NameField } from "@/components/name-field";
import { DialogBody, DialogSheet } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";

type Props = {
  title: string;
  /** What becomes of its folder, with the name as it is typed. */
  describe: (name: string) => string;
  /** The name as it is now. */
  name: string;
  problemOf: typeof moduleNameProblem;
  /** The same name may be saved again. */
  again?: boolean;
  /** Saves the new name, and gives what to do then: see `useRename`. */
  rename: (name: string) => Promise<() => void>;
  close: () => void;
  /** A picture at the left that shows the name as you type it. */
  side?: (name: string) => ReactNode;
};

/** The dialog that renames a module or a workspace. */
export function RenameForm({ title, describe, name: old, problemOf, again = false, rename, close, side }: Props) {
  const [name, setName] = useState(old);
  const action = useAction();
  const same = name.trim() === old;
  // A long name from before the limit stays fine until you change it.
  const problem = name.trim() && !same ? problemOf(name) : null;
  const description = describe(name);
  const field = (
    <DialogBody>
      <NameField
        label={t("common.name")}
        value={name}
        onChange={(value) => {
          setName(value);
          action.clearError();
        }}
        problem={problem ?? action.error}
        placeholder={old}
        most={NAME_MAX}
      />
    </DialogBody>
  );
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        action.run(async () => {
          const done = await rename(name);
          return () => {
            close();
            done();
          };
        });
      }}
    >
      {side ? (
        <SplitSheet side={side(name)} title={title} description={description}>
          {field}
        </SplitSheet>
      ) : (
        <DialogSheet>
          <DialogHeading title={title} description={description} />
          {field}
        </DialogSheet>
      )}
      <FormFooter submitLabel={t("common.rename")} disabled={!name.trim() || (same && !again) || !!problem || action.pending} />
    </form>
  );
}
