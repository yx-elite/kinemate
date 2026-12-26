import { guessUp, placedBy } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { listRevisions, readCache, readMotion, readPlacement } from "@kinemate/workspace";
import { redirect } from "next/navigation";
import { ComparePage } from "@/components/compare/compare-page";
import { moduleHref } from "@/lib/hrefs";
import { waitingFile } from "@/lib/waiting-file";
import { ModuleFrame } from "../module-frame";

/**
 * The compare page: the STEP file the module is on beside the newest one, which waits, and the way to update to it. With none that
 * waits, or before both are processed, it leads to the module's Overview, which says how far the newer file is.
 */
export default function Compare({ params }: PageProps<"/workspaces/[id]/modules/[module]/compare">) {
  return (
    <ModuleFrame params={params} current="overview" stage title={({ module }) => t("compare.pageTitle", { module: module.name })}>
      {async ({ workspace, module }) => {
        const [revisions, motion, placement] = await Promise.all([listRevisions(workspace.path, module.id), readMotion(workspace.path, module.id), readPlacement(workspace.path, module.id)]);
        const from = revisions.find(({ id }) => id === module.revision);
        const to = waitingFile(revisions, module.revision);
        const [fromModel, toModel] = await Promise.all([from, to].map((revision) => revision && readCache(workspace.path, module.id, revision.id, "model")));
        if (!from || !to || !fromModel || !toModel || !motion) redirect(moduleHref(workspace.id, module.id));
        return <ComparePage key={`${from.id}/${to.id}`} workspace={{ id: workspace.id, name: workspace.name }} module={{ id: module.id, name: module.name }} from={{ id: from.id, fileName: from.fileName, madeAt: fromModel.madeAt }} to={{ id: to.id, fileName: to.fileName, madeAt: toModel.madeAt }} motion={motion} placement={placedBy(placement, guessUp(from.program))} />;
      }}
    </ModuleFrame>
  );
}
