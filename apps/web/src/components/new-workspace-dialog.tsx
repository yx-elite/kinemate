"use client";

import { NAME_MAX, OpenedWorkspace, workspaceNameProblem } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { useState } from "react";
import { AppDialog, FormFooter, SplitSheet, type WorkspaceDialog } from "@/components/app-dialog";
import { FolderBrowser } from "@/components/folder-browser";
import { FolderPicture } from "@/components/home/folder-picture";
import { NameField } from "@/components/name-field";
import { Slide } from "@/components/reveal";
import { SavedIn } from "@/components/saved-in";
import { Button } from "@/components/ui/button";
import { DialogBody } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { useParentFolder } from "@/hooks/use-parent-folder";
import { api } from "@/lib/api";
import { workspaceHref } from "@/lib/hrefs";

/** Makes a workspace and goes to it, or gives it to `onDone`. */
export function NewWorkspaceDialog({ trigger, open, onOpenChange, onDone }: WorkspaceDialog) {
  const [browsing, setBrowsing] = useState(false);
  return (
    <AppDialog trigger={trigger} size={browsing ? "list" : "path"} open={open} onOpenChange={(next) => (next && setBrowsing(false), onOpenChange?.(next))}>
      {(close, goTo) => <NewWorkspaceForm onMade={(workspace) => (onDone ? () => (close(), onDone(workspace)) : goTo(workspaceHref(workspace.id)))} browsing={browsing} setBrowsing={setBrowsing} />}
    </AppDialog>
  );
}

/** The name of a new workspace, on its folder as you type it, and where that folder goes. Change turns the dialog to the folders of this computer. */
function NewWorkspaceForm({ onMade, browsing, setBrowsing }: { onMade: (workspace: OpenedWorkspace) => () => void; browsing: boolean; setBrowsing: (browsing: boolean) => void }) {
  const [name, setName] = useState("");
  const [parent, setParent] = useParentFolder();
  const action = useAction();
  const problem = name.trim() ? workspaceNameProblem(name) : null;
  return (
    <div className="overflow-clip">
      <Slide id={browsing ? "folders" : "name"} direction={browsing ? 1 : -1}>
        {/* The folders have their full width at once, so no line breaks anew while the dialog grows. */}
        <div className={cn(browsing && "sm:w-[630px]")}>
          {browsing ? (
            <FolderBrowser
              title={t("shell.newWorkspace.folder.title")}
              mode="choose"
              start={parent || undefined}
              cancelLabel={t("common.back")}
              confirmLabel={t("shell.newWorkspace.folder.submit")}
              onCancel={() => setBrowsing(false)}
              onConfirm={async (folder) => () => {
                setParent(folder);
                setBrowsing(false);
              }}
            />
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                action.run(async () => {
                  const workspace = await api.post("workspaces", OpenedWorkspace, { parent, name });
                  return onMade(workspace);
                });
              }}
            >
              <SplitSheet side={<FolderPicture name={name} />} title={t("shell.newWorkspace.title")}>
                <DialogBody>
                  <NameField
                    label={t("shell.newWorkspace.name")}
                    value={name}
                    onChange={(value) => {
                      setName(value);
                      action.clearError();
                    }}
                    problem={problem ?? action.error}
                    placeholder={t("shell.newWorkspace.nameExample")}
                    most={NAME_MAX}
                  />
                  <div className="-mt-1 flex min-h-7 min-w-0 items-center justify-between gap-1 text-xs text-muted-foreground">
                    {parent ? <SavedIn folder={parent} /> : <span className="truncate">{t(parent === undefined ? "shell.newWorkspace.findingFolder" : "shell.newWorkspace.noFolder")}</span>}
                    {/* Pulled out by its padding, so its word ends where the field does. */}
                    <Button type="button" variant="link" size="sm" className="-mr-1 px-1 text-xs text-foreground" disabled={parent === undefined} onClick={() => setBrowsing(true)}>
                      {t("common.change")}
                    </Button>
                  </div>
                </DialogBody>
              </SplitSheet>
              <FormFooter submitLabel={t("shell.newWorkspace.submit")} disabled={!name.trim() || !!problem || !parent || action.pending} />
            </form>
          )}
        </div>
      </Slide>
    </div>
  );
}
