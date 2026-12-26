"use client";

import { OpenedWorkspace } from "@kinemate/schema";
import { t } from "@kinemate/words";
import type { ReactElement } from "react";
import { AppDialog } from "@/components/app-dialog";
import { FolderBrowser } from "@/components/folder-browser";
import { api } from "@/lib/api";
import { workspaceHref } from "@/lib/hrefs";

/** Opens a workspace folder that isn't on the recent list, such as one a colleague shared. */
export function OpenFolderDialog({ trigger }: { trigger: ReactElement }) {
  return (
    <AppDialog trigger={trigger} size="list">
      {(close, goTo) => (
        <FolderBrowser
          title={t("shell.openWorkspace.title")}
          description={t("shell.openWorkspace.about")}
          mode="open"
          confirmLabel={t("shell.openWorkspace.submit")}
          onCancel={close}
          onConfirm={async (folder) => {
            const workspace = await api.post("workspaces/open", OpenedWorkspace, { path: folder });
            return goTo(workspaceHref(workspace.id));
          }}
        />
      )}
    </AppDialog>
  );
}
