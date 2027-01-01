"use client";

import { NAME_MAX, OpenedWorkspace, workspaceNameProblem } from "@kinemate/schema";
import { t, told } from "@kinemate/words";
import { useRef, useState } from "react";
import { AppDialog } from "@/components/app-dialog";
import { FolderBrowser } from "@/components/folder-browser";
import { SampleRow } from "@/components/guide/sample-row";
import type { useSample } from "@/components/guide/use-sample";
import { OpenFolderDialog } from "@/components/open-folder-dialog";
import { useSavedChoices } from "@/components/saved-choices";
import { StepPicker } from "@/components/step-slot";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { sendingWords, useNewModule } from "@/hooks/use-new-module";
import { useParentFolder } from "@/hooks/use-parent-folder";
import { api } from "@/lib/api";
import { fileSize } from "@/lib/file-size";
import { moduleHref } from "@/lib/hrefs";
import { isStepFile, nameFromFile } from "@/lib/import-step";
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
  const { choose: save } = useSavedChoices();
  const made = useRef<{ workspace: string; of: string }>(null);
  const { make, sent, stop, forget } = useNewModule();
  // Whether the file is still wanted, for a workspace that is made after a Cancel.
  const wanted = useRef(false);

  function choose(next: File) {
    action.clearError();
    if (!isStepFile(next.name)) {
      setRefused(t("machine.notStep"));
      return;
    }
    setRefused(undefined);
    setFile(next);
    setName(nameFromFile(next.name));
  }

  function drop() {
    wanted.current = false;
    stop();
    action.clearError();
    setFile(undefined);
  }

  const open = (onOpen: (href: string) => void) =>
    action.run(async () => {
      if (!file || !parent) return;
      wanted.current = true;
      const of = [parent, name.trim()].join("\n");
      if (made.current?.of !== of) {
        made.current = { workspace: (await api.post("workspaces", OpenedWorkspace, { parent, name })).id, of };
        forget();
      }
      if (!wanted.current) return;
      const { workspace } = made.current;
      const added = await make(workspace, nameFromFile(file.name) || name, file);
      if (!added) return;
      // The guide goes on with your own machine.
      await save({ guide: { workspaceId: workspace, moduleId: added, done: [], hidden: false } });
      return () => onOpen(moduleHref(workspace, added));
    });

  const problem = file && name.trim() ? workspaceNameProblem(name) : null;
  return { file, choose, drop, name, setName, problem, parent, setParent, sent, open, busy: action.pending, error: refused ?? action.error, ready: !!file && !!parent && !!name.trim() && !problem && !action.pending };
}

type FirstMachine = ReturnType<typeof useFirstMachine>;

/**
 * The last step: your own STEP file, straight into the app. Or the sample machine, a colleague's folder, or a look around first. Once you chose a
 * file it asks one more thing, the workspace's name.
 */
export function machineView(machine: FirstMachine, sample: ReturnType<typeof useSample>, onFile: (file: File) => void, onOpen: (href: string) => void): StepView {
  const { file, sent, busy, problem } = machine;
  if (!file) {
    return {
      id: "machine",
      title: t("welcome.machine.title"),
      text: t("welcome.machine.text"),
      fields: (
        <>
          <StepPicker title={t("welcome.machine.drop")} detail={t("welcome.machine.choose")} disabled={sample.busy !== undefined} onFile={onFile} className="slot-in h-44 w-full" />
          {/* With nothing beside them, the words stand in the middle. */}
          <div className="mt-5 mb-1.5 flex justify-between px-2 text-xs text-muted-foreground has-[>p:only-child]:justify-center">
            <p>{t("guide.sample.noFile")}</p>
            {sample.more && (
              <Button variant="link" size="sm" disabled={busy || sample.busy !== undefined} className="h-4 min-h-0 px-0 text-xs disabled:opacity-50" onClick={() => onOpen("/library")}>
                {t("library.browse")}
              </Button>
            )}
          </div>
          <SampleRow machine={sample} disabled={busy} onClick={() => void sample.start(onOpen)} />
        </>
      ),
      busy: busy || sample.busy !== undefined,
      error: machine.error ?? sample.error,
      others: sample.busy === "downloading" ? (
        <OtherWay label={t("common.cancel")} onClick={sample.cancel} />
      ) : (
        <>
          <OpenFolderDialog
            trigger={
              <Button variant="quiet" size="sm">
                {t("welcome.machine.shared")}
              </Button>
            }
          />
          <OtherWay label={t("welcome.machine.lookAround")} onClick={() => onOpen("/")} />
        </>
      ),
    };
  }
  const next = { label: sendingWords(sent, t("welcome.workspace.open")), disabled: !machine.ready, onClick: () => machine.open(onOpen) };
  return {
    id: "name",
    title: t("welcome.workspace.title"),
    text: `${file.name} · ${fileSize(file.size)}`,
    fields: (
      <>
        <NameForm onEnter={next}>
          <Input aria-label={t("welcome.workspace.name")} value={machine.name} onChange={(event) => machine.setName(event.target.value)} placeholder={t("welcome.workspace.example")} maxLength={NAME_MAX} autoComplete="off" spellCheck={false} autoFocus aria-invalid={!!problem} disabled={busy} className="welcome-name" />
        </NameForm>
        <Folder machine={machine} />
      </>
    ),
    busy,
    error: machine.error ?? (problem ? told(problem) : undefined),
    next,
    others: busy && <OtherWay label={t("common.cancel")} onClick={machine.drop} />,
  };
}

/** Where the workspace goes, in one quiet line: the folder's own name, its whole path when you point at it, and Change. */
function Folder({ machine: { parent, setParent, busy } }: { machine: FirstMachine }) {
  return (
    <p className="mt-3 flex h-7 items-center justify-center text-[13px] text-muted-foreground">
      <span className="truncate" data-says={parent}>
        {parent ? t("shell.newWorkspace.savedIn", { folder: folderName(parent) }) : t("shell.newWorkspace.noFolder")}
      </span>
      <AppDialog
        size="list"
        trigger={
          <Button variant="link" size="sm" className="px-2 text-foreground" disabled={busy || parent === undefined}>
            {t("common.change")}
          </Button>
        }
      >
        {(close) => (
          <FolderBrowser
            title={t("shell.newWorkspace.folder.title")}
            mode="choose"
            start={parent || undefined}
            confirmLabel={t("shell.newWorkspace.folder.submit")}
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
