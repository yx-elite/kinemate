"use client";

import type { RevisionRow } from "@kinemate/schema";
import { useRef, useState } from "react";
import { ModulePreview, type Shown } from "./module-preview";
import { SavedVersions } from "./saved-versions";
import { SourceFiles, type StepImporter } from "./source-files";

/**
 * The module's Overview: a slowly turning preview of the machine and its numbers on the left, its
 * STEP files and saved versions on the right. One column when there is no room for two. `look` is
 * what the builder chose for how the machine shows.
 */
export function ModuleOverview({ workspaceId, moduleId, look }: { workspaceId: string; moduleId: string; look: Shown }) {
  const [revisions, setRevisions] = useState<RevisionRow[]>();
  // The empty preview takes a dropped STEP file, and the Source files card is what imports it.
  const importer = useRef<StepImporter>(null);
  return (
    <div className="@container">
      <div className="grid grid-cols-1 items-start gap-stack @4xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <ModulePreview workspaceId={workspaceId} moduleId={moduleId} revisions={revisions} importer={importer} look={look} />
        <div className="grid grid-cols-1 gap-stack">
          <SourceFiles ref={importer} workspaceId={workspaceId} moduleId={moduleId} revisions={revisions} onRevisions={setRevisions} />
          <SavedVersions workspaceId={workspaceId} moduleId={moduleId} />
        </div>
      </div>
    </div>
  );
}
