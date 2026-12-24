"use client";

import { ActionButton } from "@/components/action-button";
import { AddModuleDialog } from "@/components/add-module-dialog";
import { PlusIcon } from "@/components/icons/plus";

export function AddModuleButton({ workspaceId }: { workspaceId: string }) {
  return <AddModuleDialog workspaceId={workspaceId} trigger={<ActionButton icon={PlusIcon}>Add module</ActionButton>} />;
}
