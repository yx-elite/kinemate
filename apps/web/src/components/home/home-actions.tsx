"use client";

import { t } from "@kinemate/words";
import { ActionButton } from "@/components/action-button";
import { FolderOpenIcon } from "@/components/icons/folder-open";
import { PlusIcon } from "@/components/icons/plus";
import { NewWorkspaceDialog } from "@/components/new-workspace-dialog";
import { OpenFolderDialog } from "@/components/open-folder-dialog";

/** The two ways in: open a workspace folder that exists, or make a new one. The caller lays them out. */
export function HomeActions() {
  return (
    <>
      <OpenFolderDialog trigger={<ActionButton variant="raised" icon={FolderOpenIcon}>{t("home.openFolder")}</ActionButton>} />
      <NewWorkspaceDialog trigger={<ActionButton icon={PlusIcon}>{t("home.newWorkspace")}</ActionButton>} />
    </>
  );
}
