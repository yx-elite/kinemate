import { listRevisions } from "@kinemate/workspace";
import { ModelStage } from "@/components/model/model-stage";
import { ModuleFrame } from "../module-frame";

/**
 * The Model page: one STEP file of the module as a 3D stage, with its parts tree. It is the newest
 * revision, unless the address names another one the module has, as `?revision=rev01`.
 */
export default async function ModelPage({ params, searchParams }: PageProps<"/workspaces/[id]/modules/[module]/model">) {
  const { revision: asked } = await searchParams;
  return (
    <ModuleFrame params={params} current="model" stage title={({ module }) => `${module.name} · Model`}>
      {async ({ workspace, module }) => {
        const has = typeof asked === "string" && (await listRevisions(workspace.path, module.id)).some((revision) => revision.id === asked);
        return <ModelStage workspace={workspace} module={module} revision={has ? asked : module.latestRevision} />;
      }}
    </ModuleFrame>
  );
}
