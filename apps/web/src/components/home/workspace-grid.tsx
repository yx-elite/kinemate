"use client";

import { Mark } from "@kinemate/design";
import type { WorkspaceCard } from "@kinemate/schema";
import { Monitor, Server } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { type CSSProperties, useState } from "react";
import { StatusDot } from "@/components/status-dot";
import { WorkspaceMenu } from "@/components/workspace-menu";
import { workspaceHref } from "@/lib/hrefs";

const FILTERS = [
  { id: "all", label: "All", keep: () => true, none: "" },
  { id: "local", label: "This computer", keep: (card: WorkspaceCard) => !card.network, none: "No workspaces on this computer yet." },
  { id: "network", label: "Network drive", keep: (card: WorkspaceCard) => card.network, none: "No workspaces on a network drive yet." },
] as const;

type FilterId = (typeof FILTERS)[number]["id"];

/** The workspace cards, with tabs for where each workspace lives. */
export function WorkspaceGrid({ cards }: { cards: WorkspaceCard[] }) {
  const [filterId, setFilterId] = useState<FilterId>("all");
  const filter = FILTERS.find((candidate) => candidate.id === filterId) ?? FILTERS[0];
  const shown = cards.filter(filter.keep);

  return (
    <>
      <div role="group" aria-label="Where the workspaces live" className="inline-flex flex-wrap gap-0.5 rounded-[11px] bg-muted p-[3px]">
        {FILTERS.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={option.id === filterId}
            onClick={() => setFilterId(option.id)}
            className="rounded-lg px-3 py-[5px] text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-surface aria-pressed:text-foreground aria-pressed:ring-1 aria-pressed:ring-border"
          >
            {option.label}
            <span className="ml-1.5 font-mono text-[11px] opacity-70">{cards.filter(option.keep).length}</span>
          </button>
        ))}
      </div>
      {shown.length > 0 ? (
        <ul className="mt-[18px] grid grid-cols-[repeat(auto-fill,minmax(min(100%,250px),1fr))] gap-[18px]">
          {shown.map((card) => (
            <li key={card.id}>
              <Card card={card} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-[18px] rounded-xl border border-dashed px-5 py-10 text-center text-sm text-muted-foreground">{filter.none}</p>
      )}
    </>
  );
}

// The paper grid of the 3D stage, faded towards the edges. Milestone 3 puts a real picture here.
const previewGrid = {
  backgroundImage:
    "linear-gradient(var(--grid-line) 1px, transparent 1px), linear-gradient(90deg, var(--grid-line) 1px, transparent 1px)",
  backgroundSize: "24px 24px",
  backgroundPosition: "center",
  maskImage: "radial-gradient(closest-side, black 35%, transparent)",
  "--grid-line": "color-mix(in oklab, var(--km-paper) 9%, transparent)",
} as CSSProperties;

function Card({ card }: { card: WorkspaceCard }) {
  const Where = card.network ? Server : Monitor;
  return (
    <motion.article
      whileHover={{ y: -3 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className="relative overflow-hidden rounded-xl border bg-surface transition-colors hover:border-foreground/25 has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/50"
    >
      <Link href={workspaceHref(card.id)} aria-label={`Open ${card.name}`} className="absolute inset-0 z-[1] rounded-xl outline-none" />
      <div className="relative grid aspect-[16/10] place-items-center bg-carbon">
        <div aria-hidden className="absolute inset-0" style={previewGrid} />
        <Mark theme="dark" size={54} decorative className="relative" />
      </div>
      <div className="px-3.5 pt-3 pb-3.5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="truncate pt-0.5 text-[15px] font-semibold">{card.name}</h3>
          {/* Above the link that covers the card, so it opens the menu instead of the workspace. */}
          <WorkspaceMenu workspace={card} withOpen className="relative z-[2] -mr-1 shrink-0" />
        </div>
        <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <Where aria-label={card.network ? "Network drive" : "This computer"} className="size-3.5 shrink-0" />
          <span className="truncate font-mono">{card.folder}</span>
        </p>
        <div className="mt-2.5 text-[13px]">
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
