"use client";

import Link from "next/link";
import { t } from "@kinemate/words";
import { Eye } from "lucide-react";
import { cn } from "cn";
import { dotsOnHover } from "@/components/action-menu";
import { BuilderFace, useBuildersNow } from "@/components/machine/builders-now";
import { Tag } from "@/components/tag";
import { Tip } from "@/components/tip";
import { MachinePicture } from "@/components/machine/machine-picture";
import { ModuleMenu } from "@/components/workspace/module-menu";
import { moduleHref } from "@/lib/hrefs";
import { whenText } from "@/lib/when";
import { type BoardModule, DetailsButton, useBoard } from "./board";
import { PushPin } from "./push-pin";

/** How many cycles a module has, when it has several. */
export const CycleCount = ({ module: { cycles } }: { module: BoardModule["module"] }) => (cycles > 1 ? <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{t("counts.cycles", { count: cycles })}</span> : null);

/** What stands behind a module's name: an eye when only a newer Kinemate can change it, and the face of who builds it now. It stands over a link that covers the card, so the face says who it is. */
export function ModuleMarks({ thing: { workspace, module }, size }: { thing: BoardModule; size?: string }) {
  const builder = useBuildersNow()?.[workspace.id]?.find(({ moduleId }) => moduleId === module.id);
  return (
    <span className="relative z-[2] flex shrink-0 items-center gap-1.5 empty:hidden">
      {module.newer && (
        <Tip label={t("builder.newer.detail")}>
          <Eye role="img" aria-label={t("builder.newer.title")} className="size-3.5 text-muted-foreground" />
        </Tip>
      )}
      {builder && <BuilderFace builder={builder} size={size} />}
    </span>
  );
}

/**
 * A module as a tile: its machine in its own studio, its name, and when it changed. The machine turns slowly while you point at it. A click opens it,
 * the "i" shows its details, and "..." or a right-click its menu. A push pin in the picture's corner keeps it at the top. The buttons show while you point at the tile.
 */
export function ModuleTile({ thing }: { thing: BoardModule }) {
  const { workspace, module } = thing;
  const { isShown } = useBoard();
  return (
    <ModuleMenu workspace={workspace} module={module} className={dotsOnHover}>
      {(dots) => (
        <article data-turns="" data-chosen={isShown(thing) ? "" : undefined} className="module-tile group">
          <Link href={moduleHref(workspace.id, module.id)} draggable={false} aria-label={module.name} className="absolute inset-0 z-[1] outline-none" />
          <div className="relative">
            <MachinePicture workspaceId={workspace.id} module={module} className="aspect-[16/10]" />
            <PushPin thing={thing} />
            {module.cycles > 1 && <Tag className="pointer-events-none absolute bottom-2 left-2">{t("counts.cycles", { count: module.cycles })}</Tag>}
          </div>
          <div className="relative mt-1 flex h-8 items-center gap-1.5 pr-0.5 pl-2">
            <h3 className="min-w-0 truncate text-[13px] font-semibold tracking-tight">{module.name}</h3>
            <ModuleMarks thing={thing} />
            <span className="ml-auto grid shrink-0 items-center justify-items-end *:[grid-area:1/1]">
              <span suppressHydrationWarning className="tile-when pr-1.5 text-xs text-muted-foreground tabular-nums">
                {whenText(module.updatedAt)}
              </span>
              <span className="relative z-[2] flex">
                <DetailsButton thing={thing} className={cn(dotsOnHover, isShown(thing) && "opacity-100")} />
                {dots}
              </span>
            </span>
          </div>
        </article>
      )}
    </ModuleMenu>
  );
}
