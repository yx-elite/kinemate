"use client";

import type { ModuleSummary, OpenedWorkspace } from "@kinemate/schema";
import { useFold } from "@/components/app-shell/app-shell";
import { MODULE_PAGES, type ModulePage } from "@/components/app-shell/nav";
import { PanelBack, PanelBody, PanelLabel, PanelLink, PanelTitle } from "@/components/app-shell/panel";
import { PanelLeftCloseIcon } from "@/components/icons/panel-left-close";
import { Button } from "@/components/ui/button";
import { modulePageHref, type Viewing, workspaceHref } from "@/lib/hrefs";
import { ModuleRows } from "./workspace-panel";

/** How many other modules it lists, so it needs no scrolling. The workspace's own page has them all. */
const OTHERS = 6;

type Props = {
  workspace: Pick<OpenedWorkspace, "id" | "name" | "path">;
  module: Pick<ModuleSummary, "id" | "name">;
  /** The other modules of the workspace, in their usual order. */
  others: ModuleSummary[];
  current: ModulePage;
  /** The saved version or the STEP file the stage shows, if any. */
  viewing?: Viewing;
};

/** The panel inside a module: its pages, and the other modules of its workspace. */
export function ModulePanel({ workspace, module, others, current, viewing }: Props) {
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
      {others.length > 0 && (
        <>
          <PanelLabel>Other modules</PanelLabel>
          <ModuleRows workspace={workspace} modules={others.slice(0, OTHERS)} />
        </>
      )}
    </PanelBody>
  );
}
