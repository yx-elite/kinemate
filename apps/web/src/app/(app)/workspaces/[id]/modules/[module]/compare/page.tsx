import { cyclesOf, guessUp, mainCycle, placedBy } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { listRevisions, NOTHING_CHOSEN, readCycles, readPlacement, unlessNewer } from "@kinemate/workspace";
import { redirect } from "next/navigation";
import { ComparePage } from "@/components/compare/compare-page";
import { compareHref, moduleHref } from "@/lib/hrefs";
import { waitingFile } from "@/lib/waiting-file";
import { processedFiles } from "@/server/processed-files";
import { ModuleFrame } from "../module-frame";

/**
 * The compare page. With two STEP files in its address (`from` and `to`) it shows those beside each other, only to look at. With none it
 * shows the file the module is on beside the newest one, which waits, and the way to update to it. Before both files are processed, or
 * with none that waits, it leads to the module's Overview, which says how far each file is.
 */
export default function Compare({ params, searchParams }: PageProps<"/workspaces/[id]/modules/[module]/compare">) {
  return (
    <ModuleFrame params={params} current="overview" stage title={({ module }) => t("compare.pageTitle", { module: module.name })}>
      {async ({ workspace, module }) => {
        const [asked, revisions, files, saved, placement] = await Promise.all([searchParams, listRevisions(workspace.path, module.id), processedFiles(workspace.path, module.id), unlessNewer(readCycles(workspace.path, module.id), null), unlessNewer(readPlacement(workspace.path, module.id), NOTHING_CHOSEN)]);
        const motion = mainCycle(saved);
        const named = (id: unknown) => files.find((file) => file.id === id);
        const on = named(module.revision);
        const waits = motion && named(waitingFile(revisions, module.revision)?.id);
        const looks = asked.from !== undefined || asked.to !== undefined;
        const [from, to] = looks ? [named(asked.from), named(asked.to)] : [on, waits];
        if (!from || !to || from === to) redirect(moduleHref(workspace.id, module.id));
        // These two are what the update is about.
        if (looks && from === on && to === waits) redirect(compareHref(workspace.id, module.id));
        const update = !looks && motion ? { motion, placement: placedBy(placement, guessUp(from.program)), cycles: cyclesOf(saved).map(({ id, name }) => ({ id, name })) } : null;
        return <ComparePage key={`${from.id}/${to.id}`} workspace={{ id: workspace.id, name: workspace.name }} module={{ id: module.id, name: module.name }} from={from} to={to} files={files} on={module.revision} update={update} />;
      }}
    </ModuleFrame>
  );
}
