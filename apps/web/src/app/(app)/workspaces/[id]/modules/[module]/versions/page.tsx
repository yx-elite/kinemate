import { BuilderChip } from "@/components/builder-chip";
import { PageHeader } from "@/components/page/page-header";
import { WidePage } from "@/components/page/wide-page";
import { ReadOnlyBanner } from "@/components/read-only-banner";
import { VersionsAndHistory } from "@/components/workspace/versions-list";
import { ModuleFrame } from "../module-frame";

/**
 * The Versions page: every saved version of the module, and under them its history, who did what
 * and when. Anyone views a version on the 3D stage; the builder saves, restores, changes a note and deletes.
 */
export default function VersionsPage({ params }: PageProps<"/workspaces/[id]/modules/[module]/versions">) {
  return (
    <ModuleFrame params={params} current="versions" title={({ module }) => `${module.name} · Versions`}>
      {({ workspace, module }) => (
        <WidePage>
          <PageHeader title="Versions" description={`Fixed points of ${module.name} you can go back to.`} actions={<BuilderChip />} />
          <ReadOnlyBanner />
          <div className="flex flex-col gap-stack">
            <VersionsAndHistory workspaceId={workspace.id} moduleId={module.id} />
          </div>
        </WidePage>
      )}
    </ModuleFrame>
  );
}
