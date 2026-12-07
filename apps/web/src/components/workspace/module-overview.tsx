import { Upload } from "lucide-react";
import type { ReactNode } from "react";
import { SoonTag } from "@/components/soon-tag";
import { Button } from "@/components/ui/button";

/** The module's Overview: its STEP files and its saved versions. Both stay empty until Parts 4 and 5. */
export function ModuleOverview() {
  return (
    <div className="grid gap-4">
      <OverviewCard
        title="Source files"
        action={
          <>
            <SoonTag>Part 4</SoonTag>
            <Button variant="outline" disabled>
              <Upload data-icon="inline-start" />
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
            <SoonTag>Part 5</SoonTag>
            <Button variant="outline" disabled>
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
    <section aria-label={title} className="overflow-hidden rounded-xl border bg-surface">
      <div className="flex min-h-[52px] flex-wrap items-center justify-between gap-2.5 border-b py-2 pr-3 pl-4">
        <h2 className="text-sm font-semibold">{title}</h2>
        <div className="flex items-center gap-2">{action}</div>
      </div>
      <p className="px-4 py-6 text-sm text-muted-foreground">{empty}</p>
    </section>
  );
}
