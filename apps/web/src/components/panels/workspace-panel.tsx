"use client";

import type { ModuleSummary, OpenedWorkspace } from "@kinemate/schema";
import { AddModuleDialog } from "@/components/add-module-dialog";
import { PanelBack, PanelBody, PanelButton, PanelLabel, PanelLink, PanelTitle } from "@/components/app-shell/panel";
import { BoxIcon } from "@/components/icons/box";
import { LayoutGridIcon } from "@/components/icons/layout-grid";
import { PlusIcon } from "@/components/icons/plus";
import { WorkspaceMenu } from "@/components/workspace-menu";
import { moduleHref, workspaceHref } from "@/lib/hrefs";

type Props = {
  workspace: Pick<OpenedWorkspace, "id" | "name" | "path">;
  modules: ModuleSummary[];
  /** "overview", or the id of the module whose page is open. */
  current: string;
};

/** The panel inside a workspace: its overview, then its modules. */
export function WorkspacePanel({ workspace, modules, current }: Props) {
  return (
    <PanelBody>
      <PanelBack href="/">All workspaces</PanelBack>
      <PanelTitle action={<WorkspaceMenu workspace={workspace} leaveOnRemove className="-mr-1.5 shrink-0" />}>{workspace.name}</PanelTitle>
      <PanelLink href={workspaceHref(workspace.id)} icon={LayoutGridIcon} label="Overview" current={current === "overview"} />
      <PanelLabel>Modules</PanelLabel>
      {modules.map((module) => (
        <PanelLink key={module.id} href={moduleHref(workspace.id, module.id)} icon={BoxIcon} label={module.name} current={current === module.id} />
      ))}
      <AddModuleDialog workspaceId={workspace.id} trigger={<PanelButton icon={PlusIcon} label="Add module" />} />
    </PanelBody>
  );
}
