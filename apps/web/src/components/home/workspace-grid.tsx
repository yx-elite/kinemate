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
  const Where = card.network ? Server : Monitor;
  const [hovered, setHovered] = useState(false);
  const { ref: arrowRef, hover: arrowHover } = useIconHover();
  const moduleCount = `${card.modules} ${card.modules === 1 ? "module" : "modules"}`;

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
        <div className="relative -mt-2 flex flex-1 flex-col gap-1 px-3.5 pb-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="truncate text-[15px] leading-snug font-semibold">{card.name}</h3>
            {/* Above the link that covers the card, so it opens the menu instead of the workspace.
                Pulled out by its padding, so the dots end where the text does. */}
            <WorkspaceMenu workspace={card} withOpen className="relative z-[2] -my-1.5 -mr-1.5 shrink-0" />
          </div>
          <p className="flex items-center gap-1.5 text-[13px] leading-snug text-muted-foreground">
            <Where aria-label={card.network ? "Network drive" : "This computer"} className="size-3.5 shrink-0 transition-colors group-hover:text-foreground" />
            <span className="truncate">{card.folder}</span>
          </p>
          <div className="mt-auto flex h-9.5 items-center justify-between gap-2 border-t pt-2.5 text-[13px]">
            {card.problem ? (
              <StatusDot state="bad" className="max-w-full text-bad">
                <span className="truncate" title={card.problem}>
                  Can&apos;t read workspace.json
                </span>
              </StatusDot>
            ) : (
              <Tag className="h-5 shrink-0 px-2 font-sans text-[11.5px] font-medium">{moduleCount}</Tag>
            )}
            {/* At rest the faces hold the corner. Pointing at the card slides "Open" in and moves the faces aside. */}
            <span className="flex shrink-0 items-center">
              <BuilderFaces workspaceId={card.id} builders={builders} />
              <motion.span aria-hidden initial={false} animate={hovered ? { width: "auto", opacity: 1, y: 0 } : { width: 0, opacity: 0, y: 4 }} transition={FLUID} className="overflow-hidden">
                <span className="inline-flex items-center gap-1 pl-2.5 text-xs font-medium whitespace-nowrap text-foreground">
                  Open
                  <ArrowUpRightIcon ref={arrowRef} size={13} />
                </span>
              </motion.span>
            </span>
          </div>
        </div>
      </div>
    </motion.article>
  );
}

/** At most this many faces on the card and rows in the list. The rest are counted. */
const MAX_FACES = 3;
const MAX_ROWS = 5;

/** Each face steps aside and up one after another when the list opens, with a slight overshoot. */
const POP = { type: "spring", stiffness: 520, damping: 22 } as const;

/** A stack of faces, one per person on the card. Pointing at it, tabbing to it or tapping it lists who builds which module. */
function BuilderFaces({ workspaceId, builders }: { workspaceId: string; builders: CardBuilder[] }) {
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
  const faces = people.slice(0, MAX_FACES).map((person) => <PersonAvatar key={person?.user ?? "?"} person={person} alt={person ? shownName(person) : undefined} className="size-6" />);
  if (people.length > MAX_FACES) faces.push(<CountFace key="+" count={people.length - MAX_FACES} />);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      {/* Above the link that covers the card, so pointing, tabbing or tapping here opens the list. */}
      <PopoverTrigger openOnHover delay={150} aria-label={counts.map((count) => count.text).join(" · ")} render={<button type="button" className="relative z-[2] -m-1 flex cursor-default p-1" />}>
        {faces.map((face, i) => (
          <motion.span
            key={face.key}
            initial={false}
            animate={open ? { marginLeft: i === 0 ? 0 : 3, y: -3, scale: 1.1 } : { marginLeft: i === 0 ? 0 : -7, y: 0, scale: 1 }}
            transition={still ? { duration: 0 } : { ...POP, delay: open ? i * 0.045 : 0 }}
            style={{ zIndex: faces.length - i }}
            className="relative flex rounded-full border-2 border-(--fill-sheet)"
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
        <ul aria-label="Building now" className="grid grid-cols-[auto_minmax(0,auto)_minmax(0,1fr)]">
          {rows.slice(0, MAX_ROWS).map((row) => (
            <BuilderRow key={row.moduleId} workspaceId={workspaceId} row={row} />
          ))}
        </ul>
        {rows.length > MAX_ROWS && <p className="flex h-7 items-center px-2 text-xs text-muted-foreground">+{rows.length - MAX_ROWS} more</p>}
      </PopoverContent>
    </Popover>
  );
}

/** The "+N" circle after the faces, for the people who don't fit. */
function CountFace({ count }: { count: number }) {
  return (
    <Avatar className="size-6">
      <AvatarFallback className="text-[10px] font-semibold">+{count}</AvatarFallback>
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
