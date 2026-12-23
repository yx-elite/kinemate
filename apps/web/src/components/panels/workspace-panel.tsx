"use client";

import { type ModuleSummary, type OpenedWorkspace, pinOf } from "@kinemate/schema";
import { Box, Pin, Plus } from "lucide-react";
import { AddModuleDialog } from "@/components/add-module-dialog";
import { PanelBack, PanelLabel, PanelLink, PanelSearch, PanelSplit, PanelTitle } from "@/components/app-shell/panel";
import { BuilderFace, useBuildersNow } from "@/components/machine/builders-now";
import { Button } from "@/components/ui/button";
import { dotsOnHover } from "@/components/action-menu";
import { still } from "@/components/still-icon";
import { ModuleMenu } from "@/components/workspace/module-menu";
import { WorkspaceMenu } from "@/components/workspace-menu";
import { usePins } from "@/hooks/use-pins";
import { moduleHref } from "@/lib/hrefs";

type Workspace = Pick<OpenedWorkspace, "id" | "name" | "path">;

/**
 * The panel inside a workspace: search, then its modules in their usual order. The top stays put and the modules
 * scroll under it, so "+" is always in reach however many there are.
 */
export function WorkspacePanel({ workspace, modules }: { workspace: Workspace; modules: ModuleSummary[] }) {
  return (
    <PanelSplit
      top={
        <>
          <PanelBack href="/">All workspaces</PanelBack>
          <PanelTitle action={<WorkspaceMenu workspace={workspace} leaveOnRemove className="-mr-1.5 shrink-0" />}>{workspace.name}</PanelTitle>
          <PanelSearch />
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
      <ModuleRows workspace={workspace} modules={modules} />
    </PanelSplit>
  );
}

const ModuleIcon = still(Box);

/** Modules as rows, each with a pin while it is pinned, the face of who builds it, and its menu while you point at it. */
export function ModuleRows({ workspace, modules }: { workspace: Workspace; modules: ModuleSummary[] }) {
  const { isPinned } = usePins();
  const builders = useBuildersNow()?.[workspace.id];
  return modules.map((module) => {
    const builder = builders?.find(({ moduleId }) => moduleId === module.id);
    return (
      <ModuleMenu key={module.id} workspace={workspace} module={module} className={dotsOnHover}>
        {(dots) => (
          <PanelLink
            href={moduleHref(workspace.id, module.id)}
            icon={ModuleIcon}
            label={module.name}
            title={module.name}
            action={dots}
            end={
              <>
                {isPinned(pinOf(workspace.id, module.id)) && <Pin role="img" aria-label="Pinned" className="size-3 fill-current text-muted-foreground" />}
                {builder && <BuilderFace builder={builder} className="[--face-edge:var(--km-panel)]" />}
              </>
            }
          />
        )}
      </ModuleMenu>
    );
  });
}
