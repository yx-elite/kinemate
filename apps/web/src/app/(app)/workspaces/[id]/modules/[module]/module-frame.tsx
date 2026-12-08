import type { ModuleSummary, OpenedWorkspace } from "@kinemate/schema";
import { KinemateError } from "@kinemate/workspace";
import type { ReactNode } from "react";
import { Frame } from "@/components/app-shell/frame";
import type { ModulePage } from "@/components/app-shell/nav";
import { BuilderProvider } from "@/components/builder-state";
import { Missing } from "@/components/page/missing";
import { ModulePanel } from "@/components/panels/module-panel";
import { loadModule } from "@/server/load-module";

type Loaded = { workspace: OpenedWorkspace; module: ModuleSummary };

/** What every module page shares: the module panel and the builder state, or a message when the module can't open. */
export async function ModuleFrame({ params, current, title, children }: { params: Promise<{ id: string; module: string }>; current: ModulePage; title: (loaded: Loaded) => string; children: (loaded: Loaded) => ReactNode }) {
  const loaded = await loadModule(params);
  if (loaded instanceof KinemateError) return <Missing title="Kinemate can't open this module" message={loaded.message} />;
  const { workspace, module } = loaded;

  return (
    <Frame panel={<ModulePanel workspace={workspace} module={module} current={current} />} title={title(loaded)} current={{ id: workspace.id, name: workspace.name }}>
      <BuilderProvider key={`${workspace.id}/${module.id}`} workspaceId={workspace.id} moduleId={module.id}>
        {children(loaded)}
      </BuilderProvider>
    </Frame>
  );
}
