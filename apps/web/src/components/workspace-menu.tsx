"use client";

import type { WorkspaceCard } from "@kinemate/schema";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { type Action, ActionMenu } from "@/components/action-menu";
import { ArrowUpRightIcon } from "@/components/icons/arrow-up-right";
import { CopyIcon } from "@/components/icons/copy";
import { FolderOpenIcon } from "@/components/icons/folder-open";
import { XIcon } from "@/components/icons/x";
import { api } from "@/lib/api";
import { workspaceHref } from "@/lib/hrefs";

type Props = {
  workspace: Pick<WorkspaceCard, "id" | "name" | "path">;
  /** On a card, the menu also offers Open. */
  withOpen?: boolean;
  /** Inside the workspace, removing it from the list leads back home. */
  leaveOnRemove?: boolean;
  className?: string;
};

/** The "..." menu of a workspace: on its card and in its side panel. */
export function WorkspaceMenu({ workspace, withOpen, leaveOnRemove, className }: Props) {
  const router = useRouter();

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
      if (leaveOnRemove) router.push("/");
      else router.refresh();
    } catch (failure) {
      toast.error((failure as Error).message);
    }
  }

  const open: Action[] = withOpen ? [{ label: "Open", icon: ArrowUpRightIcon, onSelect: () => router.push(workspaceHref(workspace.id)) }] : [];
  return (
    <ActionMenu
      label={`More actions for ${workspace.name}`}
      className={className}
      groups={[
        [...open, { label: revealLabel(), icon: FolderOpenIcon, soon: "Soon" }, { label: "Copy path", icon: CopyIcon, onSelect: copyPath }],
        [{ label: "Remove from list", icon: XIcon, onSelect: remove }],
      ]}
    />
  );
}

// The items only show in the browser, after a click, so the server's guess is never seen.
function revealLabel(): string {
  return typeof navigator !== "undefined" && navigator.userAgent.includes("Windows") ? "Show in Explorer" : "Show in Finder";
}
