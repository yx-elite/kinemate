"use client";

import { moduleIdFor, moduleNameProblem, NAME_MAX } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { type ReactElement, useState } from "react";
import { AppDialog, FormFooter, type GoTo, SplitSheet } from "@/components/app-dialog";
import { Button } from "@/components/ui/button";
import { SparklesIcon } from "@/components/icons/sparkles";
import { ErrorNote } from "@/components/error-note";
import { NameField } from "@/components/name-field";
import { StepPicker } from "@/components/step-slot";
import { DialogBody } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { sendingWords, useNewModule } from "@/hooks/use-new-module";
import { drawn } from "@/lib/drawn";
import { fileSize } from "@/lib/file-size";
import { designHref, moduleHref } from "@/lib/hrefs";
import { isStepFile, nameFromFile } from "@/lib/import-step";

export function AddModuleDialog({ workspaceId, trigger }: { workspaceId: string; trigger: ReactElement }) {
  return (
    <AppDialog trigger={trigger} size="form">
      {(_, goTo) => <AddModuleForm workspaceId={workspaceId} goTo={goTo} />}
    </AppDialog>
  );
}

/** A module is a name, and its STEP file when you have it: a file you drop also gives the name. Without one, the module's own page asks for it. */
export function AddModuleForm({ workspaceId, goTo }: { workspaceId: string; goTo: GoTo }) {
  const [file, setFile] = useState<File>();
  const [name, setName] = useState("");
  const [refused, setRefused] = useState<string>();
  const { make, made, sent } = useNewModule();
  const action = useAction();
  const problem = name.trim() ? moduleNameProblem(name) : null;
  const folder = moduleIdFor(name);
  // A trial: the helper says on the page whether it is on.
  const makes = typeof document !== "undefined" && document.documentElement.dataset.make !== undefined;

  function choose(next: File) {
    action.clearError();
    if (!isStepFile(next.name)) {
      setRefused(t("machine.notStep"));
      return;
    }
    setRefused(undefined);
    // A name you typed stays, and so does that of a module already made. One that came from the file before goes with it.
    if (!made && (!name.trim() || (file && name === nameFromFile(file.name)))) setName(nameFromFile(next.name));
    setFile(next);
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        action.run(async () => {
          const added = await make(workspaceId, name, file);
          if (added) return goTo(moduleHref(workspaceId, added));
        });
      }}
    >
      <SplitSheet
        side={<StepPicker title={file?.name ?? t("shell.addModule.drop")} detail={file ? t("shell.addModule.chosen", { size: fileSize(file.size) }) : t("shell.addModule.orClick")} disabled={action.pending} onFile={choose} className="dialog-drop min-h-[212px] px-3" />}
        title={t("shell.addModule.title")}
        description={t("shell.addModule.about")}
      >
        <DialogBody>
          <NameField
            label={t("shell.addModule.name")}
            value={name}
            onChange={(value) => {
              setName(value);
              action.clearError();
            }}
            problem={problem ?? action.error}
            placeholder={t("shell.addModule.nameExample")}
            most={NAME_MAX}
            disabled={action.pending || made}
          />
          <ErrorNote>{refused}</ErrorNote>
          {makes && !file && (
            <Button
              type="button"
              variant="raised"
              className="w-fit"
              disabled={!!problem || action.pending}
              onClick={goTo(designHref(workspaceId, name.trim()))}
            >
              <SparklesIcon size={14} />
              {t("make.entry")}
            </Button>
          )}
        </DialogBody>
      </SplitSheet>
      <FormFooter
        submitLabel={sendingWords(sent, t("shell.addModule.submit"))}
        disabled={!name.trim() || !!problem || action.pending}
        note={
          folder && (
            <span className="truncate">{drawn("shell.addModule.folder", { folder: <code className="font-mono">modules/{folder}</code> })}</span>
          )
        }
      />
    </form>
  );
}
