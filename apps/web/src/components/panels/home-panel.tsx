"use client";

import type { WorkspaceCard } from "@kinemate/schema";
import { Monitor, Server } from "lucide-react";
import Link from "next/link";
import { cn } from "cn";
import { dotsOnHover } from "@/components/action-menu";
import { PanelActionRow, PanelBody, PanelButton, PanelLabel, PanelLink, panelRow, PanelTitle } from "@/components/app-shell/panel";
import { FolderOpenIcon } from "@/components/icons/folder-open";
import { HomeIcon } from "@/components/icons/home";
import { PlusIcon } from "@/components/icons/plus";
import { NewWorkspaceDialog } from "@/components/new-workspace-dialog";
import { OpenFolderDialog } from "@/components/open-folder-dialog";
import { WorkspaceMenu } from "@/components/workspace-menu";
import { workspaceHref } from "@/lib/hrefs";

type RecentRow = Pick<WorkspaceCard, "id" | "name" | "path" | "network">;

/** The panel on the home screen: where to go, what to make, and the 5 workspaces opened last, each with its menu. */
export function HomePanel({ recent, atHome = false }: { recent: RecentRow[]; atHome?: boolean }) {
  return (
    <PanelBody name="home">
      <PanelTitle brand>Kinemate</PanelTitle>
      <PanelLink href="/" icon={HomeIcon} label="Home" current={atHome} />
      <NewWorkspaceDialog trigger={<PanelButton icon={PlusIcon} label="New workspace" />} />
      <OpenFolderDialog trigger={<PanelButton icon={FolderOpenIcon} label="Open folder" />} />
      {recent.length > 0 && (
        <>
          <PanelLabel>Recent</PanelLabel>
          {recent.map((workspace) => {
            const Where = workspace.network ? Server : Monitor;
            return (
              <WorkspaceMenu key={workspace.id} workspace={workspace} withOpen className={dotsOnHover}>
                {(dots) => (
                  <PanelActionRow action={dots}>
                    <Link href={workspaceHref(workspace.id)} className={cn(panelRow, "pr-9")}>
                      <span className="grid size-6 shrink-0 place-items-center text-muted-foreground">
                        <Where aria-hidden className="size-3.5" />
                      </span>
                      <span className="truncate">{workspace.name}</span>
                    </Link>
                  </PanelActionRow>
                )}
              </WorkspaceMenu>
            );
          })}
        </>
      )}
    </PanelBody>
  );
}
