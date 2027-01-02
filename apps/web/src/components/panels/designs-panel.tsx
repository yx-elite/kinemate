"use client";

import { t } from "@kinemate/words";
import type { Design } from "@kinemate/workspace";
import { PanelLabel, PanelSplit } from "@/components/app-shell/panel";
import { Skel } from "@/components/skel";
import { makeHref } from "@/lib/hrefs";
import { ModuleRows } from "./workspace-panel";

/** How long the names of the grey rows are, in px, while the list is read. */
const WAITING = [150, 110, 130, 90];

/** The sidebar's list on the start page: the designs of all workspaces, the last opened first. Null while they are read. */
export function DesignsPanel({ designs }: { designs: readonly Design[] | null }) {
  if (designs?.length === 0) return null;
  /** Two with one name say which workspace they are in. */
  const twice = ({ module }: Design) => designs!.filter((other) => other.module.name === module.name).length > 1;
  return (
    <PanelSplit top={<PanelLabel>{t("make.start.recent")}</PanelLabel>}>
      {designs ? (
        <ModuleRows rows={designs.map((design) => ({ ...design, href: makeHref(design.workspace.id, design.module.id), title: twice(design) ? t("shell.moduleIn", { module: design.module.name, workspace: design.workspace.name }) : undefined }))} />
      ) : (
        WAITING.map((width) => (
          <span key={width} aria-hidden className="flex h-8.5 shrink-0 items-center gap-2.5 px-2.5">
            <Skel at={10} className="size-4" />
            <Skel at={36} className="h-2.5" style={{ width }} />
          </span>
        ))
      )}
    </PanelSplit>
  );
}
