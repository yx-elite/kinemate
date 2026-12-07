"use client";

import { OpenedWorkspace } from "@kinemate/schema";
import { useRouter } from "next/navigation";
import type { ReactElement } from "react";
import { AppDialog, DialogHeading } from "@/components/app-dialog";
import { FolderBrowser } from "@/components/folder-browser";
import { api } from "@/lib/api";
import { workspaceHref } from "@/lib/hrefs";

/** Opens a workspace folder that isn't on the recent list, such as one a colleague shared. */
export function OpenFolderDialog({ trigger }: { trigger: ReactElement }) {
  const router = useRouter();
  return (
    <AppDialog trigger={trigger} wide>
      {(close) => (
        <>
          <DialogHeading title="Open a workspace" description="Pick a folder that ends in .kinemate, or paste its path, such as a folder on a network share." />
          <FolderBrowser
            mode="open"
            confirmLabel="Open workspace"
            onCancel={close}
            onConfirm={async (folder) => {
              const workspace = await api.post("workspaces/open", OpenedWorkspace, { path: folder });
              return () => {
                close();
                router.push(workspaceHref(workspace.id));
              };
            }}
          />
        </>
      )}
    </AppDialog>
  );
}
