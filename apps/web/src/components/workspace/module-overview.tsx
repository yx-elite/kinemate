import { SectionCard } from "@/components/section-card";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { SourceFiles } from "./source-files";

/** The module's Overview: its STEP files and its saved versions. Versions stay empty until Part 5. */
export function ModuleOverview({ workspaceId, moduleId }: { workspaceId: string; moduleId: string }) {
  return (
    <div className="grid gap-stack">
      <SourceFiles workspaceId={workspaceId} moduleId={moduleId} />
      <SectionCard
        ariaLabel="Versions"
        title="Versions"
        actions={
          <>
            <Tag>Part 5</Tag>
            <Button variant="raised" size="sm" disabled>
              Save version
            </Button>
          </>
        }
      >
        <p className="p-4 text-sm text-muted-foreground">No saved versions yet. A version keeps the model and its motion as they are, such as v001.</p>
      </SectionCard>
    </div>
  );
}
