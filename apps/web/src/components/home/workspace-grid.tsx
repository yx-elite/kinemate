"use client";

import { Mark } from "@kinemate/design";
import type { WorkspaceCard } from "@kinemate/schema";
import { Monitor, Server } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { Segmented } from "@/components/segmented";
import { StatusDot } from "@/components/status-dot";
import { WorkspaceMenu } from "@/components/workspace-menu";
import { workspaceHref } from "@/lib/hrefs";

const FILTERS = [
  { value: "all", label: "All", keep: () => true, none: "" },
  { value: "local", label: "This computer", keep: (card: WorkspaceCard) => !card.network, none: "No workspaces on this computer yet." },
  { value: "network", label: "Network drive", keep: (card: WorkspaceCard) => card.network, none: "No workspaces on a network drive yet." },
] as const;

type FilterId = (typeof FILTERS)[number]["value"];

/** The workspace cards, with a choice of where each workspace lives. */
export function WorkspaceGrid({ cards }: { cards: WorkspaceCard[] }) {
  const [filterId, setFilterId] = useState<FilterId>("all");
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
            <li key={card.id}>
              <Card card={card} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="slot px-card py-10 text-center text-sm text-muted-foreground">{filter.none}</p>
      )}
    </div>
  );
}

function Card({ card }: { card: WorkspaceCard }) {
  const Where = card.network ? Server : Monitor;
  return (
    <motion.article
      whileHover={{ y: -2 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className="card card-link relative overflow-hidden has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring"
    >
      <Link href={workspaceHref(card.id)} aria-label={`Open ${card.name}`} className="absolute inset-0 z-[1] outline-none" />
      {/* Milestone 3 puts a real picture of the model on this stage. */}
      <div className="stage grid aspect-[16/9] place-items-center border-b">
        <Mark theme="light" size={48} decorative className="dark:hidden" />
        <Mark theme="dark" size={48} decorative className="hidden dark:block" />
      </div>
      <div className="flex flex-col gap-1 p-card">
        <div className="flex items-center justify-between gap-2">
          <h3 className="truncate text-[15px] font-semibold">{card.name}</h3>
          {/* Above the link that covers the card, so it opens the menu instead of the workspace.
              Pulled out by its padding, so the dots end where the text does. */}
          <WorkspaceMenu workspace={card} withOpen className="relative z-[2] -my-1.5 -mr-2 shrink-0" />
        </div>
        <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <Where aria-label={card.network ? "Network drive" : "This computer"} className="size-3.5 shrink-0" />
          <span className="truncate font-mono">{card.folder}</span>
        </p>
        <div className="mt-2 text-[13px]">
          {card.problem ? (
            <StatusDot state="bad" className="max-w-full text-bad">
              <span className="truncate" title={card.problem}>
                Can&apos;t read workspace.json
              </span>
            </StatusDot>
          ) : (
            <span className="font-mono text-muted-foreground">
              {card.modules} {card.modules === 1 ? "module" : "modules"}
            </span>
          )}
        </div>
      </div>
    </motion.article>
  );
}
