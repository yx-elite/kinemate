"use client";

import { FolderListing, nameProblem, OpenedWorkspace } from "@kinemate/schema";
import { useRouter } from "next/navigation";
import { type ReactElement, useEffect, useId, useState } from "react";
import { AppDialog, DialogHeading, FormFooter } from "@/components/app-dialog";
import { FolderBrowser } from "@/components/folder-browser";
import { NameField } from "@/components/name-field";
import { Button } from "@/components/ui/button";
import { DialogBody } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/api";
import { workspaceHref } from "@/lib/hrefs";

export function NewWorkspaceDialog({ trigger }: { trigger: ReactElement }) {
  return <AppDialog trigger={trigger} wide>{(close) => <NewWorkspaceForm close={close} />}</AppDialog>;
}

function NewWorkspaceForm({ close }: { close: () => void }) {
  const router = useRouter();
  const folderLabel = useId();
  const [name, setName] = useState("");
  const [parent, setParent] = useState<string>();
  const [browsing, setBrowsing] = useState(false);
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
      <>
        <DialogHeading title="Choose a folder" description="Pick the folder that will hold the new workspace." />
        <FolderBrowser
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
      </>
    );
  }

  const problem = name.trim() ? nameProblem(name) : null;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        action.run(async () => {
          const workspace = await api.post("workspaces", OpenedWorkspace, { parent, name });
          return () => {
            close();
            router.push(workspaceHref(workspace.id));
          };
        });
      }}
    >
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
            <Input readOnly value={parent ?? ""} placeholder="Finding your default folder…" aria-labelledby={folderLabel} className="h-10 bg-shell px-3 font-mono text-[13px] md:text-[13px]" />
            <Button type="button" variant="outline" className="h-10" disabled={parent === undefined} onClick={() => setBrowsing(true)}>
              Change
            </Button>
          </div>
          <p className="min-h-[18px] text-[12.5px] break-all text-muted-foreground">
            {parent && name.trim() && !problem && (
              <>
                Kinemate will make <span className="font-mono">{shownFolder(parent, name)}</span>
              </>
            )}
          </p>
        </div>
      </DialogBody>
      <FormFooter submitLabel="Create workspace" disabled={!name.trim() || !!problem || !parent || action.pending} />
    </form>
  );
}

// Shown only, never used as a real path: the helper makes the real one.
function shownFolder(parent: string, name: string): string {
  const separator = parent.includes("\\") ? "\\" : "/";
  return `${parent.replace(/[\\/]+$/, "")}${separator}${name.trim()}.kinemate`;
}
