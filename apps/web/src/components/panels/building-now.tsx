"use client";

import Link from "next/link";
import { cn } from "cn";
import { PanelLabel, panelRow } from "@/components/app-shell/panel";
import { BuilderFace, builderName, useBuildersNow } from "@/components/machine/builders-now";
import { moduleHref } from "@/lib/hrefs";

/** Everyone who builds a module now, in the workspaces of `names` (each one's name, by its id), each as a way to that module. Nothing while nobody does. */
export function BuildingNow({ names }: { names: ReadonlyMap<string, string> }) {
  const all = useBuildersNow() ?? {};
  // A builder whose computer stopped answering matters most, so they come first.
  const rows = [...names].flatMap(([id, workspace]) => (all[id] ?? []).map((builder) => ({ id, workspace, builder }))).sort((a, b) => Number(b.builder.state === "not-responding") - Number(a.builder.state === "not-responding"));
  if (rows.length === 0) return null;
  return (
    <section aria-label="Building now" className="arrive flex flex-col gap-0.5">
      <PanelLabel>Building now</PanelLabel>
      {rows.map(({ id, workspace, builder }) => {
        const stopped = builder.state === "not-responding";
        return (
          <Link key={`${id}/${builder.moduleId}`} href={moduleHref(id, builder.moduleId)} title={`${builder.module} in ${workspace}`} className={panelRow}>
            <BuilderFace builder={builder} size="size-4.5" className="-ml-px [--face-edge:var(--km-panel)]" />
            <span className="min-w-0 flex-1 truncate">{builder.module}</span>
            <span className={cn("shrink-0 text-xs text-muted-foreground", stopped && "text-bad")}>{stopped ? "Not responding" : builderName(builder)}</span>
          </Link>
        );
      })}
    </section>
  );
}
