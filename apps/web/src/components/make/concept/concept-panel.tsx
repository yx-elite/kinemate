"use client";

import type { DriveSum } from "@kinemate/make/concept";
import type { MakeNeed } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";
import { PanelHead } from "@/components/model/panel";
import { CARD_TITLE } from "@/components/model/stage-card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Group } from "../group";
import { SizeRow } from "../size-row";
import { Points } from "./concept-stage";
import { NeedsList } from "./needs-list";
import type { ConceptShown } from "./use-concept";

/** The idea that is open: its sizes to play with, what its drives must do with them, and what the machine must do. */
export function ConceptPanel({ concept, needs, only, disabled, onNeed }: { concept: ConceptShown; needs: readonly MakeNeed[]; only: string | null; disabled: boolean; onNeed?: (id: string, value: number | string) => void }) {
  const { idea, worked, sizes } = concept;
  return (
    <>
      <PanelHead>
        <h2 className={CARD_TITLE}>{t("make.concept.title")}</h2>
        <span className="flex-1" />
      </PanelHead>
      <ScrollArea className="min-h-0 flex-auto" fade>
        <div key={idea?.id} className="card-fresh flex flex-col gap-4 px-3 pb-4 text-(length:--fs-row)">
          {!idea && needs.length === 0 && <p className="text-muted-foreground">{t("make.concept.none")}</p>}
          {idea && (
            <section className="flex flex-col gap-2 leading-4.5">
              <div>
                <h3 className="text-(length:--fs-name) font-semibold">{idea.name}</h3>
                <p className="text-muted-foreground">{idea.how}</p>
              </div>
              {idea.good.length > 0 && <Points idea={idea} />}
            </section>
          )}
          {idea && idea.sizes.length > 0 && (
            <Group title={t("make.plan.youCanChange")}>
              <ul className="card-fields flex flex-col gap-1">
                {idea.sizes.map((size) => (
                  <SizeRow key={size.name} size={size} value={sizes[size.name]!} says={size.why} disabled={disabled} onSet={concept.size} />
                ))}
              </ul>
            </Group>
          )}
          {idea && worked && worked.drives.length > 0 && (
            <Group title={t("make.concept.worked")} about={t("make.concept.workedAbout")}>
              <ul className="flex flex-col gap-2">
                {worked.drives.map((drive) => (
                  <Drive key={drive.joint} drive={drive} />
                ))}
                {worked.play.seconds > 0 && <Fact name={t("make.cycle")} value={t("make.seconds", { s: numberText(worked.play.seconds, 1) })} />}
              </ul>
            </Group>
          )}
          {needs.length > 0 && (
            <Group title={t("make.needs.title")}>
              <NeedsList needs={needs} measured={worked?.measured ?? null} onChange={onNeed} />
            </Group>
          )}
          {idea && only && concept.ideas.length === 1 && (
            <Group title={t("make.concept.only")}>
              <p className="leading-4.5">{only}</p>
            </Group>
          )}
        </div>
      </ScrollArea>
    </>
  );
}

const Fact = ({ name, value }: { name: string; value: string }) => (
  <li className="flex gap-3">
    <span className="min-w-0 flex-1 truncate">{name}</span>
    <span className="tabular-nums">{value}</span>
  </li>
);

/** One drive: what it must push, and for a cylinder which one that takes. */
function Drive({ drive: { name, by, n, need, unit, cylinder } }: { drive: DriveSum }) {
  const load = t("make.concept.need", { n: numberText(Number(need.toPrecision(3))), unit });
  const many = n > 1 ? `${n} × ` : "";
  return (
    <li className="leading-4.5">
      <span className="flex gap-3">
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <span className="tabular-nums">{cylinder ? (cylinder.bore === null ? t("make.concept.tooBig") : many + t("make.concept.cylinder", { bore: cylinder.bore, stroke: numberText(Math.ceil(cylinder.stroke)) })) : many + t(`make.concept.by.${by}`)}</span>
      </span>
      <span className="block text-(length:--fs-note) leading-4 text-muted-foreground tabular-nums">{cylinder ? [load, t("make.concept.gives", { n: numberText(Math.round(cylinder.gives)) }), t("make.concept.speed", { n: numberText(Math.round(cylinder.speed)) }), t("make.concept.air", { n: numberText(cylinder.air, 2) })].join(" · ") : load}</span>
    </li>
  );
}
