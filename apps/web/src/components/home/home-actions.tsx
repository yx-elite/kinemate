"use client";

import { ActionButton } from "@/components/action-button";
import { FolderOpenIcon } from "@/components/icons/folder-open";
import { PlusIcon } from "@/components/icons/plus";
import { NewWorkspaceDialog } from "@/components/new-workspace-dialog";
import { OpenFolderDialog } from "@/components/open-folder-dialog";

/** The two ways in: open a workspace folder that exists, or make a new one. The caller lays them out. */
export function HomeActions() {
  return (
    <>
      <OpenFolderDialog trigger={<ActionButton variant="raised" size="lg" icon={FolderOpenIcon}>Open folder…</ActionButton>} />
      <NewWorkspaceDialog trigger={<ActionButton size="lg" icon={PlusIcon}>New workspace</ActionButton>} />
    </>
  );
}
