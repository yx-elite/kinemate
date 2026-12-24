"use client";

import { nameProblem, OpenedWorkspace } from "@kinemate/schema";
import { told } from "@kinemate/words";
import { useRef, useState } from "react";
import { AppDialog } from "@/components/app-dialog";
import { FolderBrowser } from "@/components/folder-browser";
import { OpenFolderDialog } from "@/components/open-folder-dialog";
import { StepPicker } from "@/components/step-slot";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { sendingWords, useNewModule } from "@/hooks/use-new-module";
import { useParentFolder } from "@/hooks/use-parent-folder";
import { api } from "@/lib/api";
import { fileSize } from "@/lib/file-size";
import { moduleHref } from "@/lib/hrefs";
import { isStepFile, nameFromFile, NOT_STEP } from "@/lib/import-step";
import { folderName } from "@/lib/module-facts";
import { NameForm, OtherWay, type StepView } from "./step-page";

/**
 * The first machine: a STEP file, the name of the workspace it gets and the folder that goes in. `open` makes the workspace,
 * adds the machine as its first module and sends the file there, in one go. What was made stays made, so trying again after
 * a failed upload goes on from there.
 */
export function useFirstMachine() {
  const [file, setFile] = useState<File>();
  const [name, setName] = useState("");
  const [parent, setParent] = useParentFolder();
  const [refused, setRefused] = useState<string>();
  const action = useAction();
  const made = useRef<{ workspace: string; of: string }>(null);
  const { make, sent, stop, forget } = useNewModule();

  function choose(next: File) {
    action.clearError();
    if (!isStepFile(next.name)) {
      setRefused(NOT_STEP);
      return;
    }
    setRefused(undefined);
    setFile(next);
    setName(nameFromFile(next.name));
  }

  function drop() {
    stop();
    action.clearError();
    setFile(undefined);
  }

  const open = (onOpen: (href: string) => void) =>
    action.run(async () => {
      if (!file || !parent) return;
      const of = `${parent}\n${name.trim()}`;
      if (made.current?.of !== of) {
        made.current = { workspace: (await api.post("workspaces", OpenedWorkspace, { parent, name })).id, of };
        forget();
      }
      const { workspace } = made.current;
      const added = await make(workspace, nameFromFile(file.name) || name, file);
      if (!added) return;
      return () => onOpen(moduleHref(workspace, added));
    });

  const problem = file && name.trim() ? nameProblem(name) : null;
  return { file, choose, drop, name, setName, problem, parent, setParent, sent, open, busy: action.pending, error: refused ?? action.error, ready: !!file && !!parent && !!name.trim() && !problem && !action.pending };
}

type FirstMachine = ReturnType<typeof useFirstMachine>;

/**
 * The last step: your own STEP file, straight into the app. Or a colleague's folder, or a look around first. Once you chose a
 * file it asks one more thing, the workspace's name.
 */
export function machineView(machine: FirstMachine, onFile: (file: File) => void, onOpen: (href: string) => void): StepView {
  const { file, sent, busy, problem } = machine;
  if (!file) {
    return {
      id: "machine",
      title: "Open your first machine",
      text: "A STEP file from any design program.",
      fields: <StepPicker title="Drop your file here" detail="or click to choose it" onFile={onFile} className="slot-in h-52 w-full" />,
      busy,
      error: machine.error,
      others: (
        <>
          <OpenFolderDialog
            trigger={
              <Button variant="quiet" size="sm">
                Open a shared folder
              </Button>
            }
          />
          <OtherWay label="Look around first" onClick={() => onOpen("/")} />
        </>
      ),
    };
  }
  const next = { label: sendingWords(sent, "Open machine"), disabled: !machine.ready, onClick: () => machine.open(onOpen) };
  return {
    id: "name",
    title: "Name your workspace",
    text: `${file.name} · ${fileSize(file.size)}`,
    fields: (
      <>
        <NameForm onEnter={next}>
          <Input aria-label="Workspace" value={machine.name} onChange={(event) => machine.setName(event.target.value)} placeholder="For example: Line 4" autoComplete="off" spellCheck={false} autoFocus aria-invalid={!!problem} disabled={busy} className="welcome-name" />
        </NameForm>
        <Folder machine={machine} />
      </>
    ),
    busy,
    error: machine.error ?? (problem ? told(problem) : undefined),
    next,
    others: busy && <OtherWay label="Cancel" onClick={machine.drop} />,
  };
}

/** Where the workspace goes, in one quiet line: the folder's own name, its whole path when you point at it, and Change. */
function Folder({ machine: { parent, setParent, busy } }: { machine: FirstMachine }) {
  return (
    <p className="mt-3 flex h-7 items-center justify-center text-[13px] text-muted-foreground">
      <span className="truncate" title={parent}>
        {parent ? `Saved in ${folderName(parent)}` : "No folder yet"}
      </span>
      <AppDialog
        wide
        trigger={
          <Button variant="link" size="sm" className="px-2 text-foreground" disabled={busy || parent === undefined}>
            Change
          </Button>
        }
      >
        {(close) => (
          <FolderBrowser
            title="Choose a folder"
            description="Pick the folder that will hold the new workspace."
            mode="choose"
            start={parent || undefined}
            confirmLabel="Use this folder"
            onCancel={close}
            onConfirm={async (folder) => () => {
              setParent(folder);
              close();
            }}
          />
        )}
      </AppDialog>
    </p>
  );
}
