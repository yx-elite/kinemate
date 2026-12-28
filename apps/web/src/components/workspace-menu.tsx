"use client";

import { pinOf, type WorkspaceCard, workspaceNameProblem } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { ArrowUpRight, Copy, FolderOpen, Pencil, Pin, PinOff, Plus, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { type Action, RowMenu } from "@/components/action-menu";
import { AddModuleForm } from "@/components/add-module-dialog";
import { AppDialog } from "@/components/app-dialog";
import { DeleteForm } from "@/components/delete-form";
import { FolderPicture } from "@/components/home/folder-picture";
import { RenameForm } from "@/components/rename-form";
import { Tip } from "@/components/tip";
import { usePins } from "@/hooks/use-pins";
import { renamedWords, useRename } from "@/hooks/use-rename";
import { api, ApiError } from "@/lib/api";
import { workspaceHref } from "@/lib/hrefs";
import { namesChanged } from "@/lib/module-signals";
import { useWindows } from "@/lib/shortcuts";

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
  const [renaming, setRenaming] = useState(false);
  const pin = usePinAction(pinOf(workspace.id));
  const leave = () => {
    namesChanged();
    if (leaveOnRemove) router.push("/");
    else router.refresh();
  };

  async function remove() {
    try {
      await api.delete(`workspaces/recent/${workspace.id}`);
      toast.success(t("shell.workspaceMenu.removed", { name: workspace.name }));
      leave();
    } catch (failure) {
      toast.error((failure as Error).message);
    }
  }

  const open: Action[] = withOpen ? [{ label: t("common.open"), icon: ArrowUpRight, onSelect: () => router.push(workspaceHref(workspace.id)) }] : [];
  return (
    <>
      <RowMenu
        label={t("shell.workspaceMenu.label", { name: workspace.name })}
        className={className}
        groups={[
          [...open, { label: t("shell.workspaceMenu.addModule"), icon: Plus, onSelect: () => setAdding(true) }, pin, { label: t("shell.workspaceMenu.rename"), icon: Pencil, onSelect: () => setRenaming(true) }],
          [showAction(`workspaces/${workspace.id}/show`), { label: t("shell.workspaceMenu.copyPath"), icon: Copy, onSelect: () => copyPath(workspace.path) }],
          [
            { label: t("shell.workspaceMenu.remove"), icon: X, onSelect: remove },
            { label: t("shell.workspaceMenu.delete"), icon: Trash2, danger: true, onSelect: () => setDeleting(true) },
          ],
        ]}
      >
        {children}
      </RowMenu>
      <AppDialog open={adding} onOpenChange={setAdding} size="form">
        {(_, goTo) => <AddModuleForm workspaceId={workspace.id} goTo={goTo} />}
      </AppDialog>
      <AppDialog open={renaming} onOpenChange={setRenaming} size="form">
        {(close) => <RenameWorkspace workspace={workspace} close={close} />}
      </AppDialog>
      <AppDialog open={deleting} onOpenChange={setDeleting}>
        {(close) => deleting && <DeleteWorkspaceForm workspace={workspace} close={close} leave={leave} />}
      </AppDialog>
    </>
  );
}

/** Moves a workspace to the Trash, or asks to delete permanently if the Trash can't take it. */
function DeleteWorkspaceForm({ workspace, close, leave }: { workspace: Props["workspace"]; close: () => void; leave: () => void }) {
  const windows = useWindows();
  const [permanent, setPermanent] = useState(false);

  if (permanent) {
    return (
      <DeleteForm
        key="permanent"
        title={t("shell.deleteWorkspace.permanent.title", { name: workspace.name })}
        submitLabel={t("shell.deleteWorkspace.permanent.submit")}
        focusCancel
        onDelete={async () => {
          await api.delete(`workspaces/${workspace.id}`, { permanent: true });
          return () => {
            toast.success(t("shell.deleteWorkspace.permanent.done", { name: workspace.name }));
            close();
            leave();
          };
        }}
      >
        {t(windows ? "shell.deleteWorkspace.permanent.aboutRecycleBin" : "shell.deleteWorkspace.permanent.aboutTrash")}
      </DeleteForm>
    );
  }

  return (
    <DeleteForm
      key="trash"
      title={t("shell.deleteWorkspace.title", { name: workspace.name })}
      description={
        <Tip label={workspace.path}>
          <span className="block truncate [direction:rtl] text-left">
            <bdi>{workspace.path}</bdi>
          </span>
        </Tip>
      }
      submitLabel={t(windows ? "shell.deleteWorkspace.submitRecycleBin" : "shell.deleteWorkspace.submitTrash")}
      typeToConfirm={workspace.name}
      onDelete={async () => {
        try {
          await api.delete(`workspaces/${workspace.id}`);
        } catch (failure) {
          if (failure instanceof ApiError && failure.code === "TRASH_UNAVAILABLE") {
            return () => setPermanent(true);
          }
          throw failure;
        }
        return () => {
          toast.success(t(windows ? "shell.deleteWorkspace.doneRecycleBin" : "shell.deleteWorkspace.doneTrash", { name: workspace.name }));
          close();
          leave();
        };
      }}
    >
      {t(windows ? "shell.deleteWorkspace.aboutRecycleBin" : "shell.deleteWorkspace.aboutTrash")}
    </DeleteForm>
  );
}

/** Renames a workspace and its folder on the disk, with the new name on its picture as you type it. A folder that couldn't follow last time can be tried again with the same name. */
function RenameWorkspace({ workspace: { id, name, path }, close }: { workspace: Props["workspace"]; close: () => void }) {
  const rename = useRename({ route: workspaceHref(id).slice(1), name, said: renamedWords });
  const folder = path.split(/[\\/]/).at(-1)!;
  // A folder someone named without .kinemate keeps its name.
  const follows = /\.kinemate$/i.test(folder);
  return <RenameForm title={t("shell.renameWorkspace.title")} describe={(typed) => t("shell.renameWorkspace.about", { folder: follows ? `${typed.trim() || name}.kinemate` : folder })} name={name} problemOf={workspaceNameProblem} again={follows && folder !== `${name}.kinemate`} rename={rename} close={close} side={(typed) => <FolderPicture name={typed} />} />;
}

/** The menu row that pins a workspace or a module to the top of its list, or takes it off again. */
export function usePinAction(pin: string): Action {
  const { isPinned, toggle } = usePins();
  const pinned = isPinned(pin);
  return { label: t(pinned ? "shell.workspaceMenu.unpin" : "shell.workspaceMenu.pin"), icon: pinned ? PinOff : Pin, onSelect: () => toggle(pin) };
}

/** Copies a folder's path, and says whether that worked. */
export async function copyPath(path: string) {
  try {
    await navigator.clipboard.writeText(path);
    toast.success(t("shell.workspaceMenu.pathCopied"));
  } catch {
    toast.error(t("shell.workspaceMenu.pathNotCopied"));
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
  return t(typeof navigator !== "undefined" && navigator.userAgent.includes("Windows") ? "shell.workspaceMenu.showInExplorer" : "shell.workspaceMenu.showInFinder");
}
