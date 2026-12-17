import { BuilderChip } from "@/components/builder-chip";
import { PageBody, PageHeader } from "@/components/page/page-header";
import { ReadOnlyBanner } from "@/components/read-only-banner";
import { VersionsList } from "@/components/workspace/versions-list";
import { ModuleFrame } from "../module-frame";

/**
 * The Versions page: every saved version of the module. Anyone views one on the 3D stage; the
 * builder saves, restores, changes a note and deletes.
 */
export default function VersionsPage({ params }: PageProps<"/workspaces/[id]/modules/[module]/versions">) {
  return (
    <ModuleFrame params={params} current="versions" title={({ module }) => `${module.name} · Versions`}>
      {({ workspace, module }) => (
        <PageBody>
          <PageHeader title="Versions" description={`Fixed points of ${module.name} you can go back to.`} actions={<BuilderChip />} />
          <ReadOnlyBanner />
          <VersionsList workspaceId={workspace.id} moduleId={module.id} />
        </PageBody>
      )}
    </ModuleFrame>
  );
}
