import { SavedVersions } from "./saved-versions";
import { SourceFiles } from "./source-files";

/** The module's Overview: its STEP files and its saved versions. */
export function ModuleOverview({ workspaceId, moduleId }: { workspaceId: string; moduleId: string }) {
  return (
    <div className="grid grid-cols-1 gap-stack">
      <SourceFiles workspaceId={workspaceId} moduleId={moduleId} />
      <SavedVersions workspaceId={workspaceId} moduleId={moduleId} />
    </div>
  );
}
