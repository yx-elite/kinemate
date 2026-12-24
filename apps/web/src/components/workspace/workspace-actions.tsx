"use client";

import { t } from "@kinemate/words";
import { ActionButton } from "@/components/action-button";
import { AddModuleDialog } from "@/components/add-module-dialog";
import { PlusIcon } from "@/components/icons/plus";

export function AddModuleButton({ workspaceId }: { workspaceId: string }) {
  return <AddModuleDialog workspaceId={workspaceId} trigger={<ActionButton icon={PlusIcon}>{t("workspace.addModule")}</ActionButton>} />;
}
