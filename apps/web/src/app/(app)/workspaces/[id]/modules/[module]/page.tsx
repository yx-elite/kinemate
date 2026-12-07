import { catchKinemateError, KinemateError, ModuleNotFoundError, openWorkspaceById } from "@kinemate/workspace";
import { Frame } from "@/components/app-shell/frame";
import { BuilderChip } from "@/components/builder-chip";
import { BuilderOnly, BuilderProvider } from "@/components/builder-state";
import { ModuleOverview } from "@/components/workspace/module-overview";
import { Missing } from "@/components/page/missing";
import { PageBody, PageHeader } from "@/components/page/page-header";
import { ModulePanel } from "@/components/panels/module-panel";
import { ReadOnlyBanner } from "@/components/read-only-banner";
import { moduleHref, workspaceHref } from "@/lib/hrefs";

export default async function ModulePage({ params }: PageProps<"/workspaces/[id]/modules/[module]">) {
  const { id, module: moduleParam } = await params;
  // Module ids never hold "%", so decoding twice does no harm.
  const moduleId = decodeURIComponent(moduleParam);
  const workspace = await catchKinemateError(openWorkspaceById(id));
  const found = workspace instanceof KinemateError ? undefined : workspace.modules.find((candidate) => candidate.id === moduleId);
  if (workspace instanceof KinemateError || !found) {
    return <Missing title="Kinemate can't open this module" message={(workspace instanceof KinemateError ? workspace : new ModuleNotFoundError()).message} />;
  }

  return (
    <Frame
      panel={<ModulePanel workspace={{ id, name: workspace.name }} module={found} />}
      crumbs={[{ label: "Workspaces", href: "/" }, { label: workspace.name, href: workspaceHref(id) }, { label: found.name, href: moduleHref(id, found.id) }, { label: "Overview" }]}
      current={{ id, name: workspace.name }}
    >
      <PageBody>
        <BuilderProvider key={`${id}/${found.id}`} workspaceId={id} moduleId={found.id}>
          <PageHeader
            title={found.name}
            description={`A module of ${workspace.name}. Its folder is modules/${found.id}.`}
            actions={<BuilderChip />}
          />
          <ReadOnlyBanner />
          <BuilderOnly>
            <ModuleOverview />
          </BuilderOnly>
        </BuilderProvider>
      </PageBody>
    </Frame>
  );
}
