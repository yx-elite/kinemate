import { Upload } from "lucide-react";
import type { ReactNode } from "react";
import { CardHeader } from "@/components/card-header";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";

/** The module's Overview: its STEP files and its saved versions. Both stay empty until Parts 4 and 5. */
export function ModuleOverview() {
  return (
    <div className="grid gap-stack">
      <OverviewCard
        title="Source files"
        action={
          <>
            <Tag>Part 4</Tag>
            <Button variant="raised" size="sm" disabled>
              <Upload />
              Import STEP
            </Button>
          </>
        }
        empty="No STEP file yet. Each import becomes a revision here, such as rev01 model.step."
      />
      <OverviewCard
        title="Versions"
        action={
          <>
            <Tag>Part 5</Tag>
            <Button variant="raised" size="sm" disabled>
              Save version
            </Button>
          </>
        }
        empty="No saved versions yet. A version keeps the model and its motion as they are, such as v001."
      />
    </div>
  );
}

function OverviewCard({ title, action, empty }: { title: string; action: ReactNode; empty: string }) {
  return (
    <section aria-label={title} className="card overflow-hidden">
      <CardHeader title={title} actions={action} />
      <p className="p-card text-sm text-muted-foreground">{empty}</p>
    </section>
  );
}
