"use client";

import type { ModuleSummary, OpenedWorkspace } from "@kinemate/schema";
import { LATER_MODULE_PAGES } from "@/components/app-shell/nav";
import { PanelBack, PanelBody, PanelLink, PanelSoon, PanelTitle } from "@/components/app-shell/panel";
import { LayoutGridIcon } from "@/components/icons/layout-grid";
import { moduleHref, workspaceHref } from "@/lib/hrefs";

/** The panel inside a module: its pages. Milestone 1 builds only Overview. */
export function ModulePanel({ workspace, module }: { workspace: Pick<OpenedWorkspace, "id" | "name">; module: ModuleSummary }) {
  return (
    <PanelBody>
      <PanelBack href={workspaceHref(workspace.id)}>{workspace.name}</PanelBack>
      <PanelTitle>{module.name}</PanelTitle>
      <PanelLink href={moduleHref(workspace.id, module.id)} icon={LayoutGridIcon} label="Overview" current />
      {LATER_MODULE_PAGES.map((page) => (
        <PanelSoon key={page.label} icon={page.icon} label={page.label} tag={page.milestone} />
      ))}
    </PanelBody>
  );
}
