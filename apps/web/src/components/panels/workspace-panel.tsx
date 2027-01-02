"use client";

import { type ModuleSummary, type OpenedWorkspace, pinOf } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Box, Pin, Plus } from "lucide-react";
import { AddModuleDialog } from "@/components/add-module-dialog";
import { PanelLabel, PanelLink, PanelSplit } from "@/components/app-shell/panel";
import { SignSlot, useKinoraSigns, withSign } from "@/components/kinora-sign";
import { BuilderFace, useBuildersNow } from "@/components/machine/builders-now";
import { Button } from "@/components/ui/button";
import { dotsOnHover } from "@/components/action-menu";
import { still } from "@/components/still-icon";
import { ModuleMenu } from "@/components/workspace/module-menu";
import { usePins } from "@/hooks/use-pins";
import { moduleHref } from "@/lib/hrefs";

type Workspace = Pick<OpenedWorkspace, "id" | "name" | "path">;

/**
 * The sidebar's list inside a workspace: its modules in their usual order. "+" stays put and the modules scroll under
 * it, so it is always in reach however many there are.
 */
export function WorkspacePanel({ workspace, modules }: { workspace: Workspace; modules: ModuleSummary[] }) {
  return (
    <PanelSplit
      top={
        <PanelLabel
          action={
            <AddModuleDialog
              workspaceId={workspace.id}
              trigger={
                <Button variant="quiet" size="icon-sm" aria-label={t("shell.addModuleButton")} className="mr-1">
                  <Plus />
                </Button>
              }
            />
          }
        >
          {t("shell.modules")}
        </PanelLabel>
      }
    >
      <ModuleRows rows={modules.map((module) => ({ workspace, module }))} />
    </PanelSplit>
  );
}

const ModuleIcon = still(Box);

/** `href` is where it leads when that isn't its first page, and `title` what it says while you point at it when that is more than its name. */
type Row = { workspace: Pick<Workspace, "id" | "path">; module: ModuleSummary; href?: string; title?: string };

/** Modules as rows, each with the sign of what Kinora does there, a pin while it is pinned, the face of who builds it, and its menu while you point at it. */
export function ModuleRows({ rows }: { rows: readonly Row[] }) {
  const { isPinned } = usePins();
  const builders = useBuildersNow();
  const signs = useKinoraSigns();
  return rows.map(({ workspace, module, href = moduleHref(workspace.id, module.id), title = module.name }) => {
    const builder = builders?.[workspace.id]?.find(({ moduleId }) => moduleId === module.id);
    const sign = signs((place) => place.workspace === workspace.id && place.module === module.id);
    return (
      <ModuleMenu key={`${workspace.id}/${module.id}`} workspace={workspace} module={module} className={dotsOnHover}>
        {(dots) => (
          <PanelLink
            href={href}
            icon={ModuleIcon}
            label={module.name}
            title={withSign(title, sign)}
            action={dots}
            end={
              <>
                <SignSlot sign={sign} />
                {isPinned(pinOf(workspace.id, module.id)) && <Pin role="img" aria-label={t("shell.pinned")} className="size-3 fill-current text-muted-foreground" />}
                {builder && <BuilderFace builder={builder} className="[--face-edge:var(--km-bg)]" />}
              </>
            }
          />
        )}
      </ModuleMenu>
    );
  });
}
