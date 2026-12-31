"use client";

import { t } from "@kinemate/words";
import Link from "next/link";
import { cn } from "cn";
import { PanelLabel, panelRow } from "@/components/app-shell/panel";
import { SignSlot, useKinoraSigns, withSign } from "@/components/kinora-sign";
import { BuilderFace, builderName, useBuildersNow } from "@/components/machine/builders-now";
import { moduleHref } from "@/lib/hrefs";

/** Everyone who builds a module now, in the workspaces of `names` (each one's name, by its id), each as a way to that module. Nothing while nobody does. */
export function BuildingNow({ names }: { names: ReadonlyMap<string, string> }) {
  const all = useBuildersNow() ?? {};
  const signs = useKinoraSigns();
  // A builder whose computer stopped answering matters most, so they come first.
  const rows = [...names].flatMap(([id, workspace]) => (all[id] ?? []).map((builder) => ({ id, workspace, builder }))).sort((a, b) => Number(b.builder.state === "not-responding") - Number(a.builder.state === "not-responding"));
  if (rows.length === 0) return null;
  return (
    <section aria-label={t("shell.buildingNow")} className="arrive flex flex-col gap-0.5">
      <PanelLabel>{t("shell.buildingNow")}</PanelLabel>
      {rows.map(({ id, workspace, builder }) => {
        const stopped = builder.state === "not-responding";
        const sign = signs((place) => place.workspace === id && place.module === builder.moduleId);
        return (
          <Link key={`${id}/${builder.moduleId}`} href={moduleHref(id, builder.moduleId)} data-says={withSign(t("shell.moduleIn", { module: builder.module, workspace }), sign)} className={panelRow}>
            <BuilderFace builder={builder} size="size-4.5" className="-ml-px [--face-edge:var(--km-bg)]" />
            <span className="min-w-0 flex-1 truncate">{builder.module}</span>
            <SignSlot sign={sign} />
            <span className={cn("shrink-0 text-xs text-muted-foreground", stopped && "text-bad")}>{stopped ? t("shell.notResponding") : builderName(builder)}</span>
          </Link>
        );
      })}
    </section>
  );
}
