"use client";

import type { ModuleSummary, OpenedWorkspace } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { MODULE_PAGES, type ModulePage } from "@/components/app-shell/nav";
import { SignSlot, useKinoraSigns } from "@/components/kinora-sign";
import { PanelBody, PanelLabel, PanelLink } from "@/components/app-shell/panel";
import { modulePageHref, type Viewing } from "@/lib/hrefs";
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

/** The sidebar's list inside a module: its pages, and the other modules of its workspace. */
export function ModulePanel({ workspace, module, others, current, viewing }: Props) {
  const sign = useKinoraSigns()((place) => place.workspace === workspace.id && place.module === module.id);
  return (
    <PanelBody name="module">
      <PanelLabel end={<SignSlot sign={sign} />}>{module.name}</PanelLabel>
      {MODULE_PAGES.map(({ page, icon }) => (
        <PanelLink key={page} href={modulePageHref(page, workspace.id, module.id, viewing)} icon={icon} label={t(`pages.${page}`)} current={page === current} />
      ))}
      {others.length > 0 && (
        <>
          <PanelLabel>{t("shell.otherModules")}</PanelLabel>
          <ModuleRows rows={others.slice(0, OTHERS).map((module) => ({ workspace, module }))} />
        </>
      )}
    </PanelBody>
  );
}
