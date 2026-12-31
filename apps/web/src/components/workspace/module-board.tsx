"use client";

import { type BrokenModule, type ModuleCard, pinOf, usualOrder } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { LayoutGrid, List } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { Board, type BoardWorkspace } from "@/components/board/board";
import { ModuleTile } from "@/components/board/module-tile";
import { Shelf } from "@/components/page/shelf";
import { FLUID } from "@/components/reveal";
import { type Choice, Segmented } from "@/components/segmented";
import { still } from "@/components/still-icon";
import { WorkspaceTitle } from "@/components/workspace-title";
import { groupsOf, type ModuleGroup, namesGroups } from "@/lib/module-groups";
import { usePins } from "@/hooks/use-pins";
import { remember } from "@/lib/page-cookies";
import { BrokenNote, ModuleTable } from "./module-table";
import type { ModuleView } from "./module-views";
import { AddModuleButton } from "./workspace-actions";

const GridIcon = still(LayoutGrid);
const ListIcon = still(List);
const viewChoices = (): Choice<ModuleView>[] => [
  { value: "grid", label: t("workspace.views.grid"), icon: GridIcon },
  { value: "list", label: t("workspace.views.list"), icon: ListIcon },
];

/**
 * A workspace's modules: as tiles or as a list. They stand in groups: the pinned
 * ones, the ones you opened lately, and the others. The view you leave it in is remembered. A module whose module.json can't be read is shown too.
 */
export function ModuleBoard({ workspace, modules, broken, view: left }: { workspace: BoardWorkspace; modules: ModuleCard[]; broken: BrokenModule[]; view: ModuleView }) {
  const { isPinned } = usePins();
  const [view, setView] = useState(left);
  const placed = (module: ModuleCard) => ({ ...module, pinned: isPinned(pinOf(workspace.id, module.id)) });
  const things = modules.toSorted((a, b) => usualOrder(placed(a), placed(b))).map((module) => ({ workspace, module }));
  const groups = groupsOf(things, ({ module }) => isPinned(pinOf(workspace.id, module.id)));
  const views = (
    <Segmented
      label={t("workspace.views.label")}
      icons
      value={view}
      choices={viewChoices()}
      onChange={(next) => {
        setView(next);
        remember("modules", next);
      }}
    />
  );
  return (
    <Board modules={things}>
      <Shelf
        title={<WorkspaceTitle workspace={workspace} />}
        actions={
          <>
            {views}
            <AddModuleButton workspaceId={workspace.id} />
          </>
        }
      >
        <section key={view} aria-label={t("workspace.modules")} className="arrive pt-2">
          {view === "grid" ? <Tiles groups={groups} broken={broken} /> : <ModuleTable groups={groups} broken={broken} />}
        </section>
      </Shelf>
    </Board>
  );
}

/** The modules as tiles, all of one size, in their groups. All stand in one list, so a tile you pin glides to its new group and its pin keeps the focus. */
function Tiles({ groups, broken }: { groups: ModuleGroup[]; broken: BrokenModule[] }) {
  const named = namesGroups(groups);
  return (
    <ul className="shelf-row gap-y-5 [--shelf-gap:12px] sm:[--shelf-gap:20px]">
      {groups.flatMap(({ name, things }) => [
          named && (
            <motion.li key={`group ${name}`} layout="position" transition={FLUID} className="col-span-full -mb-2 not-first:mt-3">
              <h2 className="text-[13px] font-medium text-muted-foreground">{t(`workspace.groups.${name}`)}</h2>
            </motion.li>
          ),
          ...things.map((thing) => (
            <motion.li key={thing.module.id} data-reflow="" layout="position" transition={FLUID} className="min-w-0">
              <ModuleTile thing={thing} />
            </motion.li>
          )),
        ])}
      {broken.map(({ folder, problem, newer }) => (
        <li key={folder} data-reflow="" className="min-w-0">
          <article className="module-tile">
            <span className="studio aspect-[16/10]" data-empty="">
              <span className="absolute inset-0 grid place-items-center p-3 text-center text-xs text-muted-foreground">
                <BrokenNote newer={newer} />
              </span>
            </span>
            <h3 data-says={problem} className="mt-1 flex h-8 items-center px-2 text-[13px] font-semibold tracking-tight">
              <span className="truncate">{folder}</span>
            </h3>
          </article>
        </li>
      ))}
    </ul>
  );
}

export function NoModules({ workspaceId }: { workspaceId: string }) {
  return (
    <section className="slot flex flex-col items-center gap-4 px-card py-14 text-center">
      <div className="flex flex-col gap-1.5">
        <h2 className="font-heading text-lg font-semibold tracking-tight">{t("workspace.empty.title")}</h2>
        <p className="max-w-[46ch] text-sm text-muted-foreground">{t("workspace.empty.detail")}</p>
      </div>
      <AddModuleButton workspaceId={workspaceId} />
    </section>
  );
}
