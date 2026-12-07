import { Idle } from "@kinemate/design";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageBody, PageHeader } from "@/components/page/page-header";

export default function HomePage() {
  return (
    <PageBody>
      <PageHeader title="Workspaces" description="Each workspace holds one machine: its STEP files and saved versions." />
      <section className="flex flex-col items-center gap-4 rounded-xl border bg-surface px-6 py-16 text-center">
        <div className="grid size-16 place-items-center rounded-xl bg-carbon">
          <Idle theme="dark" size={44} decorative />
        </div>
        <div className="flex flex-col gap-1">
          <h2 className="font-heading text-lg font-semibold tracking-tight">No workspaces yet</h2>
          <p className="max-w-sm text-sm text-muted-foreground">Create a workspace, then import a STEP file to start.</p>
        </div>
        <Button size="lg" disabled>
          <Plus data-icon="inline-start" />
          New workspace
        </Button>
      </section>
    </PageBody>
  );
}
