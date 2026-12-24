"use client";

import type { OpenedModule } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Box } from "lucide-react";
import { PanelBody, PanelLabel, PanelLink } from "@/components/app-shell/panel";
import { still } from "@/components/still-icon";
import { moduleHref } from "@/lib/hrefs";
import { BuildingNow } from "./building-now";

const ModuleIcon = still(Box);

/** The sidebar's list on Home: who builds what now, and the modules you opened last. */
export function HomePanel({ workspaces, lately }: { workspaces: { id: string; name: string }[]; lately: OpenedModule[] }) {
  /** Modules of two workspaces often have the same name, such as Infeed. Only those also say whose they are. */
  const twice = (name: string) => lately.filter(({ module }) => module.name === name).length > 1;
  return (
    <PanelBody name="home">
      <BuildingNow names={new Map(workspaces.map(({ id, name }) => [id, name]))} />
      {lately.length > 0 && (
        <>
          <PanelLabel>{t("shell.recent")}</PanelLabel>
          {lately.map(({ workspace, module }) => (
            <PanelLink
              key={`${workspace.id}/${module.id}`}
              href={moduleHref(workspace.id, module.id)}
              icon={ModuleIcon}
              label={module.name}
              title={t("shell.moduleIn", { module: module.name, workspace: workspace.name })}
              end={twice(module.name) && <span className="max-w-22 truncate text-xs text-muted-foreground">{workspace.name}</span>}
            />
          ))}
        </>
      )}
    </PanelBody>
  );
}
