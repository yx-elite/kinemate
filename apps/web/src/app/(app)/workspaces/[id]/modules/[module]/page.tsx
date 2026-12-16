import { BuilderChip } from "@/components/builder-chip";
import { BuilderOnly } from "@/components/builder-state";
import { PageBody, PageHeader } from "@/components/page/page-header";
import { ReadOnlyBanner } from "@/components/read-only-banner";
import { ModuleMenu } from "@/components/workspace/module-menu";
import { ModuleOverview } from "@/components/workspace/module-overview";
import { readLook } from "@kinemate/workspace";
import { ModuleFrame } from "./module-frame";

export default function ModulePage({ params }: PageProps<"/workspaces/[id]/modules/[module]">) {
  return (
    <ModuleFrame params={params} current="overview" title={({ module }) => module.name}>
      {async ({ workspace, module }) => (
        <PageBody wide>
          <PageHeader title={module.name} description={`A module of ${workspace.name}. Its folder is modules/${module.id}.`} actions={
              <>
                <BuilderChip />
                <ModuleMenu workspace={workspace} module={module} className="-mr-1.5 self-center max-sm:flex-none!" />
              </>
            }
          />
          <ReadOnlyBanner />
          <BuilderOnly>
            <ModuleOverview workspaceId={workspace.id} moduleId={module.id} look={await readLook(workspace.path, module.id)} />
          </BuilderOnly>
        </PageBody>
      )}
    </ModuleFrame>
  );
}
