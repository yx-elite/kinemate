import type { BrokenModule, ModuleSummary } from "@kinemate/schema";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { SectionCard } from "@/components/section-card";
import { StatusDot } from "@/components/status-dot";
import { moduleHref } from "@/lib/hrefs";
import { AddModuleButton } from "./workspace-actions";

const cells = "grid grid-cols-[minmax(0,1fr)_auto_16px] items-center gap-4 px-4 max-sm:grid-cols-[minmax(0,1fr)_16px]";

/** The modules of a workspace, one row each. A module whose module.json can't be read gets a row too. */
export function ModuleRows({ workspaceId, modules, broken }: { workspaceId: string; modules: ModuleSummary[]; broken: BrokenModule[] }) {
  return (
    <SectionCard
      titleId="modules-title"
      title={
        <>
          Modules <span className="ml-1 font-mono text-xs font-normal text-muted-foreground">{modules.length + broken.length}</span>
        </>
      }
    >
      <ul className="divide-y divide-border/50">
        {modules.map((module) => (
          <li key={module.id}>
            <Link href={moduleHref(workspaceId, module.id)} className={`${cells} py-3 transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring`}>
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium">{module.name}</span>
                <span className="truncate font-mono text-xs text-muted-foreground">modules/{module.id}</span>
              </span>
              <StatusDot state={module.latestRevision ? "ok" : "empty"} className="text-[13px] text-muted-foreground max-sm:hidden">
                {module.latestRevision ? `STEP ${module.latestRevision}` : "No STEP yet"}
              </StatusDot>
              <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
            </Link>
          </li>
        ))}
        {broken.map((module) => (
          <li key={module.folder} className={`${cells} py-3`}>
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-medium">{module.folder}</span>
              <span className="text-xs break-words text-muted-foreground">{module.problem}</span>
            </span>
            <StatusDot state="bad" className="text-[13px] text-bad max-sm:hidden">
              Can&apos;t read module.json
            </StatusDot>
            <span />
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

export function NoModules({ workspaceId }: { workspaceId: string }) {
  return (
    <section className="slot flex flex-col items-center gap-4 px-card py-14 text-center">
      <div className="flex flex-col gap-1.5">
        <h2 className="font-heading text-lg font-semibold tracking-tight">No modules yet</h2>
        <p className="max-w-[46ch] text-sm text-muted-foreground">
          A module is one section of the machine, such as Infeed or Gripper. Add one, then import its STEP file on its page.
        </p>
      </div>
      <AddModuleButton workspaceId={workspaceId} />
    </section>
  );
}
