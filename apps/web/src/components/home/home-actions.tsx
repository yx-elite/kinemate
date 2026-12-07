"use client";

import { ActionButton } from "@/components/action-button";
import { FolderOpenIcon } from "@/components/icons/folder-open";
import { PlusIcon } from "@/components/icons/plus";
import { NewWorkspaceDialog } from "@/components/new-workspace-dialog";
import { OpenFolderDialog } from "@/components/open-folder-dialog";

/** The two ways in: open a workspace folder that exists, or make a new one. */
export function HomeActions({ size = "lg" }: { size?: "lg" | "default" }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <OpenFolderDialog trigger={<ActionButton variant="outline" size={size} icon={FolderOpenIcon}>Open folder…</ActionButton>} />
      <NewWorkspaceDialog trigger={<ActionButton size={size} icon={PlusIcon}>New workspace</ActionButton>} />
    </div>
  );
}
