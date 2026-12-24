"use client";

import { pinOf } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Pin } from "lucide-react";
import Link from "next/link";
import { cn } from "cn";
import { dotsOnHover } from "@/components/action-menu";
import { BuilderFace, useBuildersNow } from "@/components/machine/builders-now";
import { MachinePicture } from "@/components/machine/machine-picture";
import { ModuleMenu } from "@/components/workspace/module-menu";
import { usePins } from "@/hooks/use-pins";
import { moduleHref } from "@/lib/hrefs";
import { type BoardModule, DetailsButton, useBoard } from "./board";

/** What stands behind a module's name: a pin while it is pinned, and the face of who builds it now. It stands over a link that covers the card, so the face says who it is. */
export function ModuleMarks({ thing: { workspace, module }, size }: { thing: BoardModule; size?: string }) {
  const { isPinned } = usePins();
  const builder = useBuildersNow()?.[workspace.id]?.find(({ moduleId }) => moduleId === module.id);
  return (
    <span className="relative z-[2] flex shrink-0 items-center gap-1.5 empty:hidden">
      {isPinned(pinOf(workspace.id, module.id)) && <Pin role="img" aria-label={t("workspace.pinned")} className="size-3 shrink-0 fill-current text-muted-foreground" />}
      {builder && <BuilderFace builder={builder} size={size} />}
    </span>
  );
}

/**
 * A module as a tile: its machine in its own studio, and its name. The machine turns with the pointer. A click opens it,
 * the "i" shows its details, and "..." or a right-click its menu. The buttons show while you point at the tile.
 */
export function ModuleTile({ thing }: { thing: BoardModule }) {
  const { workspace, module } = thing;
  const { isShown } = useBoard();
  return (
    <ModuleMenu workspace={workspace} module={module} className={dotsOnHover}>
      {(dots) => (
        <article data-turns="" data-chosen={isShown(thing) ? "" : undefined} className="module-tile group">
          <Link href={moduleHref(workspace.id, module.id)} draggable={false} aria-label={module.name} title={module.name} className="absolute inset-0 z-[1] outline-none" />
          <MachinePicture workspaceId={workspace.id} module={module} className="aspect-[16/10] [--studio-corner:12px]" />
          <div className="relative mt-2 flex h-7 items-center gap-1.5">
            <h3 className="min-w-0 truncate text-sm font-semibold tracking-tight">{module.name}</h3>
            <ModuleMarks thing={thing} />
            <span className="relative z-[2] -mr-1.5 ml-auto flex shrink-0">
              <DetailsButton thing={thing} className={cn(dotsOnHover, isShown(thing) && "opacity-100")} />
              {dots}
            </span>
          </div>
        </article>
      )}
    </ModuleMenu>
  );
}
