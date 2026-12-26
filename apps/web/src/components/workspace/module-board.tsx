"use client";

import { type BrokenModule, type ModuleCard, pinOf, usualOrder } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { GalleryHorizontalEnd, List } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { useFrameStage } from "@/components/app-shell/app-shell";
import { Board, type BoardModule, type BoardWorkspace } from "@/components/board/board";
import { ModuleTile } from "@/components/board/module-tile";
import { LayoutGridIcon } from "@/components/icons/layout-grid";
import { Shelf } from "@/components/page/shelf";
import { FLUID } from "@/components/reveal";
import { type Choice, Segmented } from "@/components/segmented";
import { still } from "@/components/still-icon";
import { WorkspaceTitle } from "@/components/workspace-title";
import { usePins } from "@/hooks/use-pins";
import { remember } from "@/lib/page-cookies";
import { BrokenNote, ModuleTable } from "./module-table";
import type { ModuleView } from "./module-views";
import { Showroom } from "./showroom";
import { AddModuleButton } from "./workspace-actions";

const ShowroomIcon = still(GalleryHorizontalEnd);
const ListIcon = still(List);
const viewChoices = (): Choice<ModuleView>[] => [
  { value: "grid", label: t("workspace.views.grid"), icon: LayoutGridIcon },
  { value: "showroom", label: t("workspace.views.showroom"), icon: ShowroomIcon },
  { value: "list", label: t("workspace.views.list"), icon: ListIcon },
];

/**
 * A workspace's modules: as tiles, as one big machine at a time (the Showroom), or as a list. The pinned ones come first,
 * then the ones you opened last. The view you leave it in is remembered. A module whose module.json can't be read is shown too.
 */
export function ModuleBoard({ workspace, modules, broken, view: left }: { workspace: BoardWorkspace; modules: ModuleCard[]; broken: BrokenModule[]; view: ModuleView }) {
  const { isPinned } = usePins();
  const [kept, setView] = useState(left);
  // The Showroom shows machines, so it needs one.
  const view = kept === "showroom" && modules.length === 0 ? "grid" : kept;
  useFrameStage(view === "showroom");
  const placed = (module: ModuleCard) => ({ ...module, pinned: isPinned(pinOf(workspace.id, module.id)) });
  const things = modules.toSorted((a, b) => usualOrder(placed(a), placed(b))).map((module) => ({ workspace, module }));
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
  if (view === "showroom") {
    return (
      <Board showroom modules={things}>
        <Showroom workspace={workspace} modules={things} broken={broken} views={views} />
      </Board>
    );
  }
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
          {view === "grid" ? <Tiles things={things} broken={broken} /> : <ModuleTable things={things} broken={broken} />}
        </section>
      </Shelf>
    </Board>
  );
}

/** The modules as tiles, all of one size. */
function Tiles({ things, broken }: { things: BoardModule[]; broken: BrokenModule[] }) {
  return (
    <ul className="shelf-row gap-y-7 sm:gap-y-10">
      {things.map((thing) => (
        <motion.li key={thing.module.id} data-reflow="" layout="position" transition={FLUID} className="min-w-0">
          <ModuleTile thing={thing} />
        </motion.li>
      ))}
      {broken.map(({ folder, problem }) => (
        <li key={folder} data-reflow="" className="min-w-0">
          <article>
            <span className="slot grid aspect-[16/10] place-items-center p-3 text-center text-xs text-muted-foreground">
              <BrokenNote />
            </span>
            <h3 title={problem} className="mt-2 flex h-7 items-center text-sm font-semibold tracking-tight">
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
