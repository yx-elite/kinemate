"use client";

import { type Head, isScrew, isSmall, type Resolved, typesOf } from "@kinemate/make";
import type { MakeState, PartProgress } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";
import { cn } from "cn";
import { Box, Check, CircleAlert, Clock, FileText, LoaderCircle } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { PanelHead } from "@/components/model/panel";
import { CARD_TITLE } from "@/components/model/stage-card";
import { Segmented } from "@/components/segmented";
import { SelectMenu } from "@/components/select-menu";
import { Tip } from "@/components/tip";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { FastenerRows } from "./fastener-rows";
import { Waits } from "./part-drawing";
import { SourceLink } from "./source-link";

type Part = Resolved["parts"][number];
/** What one may do to a bought part with no AI run. */
type Change = { setStock: (part: string, chosen: Record<string, string>) => unknown; setHead: (screws: string, head: Head) => unknown };
export type Planned = { done: ReadonlySet<string>; now: readonly string[] };

/** Every part of the machine by its number, and how far it is: first those Kinora draws, then those you buy. */
export function PartsList({ machine, parts, planned, chosen, onChoose, onDrawing, behind, change, foot }: { machine: Resolved | null; parts: MakeState["parts"]; /** While she works out the real parts: the made ones that have all of it by now, and those she works on. */ planned: Planned | null; chosen: string | null; onChoose: (part: string | null) => void; onDrawing: (part: string) => void; /** The drawings are older than the machine: they wait. */ behind: MakeState["behind"]; /** Left out when nobody may change it now. */ change?: Change; /** What stays under the list while it scrolls. */ foot?: ReactNode }) {
  const all = machine?.parts ?? [];
  const numbered = all.map((part, k) => ({ part, n: k + 1 }));
  const groups = (["made", "bought", "product"] as const).map((kind) => ({ kind, rows: numbered.filter(({ part }) => part.kind === kind) })).filter(({ rows }) => rows.length > 0);
  const made = all.filter((part) => part.kind === "made");
  const ready = made.filter((part) => parts[part.id]?.state === "ready").length;
  const row = ({ part, n }: (typeof numbered)[number]) => (
    <Row key={part.id} part={part} n={n} progress={parts[part.id]} planned={planned} chosen={chosen === part.id} onChoose={() => onChoose(chosen === part.id ? null : part.id)} onDrawing={() => onDrawing(part.id)} behind={behind} fastened={isScrew(part.stock?.item) ? machine!.fastened.filter((one) => one.head && one.part === part.id) : NONE} change={change} />
  );
  return (
    <>
      <PanelHead>
        <h2 className={CARD_TITLE}>{t("make.parts.title")}</h2>
        {made.length > 0 && planned && <span className="text-(length:--fs-row) text-muted-foreground tabular-nums">{t("make.parts.detailed", { done: made.filter(({ id }) => planned.done.has(id)).length, all: made.length })}</span>}
        {made.length > 0 && ready > 0 && !planned && <span className="text-(length:--fs-row) text-muted-foreground tabular-nums">{t("make.parts.ready", { ready, all: made.length })}</span>}
        <span className="flex-1" />
      </PanelHead>
      <ScrollArea className="min-h-0 flex-auto" fade>
        <div className="flex flex-col gap-3 px-1.5 pb-3">
          {all.length === 0 && <p className="px-1.5 text-(length:--fs-row) text-muted-foreground">{t("make.parts.none")}</p>}
          {groups.map(({ kind, rows }) => {
            const few = rows.filter(({ part }) => isSmall(part));
            return (
              <section key={kind} className="flex flex-col">
                <h3 className="px-1.5 pb-1 text-(length:--fs-note) text-muted-foreground">{t(`make.parts.kinds.${kind}`)}</h3>
                <ul className="flex flex-col">
                  {rows.filter(({ part }) => !isSmall(part)).map(row)}
                  {few.length > 0 && (
                    <li>
                      <FastenerRows count={few.reduce((sum, { part }) => sum + part.copies.length, 0)} holds={few.find(({ part }) => part.id === chosen)?.part.id ?? null}>
                        <ul className="flex flex-col">{few.map(row)}</ul>
                      </FastenerRows>
                    </li>
                  )}
                </ul>
                {kind === "bought" && <AlsoBuy list={machine!.alsoBuy} />}
              </section>
            );
          })}
        </div>
      </ScrollArea>
      {foot}
    </>
  );
}

/** What the machine needs beside its parts and is not drawn: on the list, so that nobody forgets it. */
function AlsoBuy({ list }: { list: Resolved["alsoBuy"] }) {
  if (list.length === 0) return null;
  return (
    <div className="flex flex-col pt-1.5">
      <p className="px-1.5 pb-0.5 pl-7.5 text-(length:--fs-note) text-muted-foreground">{t("make.parts.alsoBuy.title")}</p>
      {list.map(({ what, n, tube, code }) => (
        <p key={`${what} ${tube}`} className="flex min-h-7 items-center gap-2 pr-1.5 pl-7.5 text-(length:--fs-row)">
          <span className="min-w-0 flex-1">{what === "valve" ? t("make.parts.alsoBuy.valve", { count: n }) : what === "regulator" ? t("make.parts.alsoBuy.regulator") : t("make.parts.alsoBuy.tube", { mm: tube!, code: code ?? "" })}</span>
          {n > 1 && <span className="text-(length:--fs-note) text-muted-foreground tabular-nums">{t("make.parts.copies", { n })}</span>}
        </p>
      ))}
    </div>
  );
}

function Row({ part, n, progress, planned, chosen, onChoose, onDrawing, behind, fastened, change }: { part: Part; n: number; progress: PartProgress | undefined; planned: Planned | null; chosen: boolean; onChoose: () => void; onDrawing: () => void; behind: MakeState["behind"]; /** The groups of screws that take this one. */ fastened: Resolved["fastened"]; change?: Change }) {
  const types = part.stock?.item === "profile" ? typesOf(part.stock.sizes.entry) : [];
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (chosen) row.current?.scrollIntoView({ block: "nearest" });
  }, [chosen]);
  return (
    <li ref={row} className="relative">
      <button type="button" aria-pressed={chosen} onClick={onChoose} className="item focus-ring flex min-h-7 w-full cursor-pointer items-center gap-2 px-1.5 text-left text-(length:--fs-row)">
        <span className="w-4 shrink-0 text-right text-(length:--fs-note) text-muted-foreground tabular-nums">{n}</span>
        <span data-says={part.name} className="min-w-0 flex-1 truncate">
          {part.name}
        </span>
        {part.copies.length > 1 && <span className="text-(length:--fs-note) text-muted-foreground tabular-nums">{t("make.parts.copies", { n: part.copies.length })}</span>}
        {planned ? (planned.now.includes(part.id) || part.kind === "made") && <PlannedMark state={planned.now.includes(part.id) ? "now" : planned.done.has(part.id) ? "done" : "open"} /> : part.kind === "made" && progress && <StateMark state={progress.state} />}
      </button>
      {chosen && (
        <div className="card-fresh flex flex-col gap-1 pt-1 pr-1.5 pb-2 pl-7.5 text-(length:--fs-note) leading-4 text-muted-foreground">
          <p className="flex items-center gap-1 tabular-nums">
            {factsOf(part, progress)}
            <SourceLink url={part.source} />
          </p>
          {part.stock && CHECK.has(part.stock.by) && <Warning>{t(`make.parts.sizedBy.${part.stock.by as "usual" | "outline"}`)}</Warning>}
          {progress?.fault && <Warning>{progress.fault}</Warning>}
          {types.length > 1 && (
            <Segmented size="sm" label={t("make.parts.type.label")} value={String(part.stock!.sizes.entry)} disabled={!change} onChange={(entry) => void change?.setStock(part.id, { entry })} choices={types.map(({ id, type }) => ({ value: id, label: type === "light" ? t("make.parts.type.light") : t("make.parts.type.standard") }))} className="my-1 w-fit" />
          )}
          {fastened.map(({ id, head, joins }) => {
            const where = t("make.parts.head.joins", { through: joins[0], into: joins[1] });
            return (
              <div key={id} className="flex items-center gap-2">
                <span data-says={where} className="min-w-0 flex-1 truncate">
                  {where}
                </span>
                <SelectMenu label={t("make.parts.head.label", { where })} value={head!} disabled={!change} options={HEAD_KINDS.map((value) => ({ value, label: t(`make.parts.head.${value}`) }))} onChange={(next) => void change?.setHead(id, next)} />
              </div>
            );
          })}
          {(progress?.drawing || (behind && part.kind === "made" && progress)) && (
            <Waits why={behind ? t(`make.behind.${behind}`) : undefined}>
              <Button variant="raised" size="sm" className="mt-1 w-fit" disabled={behind !== null} onClick={onDrawing}>
                <FileText />
                {t("make.parts.drawing")}
              </Button>
            </Waits>
          )}
        </div>
      )}
    </li>
  );
}

const NONE: Resolved["fastened"] = [];
const HEAD_KINDS = ["socket", "button", "countersunk", "hexagon"] as const;

/** Something a person must act on, in one short line. */
function Warning({ children }: { children: string }) {
  return (
    <p className="flex items-center gap-1.5 text-foreground">
      <CircleAlert size={12} className="shrink-0" />
      <span data-says={children} className="min-w-0 truncate">
        {children}
      </span>
    </p>
  );
}

/** One short line: how big and heavy a made part is, or what you order a bought one by. */
function factsOf(part: Part, progress: PartProgress | undefined): string {
  const size = progress?.size ?? part.box.to.map((to, i) => to - part.box.from[i]!);
  const mass =
    part.kind !== "product" &&
    (progress?.mass != null ? t("make.parts.mass", { mass: numberText(progress.mass, progress.mass < 1 ? 3 : 2) }) : progress?.state === "ready" && part.density === null && t("make.parts.noMass"));
  if (!part.stock) return [t("make.parts.size", { size: size.map((mm) => numberText(mm, 1)).join(" × ") }), mass].filter(Boolean).join(" · ");
  const { maker, by, source, sizes } = part.stock;
  const code = sizes.code && !part.name.includes(String(sizes.code)) ? String(sizes.code) : null;
  return [[maker, code ?? (!maker && by === "standard" && source)].filter(Boolean).join(" "), mass].filter(Boolean).join(" · ");
}

/** Sizes that somebody compares before they buy. */
const CHECK: ReadonlySet<string> = new Set(["usual", "outline"]);

const MARKS = { waiting: Clock, drawing: LoaderCircle, checking: LoaderCircle, ready: Check, fault: CircleAlert } as const;

const PLANNED = { now: LoaderCircle, done: Check, open: Box } as const;

/** Whether a part of the plan has its holes and screws by now. */
function PlannedMark({ state }: { state: keyof typeof PLANNED }) {
  const Icon = PLANNED[state];
  return (
    <Tip label={t(`make.parts.planned.${state}`)}>
      <Icon aria-label={t(`make.parts.planned.${state}`)} size={13} className={cn("shrink-0 text-muted-foreground", state === "now" && "animate-spin text-foreground motion-reduce:animate-none", state === "open" && "opacity-50")} />
    </Tip>
  );
}

/** How far a part is, as one small sign with its word. */
function StateMark({ state }: { state: PartProgress["state"] }) {
  const Icon = MARKS[state];
  const turns = state === "drawing" || state === "checking";
  return (
    <Tip label={t(`make.parts.states.${state}`)}>
      <span className={cn("flex items-center gap-1 text-(length:--fs-note) text-muted-foreground", state === "fault" && "text-destructive")}>
        {turns && t(`make.parts.states.${state}`)}
        <Icon aria-label={t(`make.parts.states.${state}`)} size={13} className={cn("shrink-0", turns && "animate-spin motion-reduce:animate-none", state === "waiting" && "opacity-50")} />
      </span>
    </Tip>
  );
}
