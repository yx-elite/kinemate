import { t } from "@kinemate/words";
import { BuilderChip } from "@/components/builder-chip";
import { PageHeader } from "@/components/page/page-header";
import { WidePage } from "@/components/page/wide-page";
import { ReadOnlyBanner } from "@/components/read-only-banner";
import { VersionsAndHistory } from "@/components/workspace/versions-list";
import { processedFiles } from "@/server/processed-files";
import { ModuleFrame } from "../module-frame";

/**
 * The Versions page: every saved version of the module, and under them its history, who did what
 * and when. Anyone views a version on the 3D stage; the builder saves, restores, changes a note and deletes.
 */
export default function VersionsPage({ params }: PageProps<"/workspaces/[id]/modules/[module]/versions">) {
  return (
    <ModuleFrame params={params} current="versions" title={({ module }) => `${module.name} · ${t("pages.versions")}`}>
      {async ({ workspace, module }) => {
        const processed = (await processedFiles(workspace.path, module.id)).map(({ id }) => id);
        return (
          <WidePage>
            <PageHeader title={t("pages.versions")} description={t("versions.about", { module: module.name })} actions={<BuilderChip />} />
            <ReadOnlyBanner />
            <div className="flex flex-col gap-stack">
              <VersionsAndHistory workspaceId={workspace.id} moduleId={module.id} files={{ on: module.revision, processed }} />
            </div>
          </WidePage>
        );
      }}
    </ModuleFrame>
  );
}
