"use client";

import { ModuleSummary, nameProblem, OpenedWorkspace } from "@kinemate/schema";
import { useRef, useState } from "react";
import { AppDialog } from "@/components/app-dialog";
import { FolderBrowser } from "@/components/folder-browser";
import { OpenFolderDialog } from "@/components/open-folder-dialog";
import { StepSlot } from "@/components/step-slot";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { useParentFolder } from "@/hooks/use-parent-folder";
import { api } from "@/lib/api";
import { fileSize } from "@/lib/file-size";
import { moduleHref } from "@/lib/hrefs";
import { importStep, isStepFile, NOT_STEP } from "@/lib/import-step";
import { windowId } from "@/lib/window-id";
import { NameForm, OtherWay, type StepView } from "./step-page";

/** The longest name taken from a file: a folder gets it too. */
const NAME_MAX = 60;

/** "Line_4 conveyor.step" gives "Line 4 conveyor". Signs a folder can't have become spaces. */
const nameFrom = (file: string) =>
  file
    .replace(/\.(step|stp)$/i, "")
    .replace(/[_<>:"/\\|?*.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX);

/**
 * The first machine: a STEP file, the name of the workspace it gets and the folder that goes in. `open` makes the workspace,
 * adds the machine as its first module and sends the file there, in one go. What was made stays made, so trying again after
 * a failed upload goes on from there.
 */
export function useFirstMachine() {
  const [file, setFile] = useState<File>();
  const [name, setName] = useState("");
  const [parent, setParent] = useParentFolder();
  const [sent, setSent] = useState<number>();
  const [refused, setRefused] = useState<string>();
  const action = useAction();
  const made = useRef<{ workspace: string; module?: string; of: string }>(null);
  const sending = useRef<AbortController>(null);

  function choose(next: File) {
    action.clearError();
    if (!isStepFile(next.name)) {
      setRefused(NOT_STEP);
      return;
    }
    setRefused(undefined);
    setFile(next);
    setName(nameFrom(next.name));
  }

  function drop() {
    sending.current?.abort();
    action.clearError();
    setFile(undefined);
  }

  const open = (onOpen: (href: string) => void) =>
    action.run(async () => {
      if (!file || !parent) return;
      const of = `${parent}\n${name.trim()}`;
      if (made.current?.of !== of) made.current = { workspace: (await api.post("workspaces", OpenedWorkspace, { parent, name })).id, of };
      const { workspace } = made.current;
      made.current.module ??= (await api.post(`workspaces/${workspace}/modules`, ModuleSummary, { name: nameFrom(file.name) || name, window: windowId() })).id;
      const { module } = made.current;
      const cancel = (sending.current = new AbortController());
      setSent(0);
      try {
        await importStep(workspace, module, file, { onProgress: setSent, signal: cancel.signal });
      } catch (failure) {
        if (cancel.signal.aborted) return;
        throw failure;
      } finally {
        setSent(undefined);
      }
      return () => onOpen(moduleHref(workspace, module));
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
      fields: <FilePlace onFile={onFile} />,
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
  const next = { label: sent === undefined ? "Open machine" : sent < 1 ? `Adding the file, ${Math.floor(sent * 100)} %` : "Opening…", disabled: !machine.ready, onClick: () => machine.open(onOpen) };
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
    error: machine.error ?? problem ?? undefined,
    next,
    others: busy && <OtherWay label="Cancel" onClick={machine.drop} />,
  };
}

/** The empty place for the file. */
function FilePlace({ onFile }: { onFile: (file: File) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={picker}
        type="file"
        accept=".step,.stp"
        aria-label="STEP file"
        hidden
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          event.target.value = "";
          if (chosen) onFile(chosen);
        }}
      />
      <StepSlot title="Drop your file here" detail="or click to choose it" onFile={onFile} onPick={() => picker.current?.click()} className="slot-in h-52 w-full" />
    </>
  );
}

/** Where the workspace goes, in one quiet line: the folder's own name, its whole path when you point at it, and Change. */
function Folder({ machine: { parent, setParent, busy } }: { machine: FirstMachine }) {
  return (
    <p className="mt-3 flex h-7 items-center justify-center text-[13px] text-muted-foreground">
      <span className="truncate" title={parent}>
        {parent ? `Saved in ${parent.split(/[\\/]/).filter(Boolean).at(-1) ?? parent}` : "No folder yet"}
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
