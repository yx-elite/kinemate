"use client";

import type { ModuleSummary, OpenedWorkspace } from "@kinemate/schema";
import { Box, Plus } from "lucide-react";
import { AddModuleDialog } from "@/components/add-module-dialog";
import { PanelBack, PanelLabel, PanelLink, PanelSplit, PanelTitle } from "@/components/app-shell/panel";
import { LayoutGridIcon } from "@/components/icons/layout-grid";
import { still } from "@/components/still-icon";
import { Button } from "@/components/ui/button";
import { dotsOnHover } from "@/components/action-menu";
import { ModuleMenu } from "@/components/workspace/module-menu";
import { WorkspaceMenu } from "@/components/workspace-menu";
import { moduleHref, workspaceHref } from "@/lib/hrefs";

type Props = {
  workspace: Pick<OpenedWorkspace, "id" | "name" | "path">;
  modules: ModuleSummary[];
  /** "overview", or the id of the module whose page is open. */
  current: string;
};

/** A module row's icon stays still: only Overview, the one row above them, moves. */
const ModuleIcon = still(Box);

/**
 * The panel inside a workspace: its overview, then its modules. The top stays put and the modules
 * scroll under it, so "+" is always in reach however many there are.
 */
export function WorkspacePanel({ workspace, modules, current }: Props) {
  return (
    <PanelSplit
      top={
        <>
          <PanelBack href="/">All workspaces</PanelBack>
          <PanelTitle action={<WorkspaceMenu workspace={workspace} leaveOnRemove className="-mr-1.5 shrink-0" />}>{workspace.name}</PanelTitle>
          <PanelLink href={workspaceHref(workspace.id)} icon={LayoutGridIcon} label="Overview" current={current === "overview"} />
          <PanelLabel
            action={
              <AddModuleDialog
                workspaceId={workspace.id}
                trigger={
                  <Button variant="quiet" size="icon-sm" aria-label="Add module" className="mr-1">
                    <Plus />
                  </Button>
                }
              />
            }
          >
            Modules
          </PanelLabel>
        </>
      }
    >
      {modules.map((module) => (
        <ModuleMenu key={module.id} workspace={workspace} module={module} className={dotsOnHover}>
          {(dots) => <PanelLink href={moduleHref(workspace.id, module.id)} icon={ModuleIcon} label={module.name} current={current === module.id} action={dots} />}
        </ModuleMenu>
      ))}
    </PanelSplit>
  );
}
