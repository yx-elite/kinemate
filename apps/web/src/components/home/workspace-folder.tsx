"use client";

import { type CardBuilder, type ModuleCard, pinOf, type WorkspaceCard } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Pin } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { cn } from "cn";
import { FolderBack } from "@/components/home/folder-picture";
import { BuilderFace } from "@/components/machine/builders-now";
import { MachinePicture } from "@/components/machine/machine-picture";
import { StatusDot } from "@/components/status-dot";
import { WorkspaceMenu } from "@/components/workspace-menu";
import { usePins } from "@/hooks/use-pins";
import { workspaceHref } from "@/lib/hrefs";

/** Where a paper floats over the open folder, in shares of its own size, how far it leans there and how small it gets. */
type Place = { x: number; y: number; turn: number; size: number };

/** The places for one paper, for two, and so on. */
const FLOATS: Place[][] = [
  [{ x: 0, y: -48, turn: -3, size: 0.8 }],
  [
    { x: -31, y: -58, turn: -6, size: 0.6 },
    { x: 31, y: -64, turn: 5, size: 0.6 },
  ],
  [
    { x: -36, y: -36, turn: -7, size: 0.52 },
    { x: 1, y: -84, turn: 3, size: 0.52 },
    { x: 37, y: -40, turn: 7, size: 0.52 },
  ],
  [
    { x: -38, y: -30, turn: -7, size: 0.5 },
    { x: 36, y: -33, turn: 6, size: 0.5 },
    { x: -26, y: -83, turn: -4, size: 0.5 },
    { x: 29, y: -87, turn: 7, size: 0.5 },
  ],
];

/** How each paper lies in the closed folder, the first one in front. */
const LIES = [
  { y: 0, turn: 0 },
  { y: -4, turn: 2.5 },
  { y: -5, turn: -3 },
  { y: -3, turn: 1 },
];

/**
 * A workspace as a folder: its name on the flap, and its first machines as papers that look out of it. While you point
 * at it, it opens and the papers float over it. A click opens the workspace; a right-click opens its menu.
 */
export function WorkspaceFolder({ card, builders }: { card: WorkspaceCard; builders: CardBuilder[] }) {
  const { isPinned } = usePins();
  // A module with no STEP file has no picture yet, so it is no paper.
  const machines = card.modules.filter((module) => module.revision);
  const builder = builders.find(({ state }) => state === "not-responding") ?? builders[0];
  // Damaged ones come first. The others only wait for an update.
  const damaged = card.broken.filter(({ newer }) => !newer).length;
  const bad = card.problem !== null || damaged > 0;
  const unread = damaged > 0 ? t("workspace.broken.modules", { count: damaged }) : card.broken.length > 0 && t("workspace.broken.newer", { count: card.broken.length });
  const why = card.problem ?? card.broken.map((module) => t("workspace.broken.why", module)).join("\n");
  return (
    <WorkspaceMenu workspace={card} withOpen className="pointer-events-auto -mr-1 opacity-0 group-hover/folder:opacity-100 focus-visible:opacity-100 data-open:opacity-100 pointer-coarse:opacity-100">
      {(dots, open) => (
        <article aria-label={card.name} data-open={open ? "" : undefined} className="folder group/folder">
          <Link href={workspaceHref(card.id)} aria-label={t("home.folder.open", { name: card.name })} data-says={why || undefined} className="absolute inset-0 outline-none" />
          <FolderBack blank={machines.length === 0} />
          {machines.map((module, i) => <Paper key={module.id} workspaceId={card.id} module={module} i={i} place={FLOATS[machines.length - 1][i]} />).reverse()}
          <div className="folder-front">
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-sm leading-5 font-semibold tracking-tight">{card.name}</h2>
              {card.problem || unread ? (
                <StatusDot state={bad ? "bad" : "busy"} className={cn("max-w-full text-xs", bad && "text-bad")}>
                  {card.problem ? t("home.folder.cantRead") : unread}
                </StatusDot>
              ) : (
                <p className="text-xs text-muted-foreground tabular-nums">{card.count === 0 ? t("home.folder.empty") : t("counts.modules", { count: card.count })}</p>
              )}
            </div>
            <span className="flex h-7 shrink-0 items-center gap-1 text-muted-foreground">
              {dots}
              {isPinned(pinOf(card.id)) && <Pin role="img" aria-label={t("home.folder.pinned")} className={cn("size-3 fill-current", !builder && "mr-1")} />}
              {builder && <BuilderFace builder={builder} className="pointer-events-auto mr-1" />}
            </span>
          </div>
        </article>
      )}
    </WorkspaceMenu>
  );
}

function Paper({ workspaceId, module, i, place }: { workspaceId: string; module: ModuleCard; i: number; place: Place }) {
  const style = {
    "--i": i,
    "--rest-y": `${LIES[i].y}%`,
    "--rest-turn": `${LIES[i].turn}deg`,
    "--x": `${place.x}%`,
    "--y": `${place.y}%`,
    "--turn": `${place.turn}deg`,
    "--size": place.size,
  } as CSSProperties;
  return (
    <span className="folder-paper" style={style}>
      <MachinePicture still workspaceId={workspaceId} module={module} className="aspect-[16/10]" />
    </span>
  );
}
