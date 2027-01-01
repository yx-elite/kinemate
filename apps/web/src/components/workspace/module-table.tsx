"use client";

import type { BrokenModule } from "@kinemate/schema";
import { t, numberText } from "@kinemate/words";
import { motion } from "motion/react";
import Link from "next/link";
import { cn } from "cn";
import { dotsOnHover } from "@/components/action-menu";
import { type BoardModule, DetailsButton, useBoard } from "@/components/board/board";
import { CycleCount, ModuleMarks } from "@/components/board/module-tile";
import { MachinePicture } from "@/components/machine/machine-picture";
import { FLUID } from "@/components/reveal";
import { StatusDot } from "@/components/status-dot";
import { moduleHref } from "@/lib/hrefs";
import { type ModuleGroup, namesGroups } from "@/lib/module-groups";
import { noMotionText, seconds } from "@/lib/module-facts";
import { whenText } from "@/lib/when";
import { ModuleMenu } from "./module-menu";

/** The columns, fewer in a narrow list: the name, its parts and its cycle are the last to go. */
const COLUMNS =
  "grid items-center gap-x-4 grid-cols-[minmax(0,1fr)_56px] @md:grid-cols-[minmax(0,1fr)_3.5rem_8.5rem_56px] @2xl:grid-cols-[minmax(0,1fr)_3.5rem_9rem_3rem_3rem_56px] @3xl:grid-cols-[minmax(0,1fr)_3.5rem_9rem_3rem_3rem_5rem_56px] pr-2 pl-3";
const FROM = { md: "hidden @md:block", "2xl": "hidden @2xl:block", "3xl": "hidden @3xl:block" } as const;

/** The modules as a list, to compare them: how many parts, how long each cycle is beside the others, its newest version and STEP file, and when it changed. */
export function ModuleTable({ groups, broken }: { groups: ModuleGroup[]; broken: BrokenModule[] }) {
  const things = groups.flatMap((group) => group.things);
  const named = namesGroups(groups);
  const longest = Math.max(0, ...things.map(({ module }) => module.cycle ?? 0));
  return (
    <div className="tray @container">
      <div aria-hidden className={cn(COLUMNS, "h-9 text-xs text-muted-foreground")}>
        <span className="pl-1">{t("workspace.columns.module")}</span>
        <span className={cn(FROM.md, "text-right")}>{t("workspace.columns.parts")}</span>
        <span className={FROM.md}>{t("workspace.columns.cycle")}</span>
        <span className={FROM["2xl"]}>{t("workspace.columns.version")}</span>
        <span className={FROM["2xl"]}>STEP</span>
        <span className={cn(FROM["3xl"], "text-right")}>{t("workspace.columns.changed")}</span>
        <span />
      </div>
      <ul className="sheet divide-y divide-border/50 overflow-hidden">
        {groups.flatMap(({ name, things: own }) => [
            named && (
              <motion.li key={`group ${name}`} layout="position" transition={FLUID} className="flex h-8 items-center bg-muted/40 px-4">
                <h2 className="text-xs font-medium text-muted-foreground">{t(`workspace.groups.${name}`)}</h2>
              </motion.li>
            ),
            ...own.map((thing) => (
              <motion.li key={thing.module.id} layout="position" transition={FLUID}>
                <Row thing={thing} longest={longest} />
              </motion.li>
            )),
          ])}
        {broken.map(({ folder, problem, newer }) => (
          <li key={folder} className="flex min-h-12 items-center gap-4 px-4 py-2 text-[13px]">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium">{folder}</span>
              <span className="text-xs break-words text-muted-foreground">{problem}</span>
            </span>
            <BrokenNote newer={newer} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Row({ thing, longest }: { thing: BoardModule; longest: number }) {
  const { workspace, module } = thing;
  const { isShown } = useBoard();
  const shown = isShown(thing);
  return (
    <ModuleMenu workspace={workspace} module={module} className={dotsOnHover}>
      {(dots) => (
        <article data-turns="" className={cn(COLUMNS, "group relative h-12 text-[13px] tabular-nums transition-colors hover:bg-muted/60", shown && "bg-muted hover:bg-muted")}>
          <Link href={moduleHref(workspace.id, module.id)} draggable={false} aria-label={module.name} className="covers" />
          <span className="flex min-w-0 items-center gap-3">
            <MachinePicture workspaceId={workspace.id} module={module} className="h-8 w-12 [--studio-corner:6px]" />
            <span className="min-w-0 truncate font-medium">{module.name}</span>
            <ModuleMarks thing={thing} />
            <CycleCount module={module} />
          </span>
          <span className={cn(FROM.md, "text-right")}>{module.parts === null ? "–" : numberText(module.parts)}</span>
          <span className={cn("hidden items-center gap-2.5 @md:flex", module.cycle === null && "text-muted-foreground")}>
            {module.cycle === null ? (
              noMotionText(module)
            ) : (
              <>
                <span aria-hidden className="cycle-bar flex-1">
                  <i style={{ width: `${(module.cycle / longest) * 100}%` }} />
                </span>
                <span className="w-13 text-right">{seconds(module.cycle)}</span>
              </>
            )}
          </span>
          <span className={cn(FROM["2xl"], !module.version && "text-muted-foreground")}>{module.version ?? "–"}</span>
          <span className={cn(FROM["2xl"], !module.revision && "text-muted-foreground")}>{module.revision ?? "–"}</span>
          <span suppressHydrationWarning className={cn(FROM["3xl"], "text-right text-balance text-muted-foreground")}>
            {whenText(module.updatedAt)}
          </span>
          <span className="relative z-[2] flex">
            <DetailsButton thing={thing} className={cn(dotsOnHover, shown && "opacity-100")} />
            {dots}
          </span>
        </article>
      )}
    </ModuleMenu>
  );
}

/** What stands in the place of a module whose module.json can't be read: damaged, or saved by a newer Kinemate (`newer`). */
export function BrokenNote({ newer }: { newer?: boolean }) {
  if (newer) return <StatusDot state="busy">{t("builder.newer.cantOpen")}</StatusDot>;
  return (
    <StatusDot state="bad" className="text-bad">
      {t("workspace.broken.file")}
    </StatusDot>
  );
}
