"use client";

import type { ModuleSummary } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import Link from "next/link";
import type { ReactNode, RefObject } from "react";
import { useIconHover } from "@/components/animated-icon";
import { ArrowLeftIcon } from "@/components/icons/arrow-left";
import { buttonVariants } from "@/components/ui/button";
import { moduleHref } from "@/lib/hrefs";
import { EDGE } from "./panels";
import { Tool } from "./stage-tools";

/** The module's name with the way back, and what else stands in its row: the first row over an open left side, or a small card of its own. */
export function NameBar({ bar, docked, left, width, most = 440, workspaceId, module, back, title, tag, children }: { bar?: RefObject<HTMLDivElement | null>; /** How wide the card of its own may be. */ most?: number; docked: boolean; left: number; width: number; children?: ReactNode; /** A small tag after the name. It goes when the name needs its room. */ tag?: ReactNode; /** The title in place of the name, such as a field for it. */ title?: ReactNode } & ({ workspaceId: string; module: Pick<ModuleSummary, "id" | "name">; back?: undefined } | { /** Where a page with no module goes back to. */ back: { label: string; href: string }; workspaceId?: undefined; module?: undefined })) {
  const { ref, hover } = useIconHover();
  const way = back ?? { label: module.name, href: moduleHref(workspaceId, module.id) };
  return (
    <div ref={bar} style={{ transform: docked ? `translate(${left + 6}px, 6px)` : `translate(${left + EDGE}px, ${EDGE}px)`, maxWidth: docked ? width - 8 : Math.min(most, children ? 440 : 300) }} className={cn("menu flow absolute top-0 left-0 z-10 flex min-w-0 items-center gap-1 p-1", docked && "name-docked")}>
      <Tool label={t("model.nav.back", { workspace: way.label })} side="bottom" render={<Link href={way.href} className={buttonVariants({ variant: "quiet", size: "icon-sm" })} {...hover} />}>
        <ArrowLeftIcon ref={ref} size={16} />
      </Tool>
      {!docked && <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-border max-md:hidden" />}
      {title ?? (
        // One row high: a tag that has no room beside the whole name falls into a second one, which nobody sees.
        <div className="flex h-7 min-w-0 flex-wrap items-center overflow-hidden *:flex *:h-7 *:items-center">
          <h1 className="max-w-full pr-2.5 pl-1 max-md:hidden! text-(length:--fs-title) font-semibold tracking-[-0.01em]">
            <span data-says={module?.name} className="min-w-0 truncate">{module?.name}</span>
          </h1>
          {tag && <div>{tag}</div>}
        </div>
      )}
      {children}
    </div>
  );
}
