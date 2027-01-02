import { BuilderChip } from "@/components/builder-chip";
import { PageHeader } from "@/components/page/page-header";
import { WidePage } from "@/components/page/wide-page";
import { ReadOnlyBanner } from "@/components/read-only-banner";
import { DesignLink } from "@/components/make/make-link";
import { ModuleMenu } from "@/components/workspace/module-menu";
import { ModuleOverview } from "@/components/workspace/module-overview";
import { cyclesOf, toursOf } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { NOTHING_CHOSEN, readCycles, readLook, unlessNewer } from "@kinemate/workspace";
import { hidesMotion } from "@/lib/module-facts";
import { isMadeHere } from "@/server/make-is-on";
import { ModuleFrame } from "./module-frame";

export default function ModulePage({ params }: PageProps<"/workspaces/[id]/modules/[module]">) {
  return (
    <ModuleFrame params={params} current="overview" title={({ module }) => module.name}>
      {async ({ workspace, module }) => {
        const [look, motion, made] = await Promise.all([unlessNewer(readLook(workspace.path, module.id), NOTHING_CHOSEN), readCycles(workspace.path, module.id).catch(() => null), isMadeHere({ root: workspace.path, moduleId: module.id })]);
        return (
          <WidePage>
            <PageHeader title={module.name} description={t("workspace.overview.about", { workspace: workspace.name, folder: module.id })} actions={
                <>
                  {made && <DesignLink workspaceId={workspace.id} moduleId={module.id} />}
                  <BuilderChip />
                  <ModuleMenu workspace={workspace} module={module} className="-mr-1.5 self-center max-sm:flex-none!" />
                </>
              }
            />
            <ReadOnlyBanner />
            <ModuleOverview workspaceId={workspace.id} moduleId={module.id} look={look} motion={motion} shots={Object.fromEntries(cyclesOf(motion).map(({ id }) => [id, toursOf(look, id)[0]!.shots?.length ?? 0]))} motionHidden={hidesMotion(module)} />
          </WidePage>
        );
      }}
    </ModuleFrame>
  );
}
