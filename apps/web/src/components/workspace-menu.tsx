"use client";

import type { WorkspaceCard } from "@kinemate/schema";
import { ArrowUpRight, Copy, FolderOpen, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { type Action, ActionMenu } from "@/components/action-menu";
import { AppDialog } from "@/components/app-dialog";
import { DeleteForm } from "@/components/delete-form";
import { api } from "@/lib/api";
import { workspaceHref } from "@/lib/hrefs";

type Props = {
  workspace: Pick<WorkspaceCard, "id" | "name" | "path">;
  /** On a card, the menu also offers Open. */
  withOpen?: boolean;
  /** Inside the workspace, removing or deleting it leads back home. */
  leaveOnRemove?: boolean;
  className?: string;
};

/** The "..." menu of a workspace: on its card and in its side panel. */
export function WorkspaceMenu({ workspace, withOpen, leaveOnRemove, className }: Props) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const leave = () => (leaveOnRemove ? router.push("/") : router.refresh());

  async function copyPath() {
    try {
      await navigator.clipboard.writeText(workspace.path);
      toast.success("Path copied");
    } catch {
      toast.error("Kinemate couldn't copy the path.");
    }
  }

  async function remove() {
    try {
      await api.delete(`workspaces/recent/${workspace.id}`);
      toast.success(`${workspace.name} is off your list. Its folder is still there.`);
      leave();
    } catch (failure) {
      toast.error((failure as Error).message);
    }
  }

  const open: Action[] = withOpen ? [{ label: "Open", icon: ArrowUpRight, onSelect: () => router.push(workspaceHref(workspace.id)) }] : [];
  return (
    <>
      <ActionMenu
        label={`More actions for ${workspace.name}`}
        className={className}
        groups={[
          [...open, { label: revealLabel(), icon: FolderOpen, soon: "Soon" }, { label: "Copy path", icon: Copy, onSelect: copyPath }],
          [
            { label: "Remove from list", icon: X, onSelect: remove },
            { label: "Delete workspace", icon: Trash2, danger: true, onSelect: () => setDeleting(true) },
          ],
        ]}
      />
      <AppDialog open={deleting} onOpenChange={setDeleting}>
        {(close) => (
          <DeleteForm
            title={`Delete ${workspace.name}?`}
            description={workspace.path}
            submitLabel="Delete workspace"
            typeToConfirm={workspace.name}
            onDelete={async () => {
              await api.delete(`workspaces/${workspace.id}`);
              return () => {
                toast.success(`Deleted ${workspace.name}`);
                close();
                leave();
              };
            }}
          >
            This deletes the workspace folder with every module, STEP file and version in it, for everyone who uses it. It can&apos;t be undone.
          </DeleteForm>
        )}
      </AppDialog>
    </>
  );
}

// The items only show in the browser, after a click, so the server's guess is never seen.
function revealLabel(): string {
  return typeof navigator !== "undefined" && navigator.userAgent.includes("Windows") ? "Show in Explorer" : "Show in Finder";
}
