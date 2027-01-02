"use client";

import { OpenedWorkspace } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { AppDialog, type WorkspaceDialog } from "@/components/app-dialog";
import { FolderBrowser } from "@/components/folder-browser";
import { api } from "@/lib/api";
import { workspaceHref } from "@/lib/hrefs";

/** Opens a workspace folder that isn't on the recent list, such as one a colleague shared, and goes to it, or gives it to `onDone`. */
export function OpenFolderDialog({ trigger, open, onOpenChange, onDone }: WorkspaceDialog) {
  return (
    <AppDialog trigger={trigger} open={open} onOpenChange={onOpenChange} size="list">
      {(close, goTo) => (
        <FolderBrowser
          title={t("shell.openWorkspace.title")}
          description={t("shell.openWorkspace.about")}
          mode="open"
          confirmLabel={t("shell.openWorkspace.submit")}
          onCancel={close}
          onConfirm={async (folder) => {
            const workspace = await api.post("workspaces/open", OpenedWorkspace, { path: folder });
            return onDone ? () => (close(), onDone(workspace)) : goTo(workspaceHref(workspace.id));
          }}
        />
      )}
    </AppDialog>
  );
}
