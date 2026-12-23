"use client";

import { pinOf, type WorkspaceCard } from "@kinemate/schema";
import { ArrowUpRight, Copy, FolderOpen, Pin, PinOff, Plus, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { type Action, RowMenu } from "@/components/action-menu";
import { AddModuleForm } from "@/components/add-module-dialog";
import { AppDialog } from "@/components/app-dialog";
import { DeleteForm } from "@/components/delete-form";
import { usePins } from "@/hooks/use-pins";
import { api } from "@/lib/api";
import { workspaceHref } from "@/lib/hrefs";
import { namesChanged } from "@/lib/module-signals";

type Props = {
  workspace: Pick<WorkspaceCard, "id" | "name" | "path">;
  /** On a card, the menu also offers Open. */
  withOpen?: boolean;
  /** Inside the workspace, removing or deleting it leads back home. */
  leaveOnRemove?: boolean;
  className?: string;
  /** A row or a card that also opens the menu with a right-click: see `RowMenu`. */
  children?: (dots: ReactNode, open: boolean) => ReactNode;
};

/** The menu of a workspace: from its "..." or a right-click, on its card, its recent row and in its side panel. */
export function WorkspaceMenu({ workspace, withOpen, leaveOnRemove, className, children }: Props) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [adding, setAdding] = useState(false);
  const pin = usePinAction(pinOf(workspace.id));
  const leave = () => {
    namesChanged();
    if (leaveOnRemove) router.push("/");
    else router.refresh();
  };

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
      <RowMenu
        label={`More actions for ${workspace.name}`}
        className={className}
        groups={[
          [...open, { label: "Add module…", icon: Plus, onSelect: () => setAdding(true) }, pin],
          [showAction(`workspaces/${workspace.id}/show`), { label: "Copy path", icon: Copy, onSelect: () => copyPath(workspace.path) }],
          [
            { label: "Remove from list", icon: X, onSelect: remove },
            { label: "Delete workspace", icon: Trash2, danger: true, onSelect: () => setDeleting(true) },
          ],
        ]}
      >
        {children}
      </RowMenu>
      <AppDialog open={adding} onOpenChange={setAdding} split>
        {(_, goTo) => <AddModuleForm workspaceId={workspace.id} goTo={goTo} />}
      </AppDialog>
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

/** The menu row that pins a workspace or a module to the top of its list, or takes it off again. */
export function usePinAction(pin: string): Action {
  const { isPinned, toggle } = usePins();
  const pinned = isPinned(pin);
  return { label: pinned ? "Unpin" : "Pin to the top", icon: pinned ? PinOff : Pin, onSelect: () => toggle(pin) };
}

/** Copies a folder's path, and says whether that worked. */
export async function copyPath(path: string) {
  try {
    await navigator.clipboard.writeText(path);
    toast.success("Path copied");
  } catch {
    toast.error("Kinemate couldn't copy the path.");
  }
}

/** The menu row that shows a folder in Finder or Explorer. The helper opens it (`path`), as a page can't. */
export const showAction = (path: string): Action => ({
  label: revealLabel(),
  icon: FolderOpen,
  onSelect: () => void api.post(path, z.null(), {}).catch((failure: Error) => toast.error(failure.message)),
});

// The items only show in the browser, after a click, so the server's guess is never seen.
export function revealLabel(): string {
  return typeof navigator !== "undefined" && navigator.userAgent.includes("Windows") ? "Show in Explorer" : "Show in Finder";
}
