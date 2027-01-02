"use client";

import type { ChangeState, PartFate } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";
import { FileText } from "lucide-react";
import type { ReactNode } from "react";
import { PanelHead } from "@/components/model/panel";
import { CARD_TITLE } from "@/components/model/stage-card";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { FastenerRows } from "./fastener-rows";
import { Group } from "./group";

const kindOf = ({ product, what }: PartFate) => (product ? "product" : what === "moves" ? "moved" : "made");
const sizeText = (size: readonly number[]) => size.map((mm) => numberText(mm, 1)).join(" × ");

const outcomeOf = ({ what, by, was, now }: PartFate) => (what === "moves" ? t("make.change.list.moved", { mm: numberText(Math.hypot(...by), 1) }) : what === "changed" && sizeText(was) === sizeText(now) ? t("make.change.list.changed", { size: sizeText(now) }) : t("make.change.list.size", { was: sizeText(was), now: sizeText(now) }));

/** Every part the change touches: the product, what has to be made again, and what only moves. */
export function ChangesList({ state, chosen, onChoose, onDrawing, fasteners, foot }: { state: ChangeState | undefined; chosen: number | null; onChoose: (fate: number | null) => void; onDrawing: (fate: number) => void; /** The paths of the fasteners: theirs share one row. */ fasteners: ReadonlySet<string>; /** What stays under the list while it scrolls. */ foot?: ReactNode }) {
  const fates = state?.fates ?? [];
  const groups = (["product", "made", "moved"] as const).map((kind) => ({ kind, rows: fates.flatMap((fate, n) => (kindOf(fate) === kind ? [{ fate, n }] : [])) })).filter(({ rows }) => rows.length > 0);
  const touched = fates.reduce((sum, { paths, product }) => sum + (product ? 0 : paths.length), 0);
  const isFew = ({ fate }: { fate: PartFate }) => fate.paths.length > 0 && fate.paths.every((path) => fasteners.has(path));
  const row = ({ fate, n }: { fate: PartFate; n: number }) => (
    <li key={n} className="-mx-1.5 flex items-center">
      <button type="button" aria-pressed={chosen === n} onClick={() => onChoose(chosen === n ? null : n)} className="item focus-ring flex min-w-0 flex-1 cursor-pointer flex-col px-1.5 py-1 text-left">
        <span className="flex w-full gap-2">
          <span data-says={fate.name} className="min-w-0 flex-1 truncate">
            {fate.name}
          </span>
          {fate.paths.length > 1 && <span className="text-(length:--fs-note) text-muted-foreground tabular-nums">{t("make.parts.copies", { n: fate.paths.length })}</span>}
        </span>
        <span className="text-(length:--fs-note) leading-4 text-muted-foreground tabular-nums">{outcomeOf(fate)}</span>
      </button>
      {fate.drawing && (
        <Button variant="quiet" size="icon-sm" aria-label={t("make.drawingOf", { name: fate.name })} onClick={() => onDrawing(n)}>
          <FileText size={14} />
        </Button>
      )}
    </li>
  );
  return (
    <>
      <PanelHead>
        <h2 className={CARD_TITLE}>{t("make.change.list.title")}</h2>
        {state && fates.length > 0 && <span className="text-(length:--fs-row) text-muted-foreground tabular-nums">{t("make.change.list.count", { n: touched, all: numberText(state.count) })}</span>}
        <span className="flex-1" />
      </PanelHead>
      <ScrollArea className="min-h-0 flex-auto" fade>
        <div className="flex flex-col gap-3 px-3 pb-3 text-(length:--fs-row)">
          {fates.length === 0 && <p className="text-muted-foreground">{t("make.change.list.none")}</p>}
          {groups.map(({ kind, rows }) => (
            <Group key={kind} title={t(`make.change.list.kinds.${kind}`)}>
              <ul className="flex flex-col">
                {rows.filter((one) => !isFew(one)).map(row)}
                {rows.some(isFew) && (
                  <li className="-mx-1.5">
                    <FastenerRows count={rows.filter(isFew).reduce((sum, { fate }) => sum + fate.paths.length, 0)} holds={rows.find((one) => isFew(one) && one.n === chosen)?.n ?? null}>
                      <ul className="flex flex-col px-1.5">{rows.filter(isFew).map(row)}</ul>
                    </FastenerRows>
                  </li>
                )}
              </ul>
            </Group>
          ))}
          {state?.change && touched === 0 && !state.running && <p>{t(fates.length > 0 && state.look.length === 0 ? "make.change.list.same" : "make.change.list.nothing")}</p>}
        </div>
      </ScrollArea>
      {foot}
    </>
  );
}
