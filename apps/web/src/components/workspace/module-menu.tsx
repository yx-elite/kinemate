"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ActionMenu } from "@/components/action-menu";
import { AppDialog } from "@/components/app-dialog";
import { useBuilder } from "@/components/builder-state";
import { DeleteForm } from "@/components/delete-form";
import { api } from "@/lib/api";
import { moduleHref, workspaceHref } from "@/lib/hrefs";
import { windowId } from "@/lib/window-id";

/**
 * The "..." menu of a module, in its page header. Only the window that builds can delete it, like
 * every other change to the module.
 */
export function ModuleMenu({ workspaceId, module }: { workspaceId: string; module: { id: string; name: string } }) {
  const router = useRouter();
  const { canEdit } = useBuilder();
  const [deleting, setDeleting] = useState(false);
  return (
    <>
      {/* On a phone the header's buttons share the row; this one keeps its size. */}
      <ActionMenu
        label={`More actions for ${module.name}`}
        className="-mr-1.5 self-center max-sm:flex-none!"
        groups={[[{ label: "Delete module", icon: Trash2, danger: true, soon: canEdit ? undefined : "Build first", onSelect: () => setDeleting(true) }]]}
      />
      <AppDialog open={deleting} onOpenChange={setDeleting}>
        {(close) => (
          <DeleteForm
            title={`Delete ${module.name}?`}
            description={`Its folder is modules/${module.id}.`}
            submitLabel="Delete module"
            typeToConfirm={module.name}
            onDelete={async () => {
              await api.delete(moduleHref(workspaceId, module.id).slice(1), { window: windowId() });
              return () => {
                toast.success(`Deleted ${module.name}`);
                close();
                router.push(workspaceHref(workspaceId));
              };
            }}
          >
            This deletes the module with all its STEP files and versions, for everyone who opens this workspace. It can&apos;t be undone.
          </DeleteForm>
        )}
      </AppDialog>
    </>
  );
}
