"use client";

import { Mark } from "@kinemate/design";
import { type CardBuilder, CardBuilders, shownName, type WorkspaceCard } from "@kinemate/schema";
import { Monitor, Server } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { cn } from "cn";
import { useIconHover } from "@/components/animated-icon";
import { ASK_EVERY } from "@/components/builder-state";
import { ArrowUpRightIcon } from "@/components/icons/arrow-up-right";
import { PersonAvatar } from "@/components/person-avatar";
import { FLUID } from "@/components/reveal";
import { Segmented } from "@/components/segmented";
import { DOTS, StatusDot } from "@/components/status-dot";
import { Tag } from "@/components/tag";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { WorkspaceMenu } from "@/components/workspace-menu";
import { useReadWhileShown } from "@/hooks/use-read-while-shown";
import { api } from "@/lib/api";
import { moduleHref, workspaceHref } from "@/lib/hrefs";

const FILTERS = [
  { value: "all", label: "All", keep: () => true, none: "" },
  { value: "local", label: "This computer", keep: (card: WorkspaceCard) => !card.network, none: "No workspaces on this computer yet." },
  { value: "network", label: "Network drive", keep: (card: WorkspaceCard) => card.network, none: "No workspaces on a network drive yet." },
] as const;

type FilterId = (typeof FILTERS)[number]["value"];

/** The workspace cards, with a choice of where each workspace lives. Who builds what stays up to date. */
export function WorkspaceGrid({ cards }: { cards: WorkspaceCard[] }) {
  const [filterId, setFilterId] = useState<FilterId>("all");
  const [builders, setBuilders] = useState<CardBuilders>({});
  // A failed read keeps the builders shown. The next one tries again.
  useReadWhileShown(() => api.get("workspaces", CardBuilders).then(setBuilders, () => undefined), ASK_EVERY);
  const filter = FILTERS.find((candidate) => candidate.value === filterId) ?? FILTERS[0];
  const shown = cards.filter(filter.keep);

  return (
    <div className="flex flex-col gap-stack">
      <Segmented
        label="Where the workspaces live"
        value={filterId}
        onChange={setFilterId}
        choices={FILTERS.map(({ value, label, keep }) => ({ value, label, count: cards.filter(keep).length }))}
        className="self-start"
      />
      {shown.length > 0 ? (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-stack">
          {shown.map((card) => (
            <li key={card.id} className="flex">
              <Card card={card} builders={builders[card.id] ?? []} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="slot px-card py-10 text-center text-sm text-muted-foreground">{filter.none}</p>
      )}
    </div>
  );
}

function Card({ card, builders }: { card: WorkspaceCard; builders: CardBuilder[] }) {
  const [hovered, setHovered] = useState(false);
  const { ref: arrowRef, hover: arrowHover } = useIconHover();
  const moduleCount = `${card.modules} ${card.modules === 1 ? "module" : "modules"}`;
  const stacked = new Set(builders.map((builder) => builder.person?.user)).size > 1;

  return (
    <motion.article
      whileHover={{ y: -2 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      onMouseEnter={(e) => {
        setHovered(true);
        arrowHover.onMouseEnter(e);
      }}
      onMouseLeave={(e) => {
        setHovered(false);
        arrowHover.onMouseLeave(e);
      }}
      className="tray card-link group relative flex w-full flex-col has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring"
    >
      <Link href={workspaceHref(card.id)} aria-label={`Open ${card.name}`} className="absolute inset-0 z-[1] outline-none" />
      <div className="sheet flex flex-1 flex-col overflow-hidden">
        {/* Milestone 3 puts a real picture of the model on this stage. */}
        <div className="stage relative grid aspect-[16/9] place-items-center pb-5">
          <motion.div
            animate={hovered ? { scale: 1.09, y: -2, rotate: -3 } : { scale: 1, y: 0, rotate: 0 }}
            transition={{ type: "spring", stiffness: 360, damping: 22 }}
          >
            <Mark theme="light" size={44} decorative className="dark:hidden" />
            <Mark theme="dark" size={44} decorative className="hidden dark:block" />
          </motion.div>
          <div aria-hidden className="stage-fade pointer-events-none absolute inset-0" />
        </div>
        <div className="relative -mt-1.5 flex flex-1 flex-col px-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="truncate text-[15px] leading-snug font-semibold">{card.name}</h3>
            {/* Above the link that covers the card, so it opens the menu instead of the workspace.
                Pulled out by its padding, so the dots end where the text does. */}
            <WorkspaceMenu workspace={card} withOpen className="relative z-[2] -my-1.5 -mr-1.5 shrink-0" />
          </div>
          <FolderPath folder={card.folder} network={card.network} href={workspaceHref(card.id)} />
          <div className="mt-auto flex h-11 items-center justify-between gap-2 border-t text-[13px]">
            {card.problem ? (
              <StatusDot state="bad" className="max-w-full text-bad">
                <span className="truncate" title={card.problem}>
                  Can&apos;t read workspace.json
                </span>
              </StatusDot>
            ) : (
              <Tag className="h-5 shrink-0 px-2 font-sans text-[11.5px] font-medium">{moduleCount}</Tag>
            )}
            {/* When multiple people are stacked, the faces own the corner and fan out on hover. With 0 or 1 person, hovering slides "Open" in. */}
            <span className="flex shrink-0 items-center">
              <BuilderFaces workspaceId={card.id} builders={builders} cardHovered={stacked && hovered} />
              {!stacked && (
                <motion.span aria-hidden initial={false} animate={hovered ? { width: "auto", opacity: 1, y: 0 } : { width: 0, opacity: 0, y: 4 }} transition={FLUID} className="overflow-hidden">
                  <span className="inline-flex items-center gap-1 pl-2.5 text-xs font-medium whitespace-nowrap text-foreground">
                    Open
                    <ArrowUpRightIcon ref={arrowRef} size={13} />
                  </span>
                </motion.span>
              )}
            </span>
          </div>
        </div>
      </div>
    </motion.article>
  );
}

/** Splits a folder path before its final separator so long paths truncate in the middle while keeping the start and folder name visible. */
function splitFolderPath(folder: string): [string, string] | null {
  const trimmed = folder.replace(/[\\/]+$/, "");
  const lastSep = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  if (lastSep <= 0) return null;
  return [trimmed.slice(0, lastSep), trimmed.slice(lastSep)];
}

/** Single-line folder path with middle truncation and a full-path tooltip, keeping every card the same height. */
function FolderPath({ folder, network, href }: { folder: string; network: boolean; href: string }) {
  const Where = network ? Server : Monitor;
  const parts = splitFolderPath(folder);
  return (
    <Tooltip>
      <TooltipTrigger render={<Link href={href} tabIndex={-1} className="relative z-[2] mt-1.5 mb-3.5 flex min-w-0 items-center gap-1.5 text-xs leading-normal text-muted-foreground" />}>
        <Where aria-label={network ? "Network drive" : "This computer"} className="size-3.5 shrink-0 transition-colors group-hover:text-foreground" />
        {parts ? (
          <span className="flex min-w-0 flex-1">
            <span className="truncate">{parts[0]}</span>
            <span className="max-w-[60%] shrink-0 truncate">{parts[1]}</span>
          </span>
        ) : (
          <span className="truncate">{folder}</span>
        )}
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start" className="max-w-sm break-all">
        {folder}
      </TooltipContent>
    </Tooltip>
  );
}

/** At most this many faces on the card; the rest are counted in "+N". */
const MAX_FACES = 3;
const FACE_SIZE = "size-6.5";
const FACE_SPREAD = 10;

/** Smooth, compositor-only spring for fanning stacked faces out and back. */
const FAN = { type: "spring", stiffness: 420, damping: 30, mass: 0.8 } as const;

/** A stack of faces, one per person on the card. Hovering the card fans them out once smoothly; pointing at, tabbing to or tapping the stack lists everyone who is building. */
function BuilderFaces({ workspaceId, builders, cardHovered }: { workspaceId: string; builders: CardBuilder[]; cardHovered: boolean }) {
  const [open, setOpen] = useState(false);
  const still = useReducedMotion();
  if (builders.length === 0) return null;
  // A builder who stopped matters most, so they come first.
  const rows = builders.toSorted((a, b) => Number(b.state === "not-responding") - Number(a.state === "not-responding"));
  const people = [...new Map(rows.map((row) => [row.person?.user, row.person])).values()];
  const stale = rows.filter((row) => row.state === "not-responding").length;
  const counts = [
    { text: `${rows.length - stale} active`, bad: false, show: stale < rows.length },
    { text: `${stale} not responding`, bad: true, show: stale > 0 },
  ].filter((count) => count.show);
  const faces = people.slice(0, MAX_FACES).map((person) => <PersonAvatar key={person?.user ?? "?"} person={person} alt={person ? shownName(person) : undefined} className={FACE_SIZE} />);
  if (people.length > MAX_FACES) faces.push(<CountFace key="+" count={people.length - MAX_FACES} />);
  const fanned = faces.length > 1 && (cardHovered || open);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      {/* Above the link that covers the card, so pointing, tabbing or tapping here opens the list. */}
      <PopoverTrigger openOnHover delay={150} aria-label={counts.map((count) => count.text).join(" · ")} render={<button type="button" className="relative z-[2] -m-1 flex cursor-default p-1" />}>
        {faces.map((face, i) => (
          <motion.span
            key={face.key}
            initial={false}
            animate={{ x: fanned ? -(faces.length - 1 - i) * FACE_SPREAD : 0 }}
            transition={still ? { duration: 0 } : FAN}
            style={{ zIndex: i + 1 }}
            className={cn("relative flex rounded-full border-2 border-(--fill-sheet)", i > 0 && "-ml-2.5")}
          >
            {face}
          </motion.span>
        ))}
      </PopoverTrigger>
      <PopoverContent side="top" align="end" className="w-80">
        <p className="px-2 pt-1 pb-1.5 text-xs text-muted-foreground">
          {counts.map((count, i) => (
            <span key={count.text} className={cn(count.bad && "text-bad")}>
              {i > 0 && " · "}
              {count.text}
            </span>
          ))}
        </p>
        <ul aria-label="Building now" className="grid max-h-44 auto-rows-max grid-cols-[auto_minmax(0,auto)_minmax(0,1fr)] overflow-y-auto">
          {rows.map((row) => (
            <BuilderRow key={row.moduleId} workspaceId={workspaceId} row={row} />
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** The "+N" circle after the faces, for the people who don't fit. */
function CountFace({ count }: { count: number }) {
  return (
    <Avatar className={FACE_SIZE}>
      <AvatarFallback className="bg-(--fill-raised) text-[11px] font-semibold text-foreground">+{count}</AvatarFallback>
    </Avatar>
  );
}

/** One person on one module, as a link to it. A stopped builder gets a red name and a red dot on their face. A long name stops at 8rem, so the modules line up; both are cut with "…" and shown whole on hover. */
function BuilderRow({ workspaceId, row: { moduleId, module, person, mine, state } }: { workspaceId: string; row: CardBuilder }) {
  const name = mine ? "You" : person ? shownName(person) : "Someone";
  const stale = state === "not-responding";
  return (
    <li className="col-span-full grid grid-cols-subgrid">
      <Link href={moduleHref(workspaceId, moduleId)} className="item col-span-full grid h-7 grid-cols-subgrid items-center gap-x-2.5 px-2">
        <span className="relative flex">
          <PersonAvatar person={person} className="size-5" />
          {stale && <span className={cn("absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-(--km-surface)", DOTS.bad)} />}
        </span>
        <span className={cn("max-w-32 truncate font-medium", stale && "text-bad")} title={name}>
          {name}
        </span>
        <span className="min-w-0 truncate text-muted-foreground" title={module}>
          {module}
        </span>
        {stale && <span className="sr-only">, not responding</span>}
      </Link>
    </li>
  );
}
