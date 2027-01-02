"use client";

import { type Resolved, type Sum } from "@kinemate/make";
import type { MakeState } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";
import { cn } from "cn";
import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PanelHead } from "@/components/model/panel";
import { CARD_FOOT, CARD_TITLE } from "@/components/model/stage-card";
import { Segmented } from "@/components/segmented";
import { ScrollArea } from "@/components/ui/scroll-area";
import { MachiningList } from "./machining-list";
import type { Measured } from "@kinemate/make/concept";
import { NeedsList } from "./concept/needs-list";
import { withUnit } from "./size-row";
import { SizesPanel } from "./sizes-panel";
import type { SizesShown } from "./use-sizes";
import { Group, LookAt, Mark } from "./group";

const TABS = ["sizes", "checks", "tolerances"] as const;
type Plan = NonNullable<MakeState["plan"]>;

/** What the plan says in numbers: the sizes you can change, the sums and the checks, and the tolerances she proposes. */
export function PlanPanel({ state, machine, sums, sizes, chosen, measured, canEdit, onChoose }: { state: MakeState; machine: Resolved | null; sums: readonly Sum[]; sizes: SizesShown; chosen: string | null; /** What the machine does, to hold against what was asked. */ measured: Measured | null; /** Whether the sizes may be changed now. */ canEdit: boolean; onChoose: (part: string) => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("sizes");
  const { plan, look } = state;
  return (
    <>
      <PanelHead>
        <h2 className={CARD_TITLE}>{t("make.plan.title")}</h2>
        <span className="flex-1" />
      </PanelHead>
      {plan && (
        <div className="px-3 pb-2">
          <Segmented wide size="sm" label={t("make.plan.title")} value={tab} onChange={setTab} choices={TABS.map((value) => ({ value, label: value === "checks" && look.length > 0 ? t("make.plan.checksLeft", { count: look.length }) : t(`make.plan.tabs.${value}`) }))} />
        </div>
      )}
      <ScrollArea className="min-h-0 flex-auto" fade>
        <div key={tab} className="card-fresh flex flex-col gap-4 px-3 pb-4 text-(length:--fs-row)">
          {!plan && <p className="text-muted-foreground">{t("make.plan.none")}</p>}
          {plan && tab === "sizes" && <SizesPanel plan={plan} worked={machine?.sizes} sizes={sizes} chosen={machine?.parts.find(({ id }) => id === chosen) ?? null} disabled={!canEdit} onChoose={onChoose} />}
          {plan && tab === "checks" && <Checks state={state} machine={machine} measured={measured} sums={sums} onChoose={onChoose} />}
          {plan && tab === "tolerances" && <Tolerances plan={plan} machine={machine} onChoose={onChoose} />}
        </div>
      </ScrollArea>
      {plan && plan.sizes.length > 0 && tab === "sizes" && (
        <div className={CARD_FOOT}>
          <Button variant="link" size="sm" className="-ml-2.5" disabled={!sizes.reset} onClick={() => sizes.reset?.()}>
            {t("make.sizes.reset")}
          </Button>
        </div>
      )}
    </>
  );
}

/** How many pages show before you ask for the rest. */
const FIRST = 6;

/** The pages her searches found, each a link. */
function Sources({ sources }: { sources: MakeState["sources"] }) {
  const [all, setAll] = useState(false);
  return (
    <Group title={t("make.plan.sources")}>
      <ul className="flex flex-col gap-1">
        {sources.slice(0, all ? undefined : FIRST).map(({ title, url }) => (
          <li key={url}>
            <a href={url} target="_blank" rel="noreferrer" data-says={url} className="focus-ring flex items-center gap-1.5 hover:underline">
              <span className="min-w-0 truncate">{title}</span>
              <ExternalLink aria-hidden size={12} className="shrink-0 text-muted-foreground" />
            </a>
          </li>
        ))}
      </ul>
      {!all && sources.length > FIRST && (
        <Button variant="link" size="sm" className="w-fit" onClick={() => setAll(true)}>
          {t("make.plan.allSources", { n: sources.length })}
        </Button>
      )}
    </Group>
  );
}

function Checks({ state, machine, measured, sums, onChoose }: { state: MakeState; machine: Resolved | null; measured: Measured | null; sums: readonly Sum[]; onChoose: (part: string) => void }) {
  const { look, sources } = state;
  // The last checks were of another machine.
  const checks = state.behind ? [] : state.checks;
  if (!state.whole) return <p className="text-muted-foreground">{t("make.plan.notYet")}</p>;
  return (
    <>
      <LookAt look={look} onChoose={(about) => onChoose(about.split("#")[0]!)} />
      {state.concept && state.concept.needs.length > 0 && (
        <Group title={t("make.needs.title")}>
          <NeedsList needs={state.concept.needs} measured={measured} />
        </Group>
      )}
      <Group title={t("make.plan.programs")}>
        {state.behind && <p className="text-muted-foreground">{t(`make.behind.${state.behind}`)}</p>}
        <ul className="flex flex-col gap-2 empty:hidden">
          {checks.map(({ name, found, left, apart }) => (
            <li key={name} className="flex gap-2 leading-4.5">
              <Mark ok={left === 0} />
              <span className="min-w-0 flex-1">
                {t(`make.checks.${name as "plan"}.name`)}
                <span className="block text-(length:--fs-note) leading-4 text-muted-foreground">{apart ? t("make.checks.clashes.every", { mm: numberText(apart) }) : t(`make.checks.${name as "plan"}.not`)}</span>
              </span>
              {found > 0 && <span className="text-(length:--fs-note) text-muted-foreground tabular-nums">{left === 0 ? t("make.checks.mended", { count: found }) : t("make.checks.left", { left, found })}</span>}
            </li>
          ))}
        </ul>
      </Group>
      {state.plan?.choices && state.plan.choices.length > 0 && <Chosen plan={state.plan} choices={state.plan.choices} onChoose={onChoose} />}
      {machine && state.step !== "layout" && <MachiningList machine={machine} onChoose={onChoose} />}
      <Group title={t("make.plan.sums")}>
        <ul className="flex flex-col gap-2">
          {sums.map((sum) => (
            <li key={sum.id} className="flex gap-2 leading-4.5">
              <Mark ok={sum.ok} />
              <span className="min-w-0 flex-1">
                <span className="flex gap-3">
                  <span className="min-w-0 flex-1">{sum.name}</span>
                  <span className={cn("tabular-nums", !sum.ok && "text-destructive")}>
                    {withUnit(numberText(Number(sum.value.toPrecision(4)), 4), sum.unit)}
                  </span>
                </span>
                <span className="block text-(length:--fs-note) leading-4 text-muted-foreground">
                  {sum.formula}
                  {sum.must && ` · ${t("make.plan.must", { must: sum.must })}`}
                </span>
                <span className="block text-(length:--fs-note) leading-4 text-muted-foreground">{sum.why}</span>
              </span>
            </li>
          ))}
        </ul>
      </Group>
      {sources.length > 0 && <Sources sources={sources} />}
    </>
  );
}

/** Where the plan leaves what is usual on purpose, each with its reason: chosen, so no fault. */
function Chosen({ plan, choices, onChoose }: { plan: Plan; choices: NonNullable<Plan["choices"]>; onChoose: (part: string) => void }) {
  return (
    <Group title={t("make.plan.chosen.title")}>
      <ul className="flex flex-col gap-2">
        {choices.map(({ id, rule, parts = [], why }) => (
          <li key={id} className="leading-4.5">
            {t(`make.plan.chosen.rules.${rule}`)}
            {parts.length === 0 && <span className="text-muted-foreground"> · {t("make.plan.chosen.whole")}</span>}
            {parts.map((part) => (
              <span key={part} className="text-muted-foreground">
                {" · "}
                <button type="button" onClick={() => onChoose(part)} className="link focus-ring cursor-pointer">
                  {plan.parts.find((one) => one.id === part)?.name ?? part}
                </button>
              </span>
            ))}
            <span className="block text-(length:--fs-note) leading-4 text-muted-foreground">{why}</span>
          </li>
        ))}
      </ul>
    </Group>
  );
}

const SIGNS = { position: "⌖", flatness: "⏥", perpendicularity: "⟂", parallelism: "∥" } as const;
const signed = (value: number) => (value > 0 ? "+" : value < 0 ? "−" : "") + numberText(Math.abs(value), 3);

/** Every fit, datum and tolerance she proposes, each with its reason: the engineer approves them with the plan. */
function Tolerances({ plan, machine, onChoose }: { plan: Plan; machine: Resolved | null; onChoose: (part: string) => void }) {
  const parts = (machine?.parts ?? []).map((part) => ({ part, ports: part.ports.filter(({ fit, datum, controls, ra }) => part.kind === "made" && (fit || datum || controls.length > 0 || ra)) })).filter(({ ports }) => ports.length > 0);
  return (
    <>
      <Group title={t("make.plan.general")}>
        <p>{plan.tolerances}</p>
      </Group>
      {parts.map(({ part, ports }) => (
        <section key={part.id} className="flex flex-col gap-1.5">
          <button type="button" onClick={() => onChoose(part.id)} className="link focus-ring w-fit cursor-pointer text-(length:--fs-row) font-medium text-foreground">
            {part.name}
          </button>
          <ul className="flex flex-col gap-1.5">
            {ports.flatMap((port) => [
              port.fit && <Tolerance key={`${port.name} fit`} sign={`⌀${numberText(port.fit.d, 2)} ${port.fit.zone}`} value={`${signed(port.fit.upper)} / ${signed(port.fit.lower)}`} why={port.fit.why} />,
              port.datum && <Tolerance key={`${port.name} datum`} sign={t("make.plan.datum", { letter: port.datum.letter })} why={port.datum.why} />,
              ...port.controls.map((control, k) => <Tolerance key={`${port.name} ${k}`} sign={`${SIGNS[control.kind]} ${numberText(control.tol, 3)}${control.to.length > 0 ? ` | ${control.to.join(" | ")}` : ""}`} value={t(`make.plan.kinds.${control.kind}`)} why={control.why} />),
              port.ra && <Tolerance key={`${port.name} ra`} sign={t("make.plan.rough", { um: numberText(port.ra.um, 1) })} value={t("make.plan.roughUnit")} why={port.ra.why} />,
            ])}
          </ul>
        </section>
      ))}
    </>
  );
}

function Tolerance({ sign, value, why }: { sign: string; value?: string; why: string }) {
  return (
    <li className="leading-4.5">
      <span className="flex gap-3">
        <span className="min-w-0 flex-1 tabular-nums">{sign}</span>
        {value && <span className="text-muted-foreground tabular-nums">{value}</span>}
      </span>
      <span className="block text-(length:--fs-note) leading-4 text-muted-foreground">{why}</span>
    </li>
  );
}
