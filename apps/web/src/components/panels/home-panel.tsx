"use client";

import type { WorkspaceCard } from "@kinemate/schema";
import { Monitor, Server } from "lucide-react";
import Link from "next/link";
import { PanelBody, PanelButton, PanelLabel, PanelLink, panelRow, PanelTitle } from "@/components/app-shell/panel";
import { FolderOpenIcon } from "@/components/icons/folder-open";
import { HomeIcon } from "@/components/icons/home";
import { PlusIcon } from "@/components/icons/plus";
import { NewWorkspaceDialog } from "@/components/new-workspace-dialog";
import { OpenFolderDialog } from "@/components/open-folder-dialog";
import { workspaceHref } from "@/lib/hrefs";

export type RecentRow = Pick<WorkspaceCard, "id" | "name" | "network">;

/** The panel on the home screen: where to go, what to make, and the 5 workspaces opened last. */
export function HomePanel({ recent, atHome = false }: { recent: RecentRow[]; atHome?: boolean }) {
  return (
    <PanelBody>
      <PanelTitle>Kinemate</PanelTitle>
      <PanelLink href="/" icon={HomeIcon} label="Home" current={atHome} />
      <NewWorkspaceDialog trigger={<PanelButton icon={PlusIcon} label="New workspace" />} />
      <OpenFolderDialog trigger={<PanelButton icon={FolderOpenIcon} label="Open folder" />} />
      {recent.length > 0 && (
        <>
          <PanelLabel>Recent</PanelLabel>
          {recent.map((workspace) => {
            const Where = workspace.network ? Server : Monitor;
            return (
              <Link key={workspace.id} href={workspaceHref(workspace.id)} className={panelRow}>
                <span className="grid size-[26px] shrink-0 place-items-center text-muted-foreground">
                  <Where aria-hidden className="size-3.5" />
                </span>
                <span className="truncate">{workspace.name}</span>
              </Link>
            );
          })}
        </>
      )}
    </PanelBody>
  );
}
