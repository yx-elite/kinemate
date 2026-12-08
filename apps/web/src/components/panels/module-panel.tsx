"use client";

import type { ModuleSummary, OpenedWorkspace } from "@kinemate/schema";
import { LATER_MODULE_PAGES, MODULE_PAGES, type ModulePage } from "@/components/app-shell/nav";
import { PanelBack, PanelBody, PanelLink, PanelSoon, PanelTitle } from "@/components/app-shell/panel";
import { modelHref, moduleHref, workspaceHref } from "@/lib/hrefs";

const HREFS: Record<ModulePage, (workspaceId: string, moduleId: string) => string> = { overview: moduleHref, model: modelHref };

/** The panel inside a module: its pages, then the ones still to come. */
export function ModulePanel({ workspace, module, current }: { workspace: Pick<OpenedWorkspace, "id" | "name">; module: ModuleSummary; current: ModulePage }) {
  return (
    <PanelBody>
      <PanelBack href={workspaceHref(workspace.id)}>{workspace.name}</PanelBack>
      <PanelTitle>{module.name}</PanelTitle>
      {MODULE_PAGES.map(({ page, label, icon }) => (
        <PanelLink key={page} href={HREFS[page](workspace.id, module.id)} icon={icon} label={label} current={page === current} />
      ))}
      {LATER_MODULE_PAGES.map((page) => (
        <PanelSoon key={page.label} icon={page.icon} label={page.label} tag={page.milestone} />
      ))}
    </PanelBody>
  );
}
