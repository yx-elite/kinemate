import { guessUp } from "@kinemate/schema";
import { listRevisions, readLook, readPlacement } from "@kinemate/workspace";
import { ModelStage } from "@/components/model/model-stage";
import { ModuleFrame } from "../module-frame";

/**
 * The Model page: one STEP file of the module as a 3D stage, with its parts tree. It is the newest
 * revision, unless the address names another one the module has, as `?revision=rev01`. A part the
 * address names, as `?part=Line/Motor:1`, opens selected. With
 * `?view=look` it is the Look page: the same stage, with the scene, materials and quality settings beside it.
 * With `?view=motion` it is the Motion page: the same stage, with the chat that finds what moves.
 */
const TITLES = { model: "Model", look: "Look", motion: "Motion" };

export default async function ModelPage({ params, searchParams }: PageProps<"/workspaces/[id]/modules/[module]/model">) {
  const { revision: asked, view, part } = await searchParams;
  const page = view === "look" || view === "motion" ? view : "model";
  return (
    <ModuleFrame params={params} current={page} stage title={({ module }) => `${module.name} · ${TITLES[page]}`}>
      {async ({ workspace, module }) => {
        const [revisions, look, placement] = await Promise.all([listRevisions(workspace.path, module.id), readLook(workspace.path, module.id), readPlacement(workspace.path, module.id)]);
        const shown = revisions.find((revision) => revision.id === asked) ?? revisions.find((revision) => revision.id === module.latestRevision);
        return <ModelStage workspace={workspace} module={module} revision={shown?.id ?? null} placement={{ chosen: placement, guess: guessUp(shown?.program) }} light={look.light} quality={look.quality} background={look.background} materials={look.materials} views={look.views} arrows={look.arrows} tour={look.tour} part={typeof part === "string" ? part : undefined} view={page} />;
      }}
    </ModuleFrame>
  );
}
