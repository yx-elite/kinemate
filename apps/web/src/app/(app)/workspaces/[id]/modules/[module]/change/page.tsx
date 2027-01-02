import { guessUp, placedBy } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { NOTHING_CHOSEN, readPlacement, unlessNewer } from "@kinemate/workspace";
import { redirect } from "next/navigation";
import { ChangePage } from "@/components/make/change-page";
import { moduleHref } from "@/lib/hrefs";
import { motionNow } from "@/server/make";
import { makeIsOn } from "@/server/make-is-on";
import { processedFiles } from "@/server/processed-files";
import { ModuleFrame } from "../module-frame";

/** The Change page: Kinora changes the machine of this module to fit something new. A trial, only where it is turned on. */
export default function Change({ params }: PageProps<"/workspaces/[id]/modules/[module]/change">) {
  return (
    <ModuleFrame params={params} current="overview" stage title={({ module }) => t("make.change.pageTitle", { module: module.name })}>
      {async ({ workspace, module }) => {
        const [files, motion, placement] = await Promise.all([processedFiles(workspace.path, module.id), motionNow(workspace.path, module.id), unlessNewer(readPlacement(workspace.path, module.id), NOTHING_CHOSEN)]);
        // A change saves a new revision, which takes a few seconds to process. Until then the page stays on the one before.
        const on = files.find(({ id }) => id === module.revision) ?? files[0];
        if (!makeIsOn() || !on) redirect(moduleHref(workspace.id, module.id));
        return <ChangePage workspace={{ id: workspace.id, name: workspace.name }} module={{ id: module.id, name: module.name, revision: module.revision }} files={files} motion={motion} placement={placedBy(placement, guessUp(on.program))} />;
      }}
    </ModuleFrame>
  );
}
