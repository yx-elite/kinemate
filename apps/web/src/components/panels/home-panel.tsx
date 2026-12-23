"use client";

import type { OpenedModule } from "@kinemate/schema";
import { Box } from "lucide-react";
import { PanelBody, PanelLabel, PanelLink, PanelSearch, PanelTitle } from "@/components/app-shell/panel";
import { still } from "@/components/still-icon";
import { moduleHref } from "@/lib/hrefs";
import { BuildingNow } from "./building-now";

const ModuleIcon = still(Box);

/** The panel on Home: search, who builds what now, and the modules you opened last. */
export function HomePanel({ workspaces, lately }: { workspaces: { id: string; name: string }[]; lately: OpenedModule[] }) {
  return (
    <PanelBody name="home">
      <PanelTitle brand>Kinemate</PanelTitle>
      <PanelSearch />
      <BuildingNow names={new Map(workspaces.map(({ id, name }) => [id, name]))} />
      {lately.length > 0 && (
        <>
          <PanelLabel>Recent</PanelLabel>
          {lately.map(({ workspace, module }) => (
            <PanelLink key={`${workspace.id}/${module.id}`} href={moduleHref(workspace.id, module.id)} icon={ModuleIcon} label={module.name} title={`${module.name} in ${workspace.name}`} />
          ))}
        </>
      )}
    </PanelBody>
  );
}
