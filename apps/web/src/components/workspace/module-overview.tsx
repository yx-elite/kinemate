"use client";

import type { RevisionRow, SavedMotion } from "@kinemate/schema";
import { useRef, useState } from "react";
import { BuilderOnly } from "@/components/builder-state";
import type { Shown } from "@/components/machine/live-machine";
import { ModulePreview } from "./module-preview";
import { SavedVersions } from "./saved-versions";
import { SourceFiles, type StepImporter } from "./source-files";

/**
 * The module's Overview: the machine on a wide stage with its numbers, and under it its STEP files and saved
 * versions side by side. One column when there is no room for two. `look` is what the builder chose for how the
 * machine shows, and `motion` its cycles, if it has one. `shots` is how many shots the tour of each cycle has, by its id.
 * `motionHidden`: it has a motion, but only a newer Kinemate can read it.
 */
export function ModuleOverview({ workspaceId, moduleId, look, motion, shots, motionHidden }: { workspaceId: string; moduleId: string; look: Shown; motion: SavedMotion | null; shots: Readonly<Record<string, number>>; motionHidden: boolean }) {
  const [revisions, setRevisions] = useState<RevisionRow[]>();
  // The empty preview takes a dropped STEP file, and the Source files card is what imports it.
  const importer = useRef<StepImporter>(null);
  return (
    <div className="@container">
      <div className="grid grid-cols-1 gap-section">
        <ModulePreview workspaceId={workspaceId} moduleId={moduleId} revisions={revisions} importer={importer} look={look} motion={motion} shots={shots} motionHidden={motionHidden} />
        <BuilderOnly>
          <div className="grid grid-cols-1 items-start gap-stack @3xl:grid-cols-2">
            <SourceFiles ref={importer} workspaceId={workspaceId} moduleId={moduleId} revisions={revisions} onRevisions={setRevisions} />
            <SavedVersions workspaceId={workspaceId} moduleId={moduleId} />
          </div>
        </BuilderOnly>
      </div>
    </div>
  );
}
