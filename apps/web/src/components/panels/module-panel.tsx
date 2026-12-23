"use client";

import type { ModuleSummary, OpenedWorkspace } from "@kinemate/schema";
import { useFold } from "@/components/app-shell/app-shell";
import { LATER_MODULE_PAGES, MODULE_PAGES, type ModulePage } from "@/components/app-shell/nav";
import { PanelBack, PanelBody, PanelLink, PanelSoon, PanelTitle } from "@/components/app-shell/panel";
import { PanelLeftCloseIcon } from "@/components/icons/panel-left-close";
import { Button } from "@/components/ui/button";
import { modulePageHref, type Viewing, workspaceHref } from "@/lib/hrefs";

/** The panel inside a module: its pages, then the ones still to come. `viewing` is the saved version or the STEP file the stage shows, if any. */
export function ModulePanel({ workspace, module, current, viewing }: { workspace: Pick<OpenedWorkspace, "id" | "name">; module: ModuleSummary; current: ModulePage; viewing?: Viewing }) {
  const { toggle } = useFold();
  return (
    <PanelBody name="module">
      <PanelBack href={workspaceHref(workspace.id)}>{workspace.name}</PanelBack>
      <PanelTitle
        action={
          <Button variant="quiet" size="icon-sm" aria-label="Hide side panel" className="-mr-1.5 max-md:hidden" onClick={toggle}>
            <PanelLeftCloseIcon size={16} />
          </Button>
        }
      >
        {module.name}
      </PanelTitle>
      {MODULE_PAGES.map(({ page, label, icon }) => (
        <PanelLink key={page} href={modulePageHref(page, workspace.id, module.id, viewing)} icon={icon} label={label} current={page === current} />
      ))}
      {LATER_MODULE_PAGES.map((page) => (
        <PanelSoon key={page.label} icon={page.icon} label={page.label} tag={page.milestone} />
      ))}
    </PanelBody>
  );
}
