"use client";

import { t } from "@kinemate/words";
import { ArrowRight, ChevronDown } from "lucide-react";
import { byLine, Choice, day, GROUP, Id, Line, type StepFile } from "@/components/model/version-switch";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { compareHref } from "@/lib/hrefs";

type Pair = { from: string; to: string };

/** The two STEP files beside each other, each a menu of the module's files (`files`, newest first) to choose another. `on` is the one the module is on. */
export function FilePair({ workspaceId, moduleId, from, to, files, on }: Pair & { workspaceId: string; moduleId: string; files: StepFile[]; on: string | null }) {
  /** The page with `id` in the place of `was`. The file that stands in the other place swaps with it. */
  const href = (was: string, id: string) => {
    const other = was === from ? to : from;
    const beside = id === other ? was : other;
    return compareHref(workspaceId, moduleId, was === from ? { from: id, to: beside } : { from: beside, to: id });
  };
  const menu = (label: string, chosen: string) => (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="quiet" size="sm" aria-label={t("shell.chosen", { label, choice: chosen })} className="shrink-0 gap-1 px-2 text-foreground tabular-nums" />}>
        {chosen}
        <ChevronDown className="-mr-1 size-3.5! text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={8} aria-label={label} className="w-76 max-w-[calc(100vw-1.5rem)]">
        <p className={GROUP}>{t("model.switch.files")}</p>
        {files.map((file) => (
          <Choice key={file.id} href={href(chosen, file.id)} current={file.id === chosen} title={`${file.fileName}\n${byLine(file.importedBy, file.importedAt)}`}>
            <Id>{file.id}</Id>
            <Line title={file.fileName} aside={file.id === on ? t("model.switch.inUse") : day(file.importedAt)} />
          </Choice>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  return (
    <>
      <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-border max-md:hidden" />
      {menu(t("compare.before"), from)}
      <ArrowRight aria-hidden size={14} className="shrink-0 text-muted-foreground" />
      {menu(t("compare.after"), to)}
    </>
  );
}
