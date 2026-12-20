"use client";

import { CODE_FIELD } from "@/components/code-field";
import { FolderListing, nameProblem, OpenedWorkspace } from "@kinemate/schema";
import { type ReactElement, useEffect, useId, useState } from "react";
import { AppDialog, DialogHeading, FormFooter, type GoTo } from "@/components/app-dialog";
import { FolderBrowser } from "@/components/folder-browser";
import { NameField } from "@/components/name-field";
import { Button } from "@/components/ui/button";
import { DialogBody, DialogSheet } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/api";
import { workspaceHref } from "@/lib/hrefs";

export function NewWorkspaceDialog({ trigger }: { trigger: ReactElement }) {
  const [browsing, setBrowsing] = useState(false);
  return (
    <AppDialog trigger={trigger} wide={browsing} onOpenChange={(open) => !open && setBrowsing(false)}>
      {(_, goTo) => <NewWorkspaceForm goTo={goTo} browsing={browsing} setBrowsing={setBrowsing} />}
    </AppDialog>
  );
}

function NewWorkspaceForm({ goTo, browsing, setBrowsing }: { goTo: GoTo; browsing: boolean; setBrowsing: (browsing: boolean) => void }) {
  const folderLabel = useId();
  const [name, setName] = useState("");
  const [parent, setParent] = useState<string>();
  const action = useAction();

  useEffect(() => {
    // Start in the default folder. If the helper can't find it, the person picks one with Change.
    api.get("folders", FolderListing).then(
      (listing) => setParent((chosen) => chosen ?? listing.path),
      () => setParent((chosen) => chosen ?? ""),
    );
  }, []);

  if (browsing) {
    return (
      <FolderBrowser
        title="Choose a folder"
        description="Pick the folder that will hold the new workspace."
        mode="choose"
        start={parent || undefined}
        cancelLabel="Back"
        confirmLabel="Use this folder"
        onCancel={() => setBrowsing(false)}
        onConfirm={async (folder) => () => {
          setParent(folder);
          setBrowsing(false);
        }}
      />
    );
  }

  const problem = name.trim() ? nameProblem(name) : null;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        action.run(async () => {
          const workspace = await api.post("workspaces", OpenedWorkspace, { parent, name });
          return goTo(workspaceHref(workspace.id));
        });
      }}
    >
      <DialogSheet>
        <DialogHeading title="New workspace" description="A workspace is one folder for one customer job. It holds the machine's modules, such as Infeed or Gripper." />
        <DialogBody>
          <NameField
            label="Name"
            value={name}
            onChange={(value) => {
              setName(value);
              action.clearError();
            }}
            problem={problem ?? action.error}
            placeholder="For example: Line 4 conveyor"
          />
          <div className="grid gap-1.5">
            <span id={folderLabel} className="text-[13px] font-medium">
              Folder
            </span>
            <div className="flex gap-2">
              <Input readOnly value={parent ?? ""} placeholder="Finding your default folder…" aria-labelledby={folderLabel} className={CODE_FIELD} />
              <Button type="button" variant="raised" disabled={parent === undefined} onClick={() => setBrowsing(true)}>
                Change
              </Button>
            </div>
            {parent && name.trim() && !problem && (
              <p className="text-[12.5px] break-all text-muted-foreground">
                Kinemate will make <code className="font-mono">{shownFolder(parent, name)}</code>
              </p>
            )}
          </div>
        </DialogBody>
      </DialogSheet>
      <FormFooter submitLabel="Create workspace" disabled={!name.trim() || !!problem || !parent || action.pending} />
    </form>
  );
}

// Shown only, never used as a real path: the helper makes the real one.
function shownFolder(parent: string, name: string): string {
  const separator = parent.includes("\\") ? "\\" : "/";
  return `${parent.replace(/[\\/]+$/, "")}${separator}${name.trim()}.kinemate`;
}
