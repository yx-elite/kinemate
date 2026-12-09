import { ModelStage } from "@/components/model/model-stage";
import { ModuleFrame } from "../module-frame";

/** The Model page: the module's newest STEP file as a 3D stage, with its parts tree. */
export default function ModelPage({ params }: PageProps<"/workspaces/[id]/modules/[module]/model">) {
  return (
    <ModuleFrame params={params} current="model" title={({ module }) => `${module.name} · Model`}>
      {({ workspace, module }) => <ModelStage workspaceId={workspace.id} moduleId={module.id} revision={module.latestRevision} />}
    </ModuleFrame>
  );
}
