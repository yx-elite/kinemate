"use client";

import { GROUND, type Group, type MotionFile, type MotionStep, type ProposalListed } from "@kinemate/schema";
import { ArrowRightLeft, MapPin, MoveVertical, Package, RotateCw } from "lucide-react";
import type { ReactNode } from "react";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { round, wordsFor } from "./timeline/words";

/** Parts to mark and frame together, with the key of the row that showed them. */
export type Shown = { key: string; paths: string[] };

/** The icon of each kind of moving thing, belts too. */
export const KIND_ICONS = { slide: MoveVertical, turn: RotateCw, carried: Package, belt: ArrowRightLeft } as const;

/** What a step moves, for its icon: a belt, a slide, a turn or a carried thing. */
export const kindOfStep = (motion: MotionFile, step: MotionStep): keyof typeof KIND_ICONS => (step.do === "run" ? "belt" : step.do === "pass" ? "carried" : (motion.groups.find((group) => group.id === step.group)?.kind ?? "slide"));

/** How far a group moves, in its own unit, or what holds it at first. */
function reach(group: Group, holder: (id: string) => string): string {
  if (group.kind === "carried") return `on ${holder(group.on ?? GROUND)}`;
  return group.kind === "slide" ? `${round(group.travel)} mm` : `${round(group.travel)}°`;
}


/**
 * A proposal as a list: its belts, its moving groups, the stations where pallets stop, then the
 * draft of the cycle. Click a belt or a group and its parts are marked and framed in 3D. Review
 * comes later: this only shows what Kinora found.
 */
export function ProposalView({ proposal: listed, shown, onShow }: { proposal: ProposalListed; shown: string | null; onShow: (show: Shown) => void }) {
  const { belts, groups, stations, cycle } = listed.proposal;
  const words = wordsFor(listed.proposal, cycle);
  const row = (key: string, icon: ReactNode, name: string, detail: string, paths: string[], sure: string) => (
    <li key={key} className="flex h-9 items-center">
      <Button variant="quiet" size="sm" aria-pressed={shown === key} title={name} className="min-w-0 flex-1 justify-start gap-2 pl-1.5" onClick={() => onShow({ key, paths })}>
        <span className="text-muted-foreground">{icon}</span>
        <span className="truncate text-foreground">{name}</span>
        {sure !== "high" && <Tag className="shrink-0">{sure === "low" ? "unsure" : "fairly sure"}</Tag>}
        <span className="ml-auto shrink-0 pl-2 text-muted-foreground tabular-nums">{detail}</span>
      </Button>
    </li>
  );
  return (
    <div className="flex flex-col">
      {belts.length > 0 && (
        <Section title="Belts" count={belts.length}>
          {belts.map((belt) => row(`belt:${belt.id}`, <KIND_ICONS.belt size={14} />, belt.name, `${belt.parts.length} parts`, belt.parts, belt.sure))}
        </Section>
      )}
      {groups.length > 0 && (
        <Section title="Moving groups" count={groups.length}>
          {groups.map((group) => {
            const Icon = KIND_ICONS[group.kind];
            return row(`group:${group.id}`, <Icon size={14} />, group.name, reach(group, words.holderOf), group.parts, group.sure);
          })}
        </Section>
      )}
      {stations.length > 0 && (
        <Section title="Stations" count={stations.length}>
          {stations.map((station) => (
            <li key={station.name} className="flex h-9 items-center gap-2 px-1.5 text-[13px]">
              <MapPin size={14} className="text-muted-foreground" />
              <span className="truncate">{station.name}</span>
            </li>
          ))}
        </Section>
      )}
      {cycle.length > 0 && (
        <Section title="First draft of the cycle" count={cycle.length} ordered>
          {cycle.map((step, at) => {
            return (
              <li key={step.id} title={step.why} className="flex min-h-9 items-baseline gap-2 px-1.5 py-2 text-[13px] leading-snug">
                <span className="w-4 shrink-0 text-right text-muted-foreground tabular-nums">{at + 1}</span>
                <span className="min-w-0 flex-1">
                  {words.what(step)}
                  <span className="text-muted-foreground"> · {words.start(step)}</span>
                </span>
                <span className="shrink-0 text-muted-foreground tabular-nums">{round(step.time)} s</span>
              </li>
            );
          })}
        </Section>
      )}
    </div>
  );
}

function Section({ title, count, ordered = false, children }: { title: string; count: number; ordered?: boolean; children: ReactNode }) {
  const List = ordered ? "ol" : "ul";
  return (
    <section aria-label={title} className="border-t first:border-t-0">
      <h3 className="flex h-9 items-center gap-1.5 px-3 text-[13px] font-medium">
        {title}
        <Tag>{count}</Tag>
      </h3>
      <List className="flex flex-col px-1.5 pb-1.5">{children}</List>
    </section>
  );
}
